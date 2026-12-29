"use client";

import { useEffect, useRef, useState } from "react";
import { createRenderer, facing, loadPhotos, type Face, type Renderer } from "@/lib/item-view/engine";
import { createFlatRenderer } from "@/lib/item-view/flat";
import type { ShownView } from "@/lib/item-view/sides";

const FACE_LABELS: Record<Face, string> = {
  front: "Front",
  back: "Back",
  left: "Left side",
  right: "Right side",
  top: "Top",
  bottom: "Bottom",
};

const UP = Math.PI / 2;
/** How far a flat piece tips up or down, and sideways when its back wasn't photographed. */
const TILT = 0.65;

/** What the reader is looking at, and whether a photo backs it up. */
function caption(view: ShownView, yaw: number, face: Face): [string, string] {
  if (view.kind === "solid") {
    return [FACE_LABELS[face], face === "right" && !view.photos.right ? "Mirrored from the left, not photographed" : "From a photo"];
  }
  const { edge } = view.photos;
  const edges = edge ? "One edge photographed" : "Edges not photographed";
  if (Math.abs(Math.cos(yaw)) > 0.3) return [Math.cos(yaw) > 0 ? "Front" : "Back", `From a photo. ${edges}.`];
  return Math.sin(yaw) > 0 ? ["Right edge", edge ? "From a photo" : "Plain, not photographed"] : ["Left edge", "Plain, not photographed"];
}

/**
 * An item the reader turns by dragging or with the arrow keys. Fills its
 * parent, which must be positioned. The label always says whether the side in
 * view was photographed, because on a page about authenticity a mirrored side
 * must never pass for a real one.
 */
export default function ItemViewer({ view, name }: { view: ShownView; name: string }) {
  const stage = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");
  const [[title, source], setCaption] = useState<[string, string]>(["", ""]);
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
      const now = caption(view, yaw, facing(yaw, pitch));
      setCaption((was) => (was[0] === now[0] && was[1] === now[1] ? was : now));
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
          <div aria-live="polite" style={{ position: "absolute", left: 14, top: 12, pointerEvents: "none" }}>
            <p style={{ margin: 0, fontFamily: "var(--font-display)", fontSize: 21, lineHeight: 1.15, color: "#15130F" }}>
              {title}
            </p>
            <p style={note}>{source}</p>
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
