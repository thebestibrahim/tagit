"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, Loader2, Paintbrush, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { BACKDROPS, type Lifted } from "@/lib/cutout/lift";
import { context2d, makeCanvas } from "@/lib/photo";

/** One drag of the brush, in photo pixels. */
type Stroke = { erase: boolean; width: number; points: [number, number][] };

const VIEW_EDGE = 1100;

function draw(ctx: CanvasRenderingContext2D, stroke: Stroke, scale: number) {
  ctx.save();
  ctx.scale(scale, scale);
  ctx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.lineWidth = stroke.width;
  ctx.beginPath();
  stroke.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  // A single tap still leaves a dot.
  ctx.lineTo(...stroke.points[stroke.points.length - 1]);
  ctx.stroke();
  ctx.restore();
}

function copy(source: HTMLCanvasElement, scale = 1) {
  const canvas = makeCanvas(source.width * scale, source.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/**
 * Check a cutout, fix it with a brush, and choose what goes behind it. Without
 * `color` it only edits the cutout, for the 3D view, which has no background.
 */
export default function BackgroundDialog({
  title,
  lifted,
  color,
  onSave,
  onSaveAll,
  onClose,
}: {
  title: string;
  lifted: Lifted;
  /** The background to start on. Null is the photo's own. */
  color?: string | null;
  onSave: (lifted: Lifted, color: string | null) => Promise<void>;
  /** Save, then give every other photo the same background. */
  onSaveAll?: (lifted: Lifted, color: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const choosing = color !== undefined;
  const [behind, setBehind] = useState<string | null>(color ?? null);
  const [erase, setErase] = useState(true);
  const [brush, setBrush] = useState(4);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [saving, setSaving] = useState(false);
  // State, not a ref: the dialog adds the canvas late, and it has to be painted then.
  const [screen, setScreen] = useState<HTMLCanvasElement | null>(null);
  const ring = useRef<HTMLDivElement>(null);
  const live = useRef<Stroke | null>(null);

  const { width, height } = lifted.photo;
  const scale = Math.min(1, VIEW_EDGE / Math.max(width, height));
  const original = choosing && behind === null;
  const lineWidth = (brush / 100) * Math.max(width, height);

  // Small copies to work on, so the brush keeps up with the hand.
  const small = useRef<{ photo: HTMLCanvasElement; start: HTMLCanvasElement; mask: HTMLCanvasElement; item: HTMLCanvasElement } | null>(null);

  function paint() {
    const ctx = screen?.getContext("2d");
    if (!ctx || !small.current) return;
    const { photo, mask, item } = small.current;
    const [w, h] = [photo.width, photo.height];
    ctx.clearRect(0, 0, w, h);
    if (original) return void ctx.drawImage(photo, 0, 0);
    if (behind) {
      ctx.fillStyle = behind;
      ctx.fillRect(0, 0, w, h);
    }
    // Bringing parts back needs something to aim at.
    if (!erase) {
      ctx.globalAlpha = 0.35;
      ctx.drawImage(photo, 0, 0);
      ctx.globalAlpha = 1;
    }
    const on = item.getContext("2d")!;
    on.globalCompositeOperation = "copy";
    on.drawImage(photo, 0, 0);
    on.globalCompositeOperation = "destination-in";
    on.drawImage(mask, 0, 0);
    ctx.drawImage(item, 0, 0);
  }

  // Set up, and start the mask over whenever a stroke is finished or undone.
  useEffect(() => {
    if (small.current?.photo.width !== Math.round(width * scale) || !small.current) {
      const photo = copy(lifted.photo, scale);
      small.current = { photo, start: copy(lifted.mask, scale), mask: makeCanvas(photo.width, photo.height), item: makeCanvas(photo.width, photo.height) };
    }
    const { start, mask } = small.current;
    const ctx = mask.getContext("2d")!;
    ctx.clearRect(0, 0, mask.width, mask.height);
    ctx.drawImage(start, 0, 0);
    for (const stroke of strokes) draw(ctx, stroke, scale);
    paint();
  });

  function at(e: React.PointerEvent): [number, number] {
    const box = screen!.getBoundingClientRect();
    return [((e.clientX - box.left) / box.width) * width, ((e.clientY - box.top) / box.height) * height];
  }

  function follow(e: React.PointerEvent) {
    const box = screen!.getBoundingClientRect();
    const size = (lineWidth / width) * box.width;
    if (ring.current) {
      ring.current.style.display = "block";
      ring.current.style.width = ring.current.style.height = `${size}px`;
      ring.current.style.transform = `translate(${e.clientX - box.left - size / 2}px, ${e.clientY - box.top - size / 2}px)`;
    }
    if (!live.current || !small.current) return;
    const last = live.current.points[live.current.points.length - 1];
    const next = at(e);
    live.current.points.push(next);
    draw(small.current.mask.getContext("2d")!, { ...live.current, points: [last, next] }, scale);
    paint();
  }

  function finish() {
    const stroke = live.current;
    live.current = null;
    if (stroke) setStrokes((prev) => [...prev, stroke]);
  }

  async function save(how: typeof onSave) {
    setSaving(true);
    const mask = makeCanvas(width, height);
    const ctx = context2d(mask);
    ctx.drawImage(lifted.mask, 0, 0);
    for (const stroke of strokes) draw(ctx, stroke, 1);
    try {
      await how({ photo: lifted.photo, mask }, behind);
    } finally {
      setSaving(false);
    }
  }

  const tool = (on: boolean) => ({ borderColor: on ? "var(--color-onyx)" : "var(--input)", boxShadow: on ? "inset 0 0 0 1px var(--color-onyx)" : "none" });

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="font-display text-[26px] font-normal">{title}</DialogTitle>
          <DialogDescription>
            {choosing
              ? "Pick what goes behind the item. On a plain colour, we also centre it when you save."
              : "Paint over anything that shouldn't be there, or bring back a part that went missing."}
          </DialogDescription>
        </DialogHeader>

        {choosing && (
          <div role="radiogroup" aria-label="Background" className="flex flex-wrap gap-2">
            {[{ name: "Original", color: null }, ...BACKDROPS].map((option) => (
              <button
                key={option.name}
                type="button"
                role="radio"
                aria-checked={behind === option.color}
                disabled={saving}
                onClick={() => setBehind(option.color)}
                className="ov-btn ov-btn-quiet"
                style={tool(behind === option.color)}
              >
                {option.color && <span aria-hidden style={{ width: 16, height: 16, borderRadius: "50%", backgroundColor: option.color, border: "1px solid rgba(10,10,11,0.18)" }} />}
                {option.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex justify-center">
          <div
            className="relative overflow-hidden"
            style={{
              borderRadius: "var(--radius-md)",
              border: "1px solid var(--color-cream)",
              background: "repeating-conic-gradient(#e9e6df 0 25%, #fff 0 50%) 0 0 / 20px 20px",
            }}
          >
            <canvas
              ref={setScreen}
              width={Math.round(width * scale)}
              height={Math.round(height * scale)}
              role="img"
              aria-label="The item with its background removed"
              className="block"
              style={{ maxWidth: "100%", maxHeight: "min(52dvh, 480px)", touchAction: original ? "auto" : "none", cursor: original ? "default" : "none" }}
              onPointerDown={(e) => {
                if (original || saving || e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                const point = at(e);
                live.current = { erase, width: lineWidth, points: [point, point] };
                follow(e);
              }}
              onPointerMove={(e) => !original && follow(e)}
              onPointerUp={finish}
              onPointerCancel={finish}
              onPointerLeave={() => ring.current && (ring.current.style.display = "none")}
            />
            {!original && (
              <div ref={ring} aria-hidden className="pointer-events-none absolute left-0 top-0 rounded-full" style={{ display: "none", border: "1.5px solid #fff", boxShadow: "0 0 0 1.5px rgba(10,10,11,0.75)" }} />
            )}
          </div>
        </div>

        {!original && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={erase} disabled={saving} onClick={() => setErase(true)} className="ov-btn ov-btn-quiet" style={tool(erase)}>
              <Eraser size={15} aria-hidden /> Erase
            </button>
            <button type="button" aria-pressed={!erase} disabled={saving} onClick={() => setErase(false)} className="ov-btn ov-btn-quiet" style={tool(!erase)}>
              <Paintbrush size={15} aria-hidden /> Bring back
            </button>
            <label className="flex min-w-[150px] flex-1 items-center gap-3 px-1 text-body-sm" style={{ color: "var(--color-graphite)" }}>
              Size
              <input type="range" min={1} max={14} step={0.5} value={brush} onChange={(e) => setBrush(Number(e.target.value))} className="w-full" style={{ accentColor: "var(--color-onyx)" }} />
            </label>
            <button type="button" disabled={saving || strokes.length === 0} onClick={() => setStrokes((prev) => prev.slice(0, -1))} className="ov-btn ov-btn-quiet disabled:opacity-40">
              <Undo2 size={15} aria-hidden /> Undo
            </button>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2">
          {onSaveAll && behind !== null && (
            <button type="button" disabled={saving} onClick={() => save(onSaveAll)} className="ov-btn ov-btn-quiet">Use on all photos</button>
          )}
          <button type="button" disabled={saving} onClick={() => save(onSave)} className="ov-btn">
            {saving && <Loader2 size={15} className="animate-spin" aria-hidden />} Save
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
