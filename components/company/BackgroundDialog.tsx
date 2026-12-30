"use client";

import { useEffect, useRef, useState } from "react";
import { Eraser, Loader2, Paintbrush, Undo2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { COLORS, material, stage, type Backdrop, type Lifted } from "@/lib/cutout/lift";
import { TEXTURES, type Texture } from "@/lib/cutout/texture";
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

function resize(canvas: HTMLCanvasElement, w: number, h: number) {
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

function copy(source: HTMLCanvasElement, scale = 1) {
  const canvas = makeCanvas(source.width * scale, source.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const TEXTURE_LABELS: Record<Texture, string> = { painted: "Painted", linen: "Linen", suede: "Suede" };

/** A little piece of the material, in the colour picked. */
function Sample({ texture, color }: { texture: Texture | null; color: string }) {
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const ctx = canvas?.getContext("2d");
    if (ctx && texture) ctx.drawImage(material(texture, color, 600), 0, 0, 150, 150, 0, 0, 90, 90);
  }, [canvas, texture, color]);
  const look = { width: 36, height: 36, borderRadius: "var(--radius-sm)", border: "1px solid rgba(10,10,11,0.14)", backgroundColor: color };
  return texture ? <canvas ref={setCanvas} width={90} height={90} aria-hidden style={look} /> : <span aria-hidden style={look} />;
}

/**
 * Leave a photo's background or remove it, choose what goes there instead, and
 * fix the cutout with a brush. Without `backdrop` it only edits the cutout, for
 * the 3D view, which has no background.
 */
export default function BackgroundDialog({
  title,
  lifted,
  backdrop,
  onSave,
  onSaveAll,
  onClose,
}: {
  title: string;
  lifted: Lifted;
  /** The background to start on. Null is the photo's own. */
  backdrop?: Backdrop | null;
  onSave: (lifted: Lifted, backdrop: Backdrop | null) => Promise<void>;
  /** Save, then give every other photo the same background. */
  onSaveAll?: (lifted: Lifted, backdrop: Backdrop | null) => Promise<void>;
  onClose: () => void;
}) {
  const choosing = backdrop !== undefined;
  const [remove, setRemove] = useState(backdrop !== null);
  const [look, setLook] = useState<Backdrop>(backdrop ?? { color: COLORS[1].color, texture: "linen" });
  const [touching, setTouching] = useState(!choosing);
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
  const original = !remove;
  const brushing = remove && touching;
  const custom = !COLORS.some((c) => c.color === look.color);
  const lineWidth = (brush / 100) * Math.max(width, height);

  // Small copies to work on, so the brush keeps up with the hand.
  const small = useRef<{ photo: HTMLCanvasElement; start: HTMLCanvasElement; mask: HTMLCanvasElement; item: HTMLCanvasElement } | null>(null);

  function paint() {
    const ctx = screen?.getContext("2d");
    if (!ctx || !small.current) return;
    const { photo, mask, item } = small.current;
    // The finished photo, unless it's being worked on.
    const shown = original ? photo : brushing ? null : stage({ photo, mask }, look);
    const [w, h] = [shown?.width ?? photo.width, shown?.height ?? photo.height];
    resize(ctx.canvas, w, h);
    ctx.clearRect(0, 0, w, h);
    if (shown) ctx.drawImage(shown, 0, 0);
    if (!brushing) return;
    if (choosing) {
      ctx.fillStyle = look.color;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- paint only reads what's listed
  }, [screen, lifted, scale, strokes, look, remove, touching, erase]);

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
      await how({ photo: lifted.photo, mask }, remove ? look : null);
    } finally {
      setSaving(false);
    }
  }

  const swatch = (on: boolean) => ({ width: 32, height: 32, borderRadius: "50%", cursor: "pointer", border: "1px solid rgba(10,10,11,0.18)", boxShadow: on ? "0 0 0 2px #fff, 0 0 0 3.5px var(--color-onyx)" : "none" });
  const tool = (on: boolean) => ({ borderColor: on ? "var(--color-onyx)" : "var(--input)", boxShadow: on ? "inset 0 0 0 1px var(--color-onyx)" : "none" });

  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6 sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle className="font-display text-[26px] font-normal">{title}</DialogTitle>
          <DialogDescription>
            {choosing
              ? "Leave the photo as it is, or lift the item onto a new background."
              : "Paint over anything that shouldn't be there, or bring back a part that went missing."}
          </DialogDescription>
        </DialogHeader>

        {choosing && (
          <div role="radiogroup" aria-label="Background" className="grid grid-cols-2 gap-2">
            {[false, true].map((on) => (
              <button key={String(on)} type="button" role="radio" aria-checked={remove === on} disabled={saving} onClick={() => setRemove(on)} className="ov-btn ov-btn-quiet justify-center" style={tool(remove === on)}>
                {on ? "Remove background" : "Leave background"}
              </button>
            ))}
          </div>
        )}

        <div className="flex items-center justify-center" style={choosing ? { height: "min(44dvh, 400px, 100vw - 80px)" } : undefined}>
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
              role="img"
              aria-label={original ? "The photo as it is" : "The item with its background removed"}
              className="block"
              style={{ maxWidth: "100%", maxHeight: choosing ? "min(44dvh, 400px)" : "min(52dvh, 480px)", touchAction: brushing ? "none" : "auto", cursor: brushing ? "none" : "default" }}
              onPointerDown={(e) => {
                if (!brushing || saving || e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                const point = at(e);
                live.current = { erase, width: lineWidth, points: [point, point] };
                follow(e);
              }}
              onPointerMove={(e) => brushing && follow(e)}
              onPointerUp={finish}
              onPointerCancel={finish}
              onPointerLeave={() => ring.current && (ring.current.style.display = "none")}
            />
            {brushing && (
              <div ref={ring} aria-hidden className="pointer-events-none absolute left-0 top-0 rounded-full" style={{ display: "none", border: "1.5px solid #fff", boxShadow: "0 0 0 1.5px rgba(10,10,11,0.75)" }} />
            )}
          </div>
        </div>

        {choosing && remove && !touching && (
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <div>
              <p id="bg-finish" className="mb-2 text-body-sm font-medium" style={{ color: "var(--color-charcoal)" }}>Finish</p>
              <div role="radiogroup" aria-labelledby="bg-finish" className="flex gap-1">
                {[null, ...TEXTURES].map((texture) => (
                  <button
                    key={texture ?? "plain"}
                    type="button"
                    role="radio"
                    aria-checked={look.texture === texture}
                    disabled={saving}
                    onClick={() => setLook({ ...look, texture })}
                    className="flex min-w-[60px] flex-col items-center gap-1.5 rounded-md border px-1.5 py-2 text-caption"
                    style={{ ...tool(look.texture === texture), borderColor: look.texture === texture ? "var(--color-onyx)" : "transparent", color: "var(--color-charcoal)", cursor: "pointer" }}
                  >
                    <Sample texture={texture} color={look.color} />
                    {texture ? TEXTURE_LABELS[texture] : "Plain"}
                  </button>
                ))}
              </div>
            </div>
            <div className="min-w-[230px] flex-1">
              <p id="bg-color" className="mb-2 text-body-sm font-medium" style={{ color: "var(--color-charcoal)" }}>
                Colour <span className="font-normal" style={{ color: "var(--color-slate)" }}>{COLORS.find((c) => c.color === look.color)?.name ?? "Your own"}</span>
              </p>
              <div role="radiogroup" aria-labelledby="bg-color" className="grid w-fit grid-cols-5 gap-2.5">
                {COLORS.map(({ name, color }) => (
                  <button
                    key={color}
                    type="button"
                    role="radio"
                    aria-checked={look.color === color}
                    aria-label={name}
                    title={name}
                    disabled={saving}
                    onClick={() => setLook({ ...look, color })}
                    style={{ ...swatch(look.color === color), backgroundColor: color }}
                  />
                ))}
                <label title="Your own colour" className="relative focus-within:outline focus-within:outline-2 focus-within:outline-offset-2" style={{ ...swatch(custom), background: custom ? look.color : "conic-gradient(#b4483c, #c9a227, #3f7d4e, #2f6f8f, #5a3f86, #b4483c)" }}>
                  <input
                    type="color"
                    aria-label="Your own colour"
                    disabled={saving}
                    value={look.color}
                    onChange={(e) => setLook({ ...look, color: e.target.value })}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </div>
          </div>
        )}

        {brushing && (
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
          {choosing && remove && (
            <button type="button" disabled={saving} onClick={() => setTouching(!touching)} className="ov-btn ov-btn-quiet mr-auto">
              {touching ? "Done touching up" : <><Paintbrush size={15} aria-hidden /> Touch up</>}
            </button>
          )}
          {onSaveAll && remove && (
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
