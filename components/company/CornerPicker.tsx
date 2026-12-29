"use client";

import { useRef, useState } from "react";
import { isUsable, type Corners, type Point } from "@/lib/item-view/corners";

const NAMES = ["Top left", "Top right", "Bottom right", "Bottom left"];
const LENS = 112;
const ZOOM = 3;

/**
 * The photo with a draggable handle on each corner of the piece. A magnifier
 * shows what the finger is covering. `onChange` runs once a move is finished.
 */
export default function CornerPicker({ src, corners, disabled, onChange }: { src: string; corners: Corners; disabled: boolean; onChange: (corners: Corners) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ corner: number; points: Corners; grab: Point } | null>(null);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const points = drag?.points ?? corners;

  const place = (list: Corners, corner: number, to: Point) =>
    list.map((p, i) => (i === corner ? { x: Math.min(1, Math.max(0, to.x)), y: Math.min(1, Math.max(0, to.y)) } : p)) as Corners;
  const pointer = (e: React.PointerEvent): Point => {
    const area = box.current!.getBoundingClientRect();
    return { x: (e.clientX - area.left) / area.width, y: (e.clientY - area.top) / area.height };
  };

  const at = drag ? points[drag.corner] : null;

  return (
    <div
      ref={box}
      className="relative mx-auto w-fit select-none"
      // The handles of a narrow edge overlap, so a press picks the nearest corner. Away from them the page still scrolls.
      onPointerDown={(e) => {
        if (disabled || drag) return;
        const area = box.current!.getBoundingClientRect();
        const from = pointer(e);
        const far = corners.map((p) => Math.hypot((p.x - from.x) * area.width, (p.y - from.y) * area.height));
        const corner = far.indexOf(Math.min(...far));
        if (far[corner] > 32) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        setSize({ width: area.width, height: area.height });
        setDrag({ corner, points: corners, grab: { x: corners[corner].x - from.x, y: corners[corner].y - from.y } });
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const to = pointer(e);
        setDrag({ ...drag, points: place(drag.points, drag.corner, { x: to.x + drag.grab.x, y: to.y + drag.grab.y }) });
      }}
      onPointerUp={() => {
        if (drag && drag.points !== corners && isUsable(drag.points)) onChange(drag.points);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- blob URL */}
      <img
        src={src}
        alt="Your photo, with a handle on each corner of the piece"
        draggable={false}
        style={{ display: "block", maxWidth: "100%", maxHeight: 440, borderRadius: "var(--radius-md)" }}
      />
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
        <path d={`M0 0H1V1H0Z M${points.map((p) => `${p.x} ${p.y}`).join("L")}Z`} fill="rgba(10,10,11,0.45)" fillRule="evenodd" />
        <polygon points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#fff" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map((p, i) => (
        <button
          key={NAMES[i]}
          type="button"
          disabled={disabled}
          aria-label={`${NAMES[i]} corner. Drag it, or use the arrow keys.`}
          onKeyDown={(e) => {
            const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
            if (!step) return;
            e.preventDefault();
            const next = place(corners, i, { x: p.x + step[0] * 0.004, y: p.y + step[1] * 0.004 });
            if (isUsable(next)) onChange(next);
          }}
          className="absolute flex items-center justify-center"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, width: 44, height: 44, transform: "translate(-50%, -50%)", background: "none", border: "none", cursor: "grab", touchAction: "none" }}
        >
          <span style={{ width: 15, height: 15, borderRadius: "50%", background: "rgba(255,255,255,0.35)", border: "2px solid #fff", boxShadow: "0 0 0 1.5px rgba(10,10,11,0.7)" }} />
        </button>
      ))}
      {at && (
        <div
          aria-hidden
          className="pointer-events-none absolute"
          style={{
            top: 8,
            [at.x < 0.5 ? "right" : "left"]: 8,
            width: LENS,
            height: LENS,
            borderRadius: "50%",
            border: "2px solid #fff",
            boxShadow: "0 0 0 1px rgba(10,10,11,0.5)",
            backgroundColor: "#0A0A0B",
            backgroundImage: `linear-gradient(#fff,#fff),linear-gradient(#fff,#fff),url("${src}")`,
            backgroundRepeat: "no-repeat",
            backgroundSize: `1px 24px, 24px 1px, ${size.width * ZOOM}px ${size.height * ZOOM}px`,
            backgroundPosition: `center, center, ${LENS / 2 - at.x * size.width * ZOOM}px ${LENS / 2 - at.y * size.height * ZOOM}px`,
          }}
        />
      )}
    </div>
  );
}
