"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, RotateCw, X } from "lucide-react";
import CornerPicker from "@/components/company/CornerPicker";
import type { PhonePhotos } from "@/components/company/PhonePhotos";
import { Input } from "@/components/ui/input";
import { defaultCorners, findCorners, scanSize, straighten, type Corners } from "@/lib/item-view/corners";
import { FLAT_SIDES, MEASURES, SIDE_LABELS, type FlatSide, type FlatSize } from "@/lib/item-view/sides";
import { context2d, encodePhoto, makeCanvas, openPhoto, PHOTO_ACCEPT } from "@/lib/photo";

/** `unsure`: the corners are a placeholder nobody has checked. `source`, `corners` and `cut` are set for a photo added in this session, not yet uploaded. */
export type FlatSlot = { url: string; cut?: Blob; corners?: Corners; unsure?: boolean; source?: { photo: HTMLCanvasElement; url: string } };
export type FlatSlots = Partial<Record<FlatSide, FlatSlot>>;

const OPEN_EDGE = 2600;
const SAVE_EDGE = 2000;

const HINTS: Record<FlatSide, string> = {
  front: "Required",
  back: "Optional. Lets buyers turn it over",
  edge: "Optional. Hold the front to the left",
};
const MEASURE_LABELS = { width: "Width", height: "Height", depth: "Thickness" };

async function flatten(photo: HTMLCanvasElement, corners: Corners): Promise<Blob> {
  const { width, height } = photo;
  const flat = straighten(context2d(photo).getImageData(0, 0, width, height).data, width, height, corners, SAVE_EDGE);
  const canvas = makeCanvas(flat.width, flat.height);
  context2d(canvas).putImageData(new ImageData(flat.data, flat.width, flat.height), 0, 0);
  return encodePhoto(canvas, "image/webp");
}

/** The photos and measurements behind the 3D view of a flat piece. */
export default function FlatViewEditor({
  slots,
  setSlots,
  size,
  setSize,
  phone,
  disabled,
}: {
  slots: FlatSlots;
  setSlots: React.Dispatch<React.SetStateAction<FlatSlots>>;
  size: FlatSize;
  setSize: React.Dispatch<React.SetStateAction<FlatSize>>;
  phone: PhonePhotos;
  disabled: boolean;
}) {
  const [busy, setBusy] = useState<FlatSide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<FlatSide | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picking = useRef<FlatSide>("front");

  // Release preview images when the form closes.
  const previews = useRef(new Set<string>());
  useEffect(() => {
    const made = previews.current;
    return () => made.forEach((url) => URL.revokeObjectURL(url));
  }, []);
  function preview(blob: Blob) {
    const url = URL.createObjectURL(blob);
    previews.current.add(url);
    return url;
  }

  const locked = disabled || busy !== null;

  async function add(side: FlatSide, file: File, fromPhone = false) {
    setBusy(side);
    setError(null);
    let placed = false;
    try {
      const photo = await openPhoto(file, OPEN_EDGE);
      const small = scanSize(photo.width, photo.height);
      const scan = makeCanvas(small.width, small.height);
      const ctx = context2d(scan);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, 0, 0, small.width, small.height);
      const found = findCorners(ctx.getImageData(0, 0, small.width, small.height).data, small.width, small.height, side === "edge");
      const corners = found ?? defaultCorners(side === "edge");
      const cut = await flatten(photo, corners);
      const shown = await encodePhoto(photo, "image/jpeg");
      setSlots((prev) => ({ ...prev, [side]: { url: preview(cut), cut, corners, unsure: !found, source: { photo, url: preview(shown) } } }));
      placed = true;
      // Photos from a phone keep coming, so don't pull the brand away from one they're checking.
      if (!fromPhone) setOpen(side);
      else if (!found) setOpen((was) => was ?? side);
    } catch {
      setError("That photo couldn't be opened. Use a JPG, PNG, WebP or HEIC.");
    }
    setBusy(null);
    return placed;
  }

  const { register } = phone;
  useEffect(() => register("flat", (side, file) => add(side as FlatSide, file, true)));

  async function reshape(side: FlatSide, corners: Corners) {
    const slot = slots[side];
    if (!slot?.source) return;
    setSlots((prev) => ({ ...prev, [side]: { ...slot, corners, unsure: false } }));
    setBusy(side);
    setError(null);
    try {
      const cut = await flatten(slot.source.photo, corners);
      setSlots((prev) => ({ ...prev, [side]: { ...slot, corners, unsure: false, cut, url: preview(cut) } }));
    } catch {
      setSlots((prev) => ({ ...prev, [side]: slot }));
      setError("Those corners couldn't be used. We kept the earlier ones.");
    }
    setBusy(null);
  }

  const editing = open && slots[open]?.source && slots[open]?.corners ? { side: open, src: slots[open].source.url, corners: slots[open].corners, unsure: !!slots[open].unsure } : null;

  return (
    <>
      <div className="grid grid-cols-3 gap-3">
        {FLAT_SIDES.map((side) => {
          const slot = slots[side];
          const label = SIDE_LABELS[side].toLowerCase();
          return (
            <div key={side} className="relative">
              <button
                type="button"
                disabled={locked}
                onClick={() => {
                  // A new photo opens its corners again. A saved one has none, so it is replaced.
                  if (slot?.source && open !== side) {
                    setOpen(side);
                    return;
                  }
                  picking.current = side;
                  picker.current?.click();
                }}
                aria-label={slot?.source && open !== side ? `Adjust the ${label} photo` : `${slot ? "Replace" : "Add"} ${label} photo`}
                className="flex w-full items-center justify-center"
                style={{
                  height: 116,
                  padding: 8,
                  borderRadius: "var(--radius-md)",
                  border: slot ? `1px solid var(${open === side ? "--color-onyx" : "--color-cream"})` : "2px dashed var(--color-stone)",
                  backgroundColor: "var(--color-smoke)",
                  cursor: locked ? "default" : "pointer",
                }}
              >
                {busy === side ? (
                  <Loader2 size={18} className="animate-spin" style={{ color: "var(--color-slate)" }} />
                ) : slot ? (
                  // eslint-disable-next-line @next/next/no-img-element -- may be a blob URL
                  <img src={slot.url} alt="" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                ) : (
                  <ImagePlus size={20} style={{ color: "var(--color-slate)" }} />
                )}
              </button>
              {slot && !locked && (
                <button
                  type="button"
                  onClick={() => {
                    setSlots((prev) => ({ ...prev, [side]: undefined }));
                    if (open === side) setOpen(null);
                  }}
                  aria-label={`Remove ${label} photo`}
                  className="absolute flex items-center justify-center"
                  style={{ top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", backgroundColor: "rgba(10,10,11,0.7)", border: "none", cursor: "pointer" }}
                >
                  <X size={12} color="#fff" />
                </button>
              )}
              <p className="mt-1.5 text-center text-body-sm font-medium" style={{ color: "var(--color-charcoal)" }}>{SIDE_LABELS[side]}</p>
              <p className="text-center text-caption" style={{ color: slot?.unsure ? "var(--color-alert)" : "var(--color-slate)" }}>{slot?.unsure ? "Set the corners" : HINTS[side]}</p>
            </div>
          );
        })}
      </div>

      <input
        ref={picker}
        type="file"
        accept={PHOTO_ACCEPT}
        aria-label="3D view photo"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) add(picking.current, file);
        }}
      />

      {error && (
        <p role="alert" className="mt-4 text-body-sm" style={{ color: "var(--color-alert)" }}>{error}</p>
      )}

      {editing && (
        <div className="mt-5">
          <p className="mb-3 text-body-sm" style={{ color: "var(--color-graphite)" }}>
            {!editing.unsure
              ? `Check the corners of the ${SIDE_LABELS[editing.side].toLowerCase()}. Drag any that are off. Everything outside them is cut away.`
              : `We couldn't find the corners of the ${SIDE_LABELS[editing.side].toLowerCase()}. Drag the four handles onto them.`}
          </p>
          <CornerPicker src={editing.src} corners={editing.corners} disabled={locked} onChange={(corners) => reshape(editing.side, corners)} />
          <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                const [a, b, c, d] = editing.corners;
                reshape(editing.side, [d, a, b, c]);
              }}
              className="ov-btn ov-btn-quiet"
            >
              <RotateCw size={14} aria-hidden /> Rotate
            </button>
            <button
              type="button"
              disabled={locked}
              onClick={() => {
                picking.current = editing.side;
                picker.current?.click();
              }}
              className="ov-btn ov-btn-quiet"
            >
              <ImagePlus size={14} aria-hidden /> Use another photo
            </button>
            <button type="button" disabled={locked} onClick={() => setOpen(null)} className="ov-btn">Done</button>
          </div>
        </div>
      )}

      <fieldset className="mt-5">
        <legend className="text-body-sm" style={{ color: "var(--color-graphite)" }}>
          Size in centimetres. Optional, but it makes the shape exact.
        </legend>
        <div className="mt-2 grid grid-cols-3 gap-3">
          {MEASURES.map((m) => (
            <label key={m} className="text-caption" style={{ color: "var(--color-slate)" }}>
              {MEASURE_LABELS[m]}
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                max={5000}
                step="any"
                disabled={disabled}
                value={size[m] ?? ""}
                onChange={(e) => {
                  const value = parseFloat(e.target.value);
                  setSize((prev) => ({ ...prev, [m]: value > 0 ? value : undefined }));
                }}
                className="mt-1"
                style={{ fontSize: "var(--text-body-sm)" }}
              />
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
