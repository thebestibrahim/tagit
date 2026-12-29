"use client";

import { useEffect, useRef, useState } from "react";
import { createRenderer, facing, loadPhotos, type Face, type Renderer } from "@/lib/item-view/engine";
import { createFlatRenderer } from "@/lib/item-view/flat";
import type { ShownView } from "@/lib/item-view/sides";

const FACE_LABELS: Record<Face, string> = {
  front: "Front",
  back: "Back",
  left: "Left",
  right: "Right",
  top: "Top",
  bottom: "Bottom",
};

const UP = Math.PI / 2;
/** How far a flat piece tips up or down, and sideways when its back wasn't photographed. */
const TILT = 0.65;

/** A flat piece is so thin that its edges only count once it is nearly side on. */
function flatFace(yaw: number): Face {
  if (Math.abs(Math.cos(yaw)) > 0.3) return Math.cos(yaw) > 0 ? "front" : "back";
  return Math.sin(yaw) > 0 ? "right" : "left";
}

/**
 * An item the reader turns by dragging or with the arrow keys. Fills its
 * parent, which must be positioned. The label names the side in view and
 * nothing else.
 */
export default function ItemViewer({ view, name }: { view: ShownView; name: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [face, setFace] = useState<Face>("front");
  const [behind, setBehind] = useState(false);
  const turnOver = useRef<() => void>(() => {});
  const [touched, setTouched] = useState(false);
  // The view is rebuilt on every render of the form, so compare what's in it.
  const spec = JSON.stringify(view);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const view = JSON.parse(spec) as ShownView;
    const flat = view.kind === "flat";
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
    canvas.setAttribute("aria-hidden", "true");
    el.prepend(canvas);

    let renderer: Renderer | null = null;
    let gone = false;
    let frame = 0;
    // Opens on a photographed side, straight on, and eases to an angle.
    let [yaw, pitch, spinX, spinY] = [flat ? 0 : -UP, 0, 0, 0];
    let target: [number, number] | null = flat ? [0.5, 0.1] : [-0.9, 0.28];
    const [most, tip] = [flat && !view.photos.back ? TILT : Infinity, flat ? TILT : UP];
    let held: { id: number; x: number; y: number } | null = null;

    const ask = () => {
      if (!frame && renderer) frame = requestAnimationFrame(draw);
    };
    const draw = () => {
      frame = 0;
      if (target) {
        const [dx, dy] = [target[0] - yaw, target[1] - pitch];
        yaw += dx * (calm ? 1 : 0.07);
        pitch += dy * (calm ? 1 : 0.07);
        if (Math.abs(dx) + Math.abs(dy) < 0.004) target = null;
      } else if (!held) {
        yaw += spinX;
        pitch += spinY;
        spinX *= 0.94;
        spinY *= 0.9;
      }
      yaw = Math.max(-most, Math.min(most, yaw));
      pitch = Math.max(-tip, Math.min(tip, pitch));
      renderer?.draw(yaw, pitch);
      setFace(flat ? flatFace(yaw) : facing(yaw, pitch));
      setBehind(Math.cos(yaw) < 0);
      if (target || Math.abs(spinX) + Math.abs(spinY) > 0.0005) ask();
    };

    const down = (e: PointerEvent) => {
      if (held || (e.target as Element).closest("button")) return;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY };
      target = null;
      spinX = spinY = 0;
      el.setPointerCapture(e.pointerId);
      setTouched(true);
    };
    const move = (e: PointerEvent) => {
      if (held?.id !== e.pointerId) return;
      spinX = -(e.clientX - held.x) * 0.01;
      spinY = (e.clientY - held.y) * 0.01;
      yaw += spinX;
      pitch += spinY;
      held = { id: e.pointerId, x: e.clientX, y: e.clientY };
      ask();
    };
    const up = (e: PointerEvent) => {
      if (held?.id !== e.pointerId) return;
      held = null;
      if (calm) spinX = spinY = 0;
      ask();
    };
    const key = (e: KeyboardEvent) => {
      const step = { ArrowLeft: [0.2, 0], ArrowRight: [-0.2, 0], ArrowUp: [0, -0.2], ArrowDown: [0, 0.2] }[e.key];
      if (!step) return;
      e.preventDefault();
      target = null;
      yaw += step[0];
      pitch += step[1];
      setTouched(true);
      ask();
    };
    turnOver.current = () => {
      const half = Math.round(yaw / Math.PI);
      target = [(half + 1) * Math.PI + (half % 2 ? 0.3 : -0.3), 0.06];
      spinX = spinY = 0;
      setTouched(true);
      ask();
    };
    const lost = (e: Event) => {
      e.preventDefault();
      if (!gone) setStatus("failed");
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("keydown", key);
    canvas.addEventListener("webglcontextlost", lost);
    const resize = new ResizeObserver(ask);
    resize.observe(el);

    (view.kind === "flat"
      ? createFlatRenderer(canvas, view.photos, view.size)
      : loadPhotos(view.photos).then((loaded) => createRenderer(canvas, loaded))
    )
      .then((made) => {
        if (gone) return made.dispose();
        renderer = made;
        setStatus("ready");
        ask();
      })
      .catch(() => {
        if (!gone) setStatus("failed");
      });

    return () => {
      gone = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("keydown", key);
      renderer?.dispose();
      canvas.remove();
    };
  }, [spec]);

  const note: React.CSSProperties = { fontSize: 13, color: "#57544E", margin: 0 };

  return (
    <div
      ref={stage}
      tabIndex={0}
      role="group"
      aria-label={`3D view of ${name}. Drag, or use the arrow keys, to turn it.`}
      style={{
        position: "absolute",
        inset: 0,
        touchAction: "none",
        cursor: "grab",
        userSelect: "none",
        WebkitUserSelect: "none",
        background: "radial-gradient(circle at 50% 45%, #FBF9F5, #EBE5D9)",
      }}
    >
      {status === "ready" ? (
        <>
          <div aria-live="polite" style={{ position: "absolute", left: 0, right: 0, top: 14, textAlign: "center", pointerEvents: "none" }}>
            <p
              key={face}
              style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 26, lineHeight: 1.1, letterSpacing: "-0.01em", color: "#15130F", animation: "item-face 320ms ease-out" }}
            >
              {FACE_LABELS[face]}
            </p>
            <style>{`@keyframes item-face { from { opacity: 0; transform: translateY(4px) } } @media (prefers-reduced-motion: reduce) { @keyframes item-face { from { opacity: 1 } } }`}</style>
          </div>
          {view.kind === "flat" && view.photos.back && (
            <button
              type="button"
              onClick={() => turnOver.current()}
              style={{ position: "absolute", right: 12, bottom: 10, minHeight: 44, padding: "0 16px", border: "1px solid #CFC7B8", borderRadius: 99, background: "#FFFFFF", color: "#15130F", fontSize: 14, fontWeight: 500, cursor: "pointer" }}
            >
              {behind ? "See the front" : "See the back"}
            </button>
          )}
          {!touched && (
            <p style={{ ...note, position: "absolute", bottom: 22, left: 14, pointerEvents: "none" }}>
              {view.kind === "flat" && !view.photos.back ? "Drag to tilt it" : "Drag to turn it"}
            </p>
          )}
        </>
      ) : (
        <p role="status" style={{ ...note, position: "absolute", inset: 0, display: "grid", placeItems: "center", padding: 24, textAlign: "center" }}>
          {status === "loading" ? "Getting the 3D view ready" : "The 3D view can't be shown on this device. The photos still work."}
        </p>
      )}
    </div>
  );
}
