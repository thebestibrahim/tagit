"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import BackgroundDialog from "@/components/company/BackgroundDialog";
import FlatViewEditor, { type FlatSlots } from "@/components/company/FlatViewEditor";
import { PhoneButton, type PhonePhotos } from "@/components/company/PhonePhotos";
import { Switch } from "@/components/ui/switch";
import { CutoutError, itemOnly, liftItem, warmUp, type Lifted } from "@/lib/cutout/lift";
import { PHOTO_ACCEPT } from "@/lib/photo";
import {
  FLAT_SIDES,
  SIDE_LABELS,
  VIEW_SIDES,
  incomplete,
  missingSides,
  type FlatSize,
  type ShownView,
  type View3D,
  type ViewKind,
  type ViewSide,
} from "@/lib/item-view/sides";

const ItemViewer = dynamic(() => import("@/components/item-view/ItemViewer"), { ssr: false });

/** `lifted` and `cut` are set for a photo added in this session, not yet uploaded. */
type Slot = { url: string; lifted?: Lifted; cut?: Blob };
type Slots = Partial<Record<ViewSide, Slot>>;

const HINTS: Partial<Record<ViewSide, string>> = {
  left: "Front faces right",
  right: "Optional. Front faces left",
  top: "Front at the bottom",
  bottom: "Front at the top",
};

const SOLID_TIPS = [
  "We remove the background for you. Tap a photo to fix anything we got wrong.",
  "Use the same lighting for every photo, and keep hands and other things off the piece.",
  "Shoot straight on, from the same distance each time.",
  "Without a right side photo, buyers see the left side mirrored. Add it if the two sides differ at all.",
];
const FLAT_TIPS = [
  "Shoot in even daylight, without flash or your own shadow. We don't change the colours.",
  "Get all four corners in. Any background works, and a hand in the shot is fine if it doesn't cover the piece.",
  "Edges you don't photograph stay one plain colour.",
];
const KINDS: { kind: ViewKind; title: string; note: string }[] = [
  { kind: "solid", title: "Solid piece", note: "Shoes, bags, boxes. 5 or 6 photos, and it turns every way." },
  { kind: "flat", title: "Flat piece", note: "Paintings, prints, framed work. 1 to 3 photos, and it tilts like the real thing." },
];

/** The photos of a set of slots, as a view the viewer can show. */
const shown = (kind: ViewKind, slots: Partial<Record<string, { url: string }>>, size: FlatSize) => {
  const photos = Object.fromEntries(Object.entries(slots).flatMap(([side, slot]) => (slot ? [[side, slot.url]] : [])));
  return (kind === "flat" ? { kind, photos, size } : { kind, photos }) as ShownView;
};

/** State for the optional 3D view, shared by the add and edit product forms. */
export function useView3D(initial: View3D | null | undefined, industry: string) {
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [kind, setKind] = useState<ViewKind>(initial?.kind ?? (industry === "arts" ? "flat" : "solid"));
  const stored = (of: ViewKind) =>
    Object.fromEntries(Object.entries(initial?.kind === of ? initial.photos : {}).map(([side, url]) => [side, { url }]));
  const [slots, setSlots] = useState<Slots>(() => stored("solid"));
  const [flatSlots, setFlatSlots] = useState<FlatSlots>(() => stored("flat"));
  const [size, setSize] = useState<FlatSize>(initial?.kind === "flat" ? initial.size : {});

  /** Upload what's new and return the value to save. Undefined: nothing to store. */
  async function save(): Promise<View3D | undefined> {
    // Switched off, new photos aren't wanted; the stored view is kept as it was.
    if (!enabled) return initial ? { ...initial, enabled } : undefined;
    const flat = kind === "flat";
    const current: Partial<Record<string, { url: string; cut?: Blob }>> = flat ? flatSlots : slots;
    const problem = incomplete({ kind, photos: current });
    if (problem) throw new Error(problem);

    const photos: Record<string, string> = {};
    const next = { ...current };
    try {
      for (const side of flat ? FLAT_SIDES : VIEW_SIDES) {
        const slot = current[side];
        if (!slot) continue;
        if (!slot.cut) {
          photos[side] = slot.url;
          continue;
        }
        const form = new FormData();
        form.append("file", new File([slot.cut], side, { type: slot.cut.type }));
        const res = await fetch("/api/company/products/upload-image", { method: "POST", body: form });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error ?? "A 3D view photo could not be uploaded.");
        photos[side] = json.url;
        next[side] = { url: json.url };
      }
    } finally {
      // Keep finished uploads, so trying again doesn't send them twice.
      if (flat) setFlatSlots(next as FlatSlots);
      else setSlots(next as Slots);
    }
    return flat ? { enabled, kind: "flat", photos, size } : { enabled, kind: "solid", photos };
  }

  /** The sides that have a photo, or null while the view is off. For the phone. */
  const forPhone = enabled ? { kind, filled: Object.entries(kind === "flat" ? flatSlots : slots).flatMap(([side, slot]) => (slot ? [side] : [])) } : null;

  return { forPhone, enabled, setEnabled, kind, setKind, slots, setSlots, flatSlots, setFlatSlots, size, setSize, save };
}

export default function View3DEditor({
  view,
  name,
  phone,
  disabled = false,
}: {
  view: ReturnType<typeof useView3D>;
  phone: PhonePhotos;
  name: string;
  disabled?: boolean;
}) {
  const { enabled, setEnabled, kind, setKind, slots, setSlots, flatSlots, setFlatSlots, size, setSize } = view;
  const flat = kind === "flat";
  const [busy, setBusy] = useState<ViewSide | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<ViewSide | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const picking = useRef<ViewSide>("front");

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
  const missing = missingSides(slots);
  const count = VIEW_SIDES.filter((side) => slots[side]).length;
  const statusText =
    missing.length > 0
      ? `Still needed: ${missing.map((side) => SIDE_LABELS[side].toLowerCase()).join(", ")}.`
      : count === VIEW_SIDES.length
        ? "All 6 photos added. Check the preview from every angle."
        : "Ready to use. Add the right side too, or buyers will see a mirror of the left.";
  const ready = !incomplete({ kind, photos: flat ? flatSlots : slots });

  // The model takes a moment to start, so wake it before the first photo.
  const solid = enabled && !flat;
  useEffect(() => {
    if (solid) warmUp();
  }, [solid]);

  async function add(side: ViewSide, file: File) {
    setBusy(side);
    setError(null);
    let placed = false;
    try {
      const lifted = await liftItem(file);
      const cut = lifted && (await itemOnly(lifted));
      placed = !!cut;
      if (lifted && cut) setSlots((prev) => ({ ...prev, [side]: { url: preview(cut), lifted, cut } }));
      else setError(`We couldn't tell what the item is in the ${SIDE_LABELS[side].toLowerCase()} photo. Try one where it fills more of the picture.`);
    } catch (problem) {
      setError(problem instanceof CutoutError ? problem.message : "That photo couldn't be opened. Use a JPG, PNG, WebP or HEIC.");
    }
    setBusy(null);
    return placed;
  }

  const { register } = phone;
  useEffect(() => (enabled && !flat ? register("solid", (side, file) => add(side as ViewSide, file)) : undefined));

  async function touchUp(side: ViewSide, lifted: Lifted) {
    const cut = await itemOnly(lifted);
    if (!cut) return void toast.error("There's nothing left of the item. Undo some of the erasing first.");
    setSlots((prev) => ({ ...prev, [side]: { url: preview(cut), lifted, cut } }));
    setEditing(null);
  }

  return (
    <div className="card-raised rounded-xl p-6">
      <div className="flex items-start justify-between gap-6">
        <div>
          <h2 id="view-3d-title" className="text-body font-semibold mb-1" style={{ color: "var(--color-charcoal)" }}>
            3D view
          </h2>
          <p className="text-body-sm" style={{ color: "var(--color-slate)" }}>
            Optional. Let buyers move this piece around on the scan page.
          </p>
        </div>
        <Switch
          checked={enabled}
          onCheckedChange={setEnabled}
          disabled={locked}
          aria-labelledby="view-3d-title"
          className="mt-1"
        />
      </div>

      {enabled && (
        <div className="mt-5">
          <div className="mb-4"><PhoneButton phone={phone} disabled={disabled} /></div>
          <div role="radiogroup" aria-label="Kind of piece" className="mb-5 grid gap-3 sm:grid-cols-2">
            {KINDS.map((k) => (
              <label
                key={k.kind}
                className="flex cursor-pointer items-start gap-3 p-4"
                style={{ borderRadius: "var(--radius-md)", border: `1px solid var(${kind === k.kind ? "--color-onyx" : "--color-cream"})` }}
              >
                <input
                  type="radio"
                  name="view-3d-kind"
                  checked={kind === k.kind}
                  disabled={locked}
                  onChange={() => setKind(k.kind)}
                  className="mt-1 h-4 w-4 shrink-0 appearance-none rounded-full"
                  style={{ backgroundColor: "#fff", border: kind === k.kind ? "5px solid var(--color-onyx)" : "1px solid var(--color-slate)" }}
                />
                <span>
                  <span className="block text-body-sm font-medium" style={{ color: "var(--color-charcoal)" }}>{k.title}</span>
                  <span className="block text-caption" style={{ color: "var(--color-slate)" }}>{k.note}</span>
                </span>
              </label>
            ))}
          </div>

          {flat && <FlatViewEditor slots={flatSlots} setSlots={setFlatSlots} size={size} setSize={setSize} phone={phone} disabled={disabled} />}

          {!flat && (<>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {VIEW_SIDES.map((side) => {
              const slot = slots[side];
              return (
                <div key={side} className="relative">
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => {
                      // A new photo opens for touching up. A saved one no longer has its background, so it is replaced.
                      if (slot?.lifted) return setEditing(side);
                      picking.current = side;
                      picker.current?.click();
                    }}
                    aria-label={`${slot?.lifted ? "Touch up" : slot ? "Replace" : "Add"} ${SIDE_LABELS[side].toLowerCase()} photo`}
                    className="flex w-full items-center justify-center"
                    style={{
                      height: 104,
                      padding: 8,
                      borderRadius: "var(--radius-md)",
                      border: slot ? "1px solid var(--color-cream)" : "2px dashed var(--color-stone)",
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
                      onClick={() => setSlots((prev) => ({ ...prev, [side]: undefined }))}
                      aria-label={`Remove ${SIDE_LABELS[side].toLowerCase()} photo`}
                      className="absolute flex items-center justify-center"
                      style={{ top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", backgroundColor: "rgba(10,10,11,0.7)", border: "none", cursor: "pointer" }}
                    >
                      <X size={12} color="#fff" />
                    </button>
                  )}
                  <p className="mt-1.5 text-center text-body-sm font-medium" style={{ color: "var(--color-charcoal)" }}>
                    {SIDE_LABELS[side]}
                  </p>
                  {HINTS[side] && (
                    <p className="text-center text-caption" style={{ color: "var(--color-slate)" }}>{HINTS[side]}</p>
                  )}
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

          <p role="status" className="mt-4 text-body-sm" style={{ color: error ? "var(--color-alert)" : "var(--color-slate)" }}>
            {error ?? statusText}
          </p>
          </>)}

          {ready && (
            <div
              className="relative mt-4 overflow-hidden"
              style={{ height: 320, borderRadius: "var(--radius-lg)", border: "1px solid var(--color-cream)" }}
            >
              <ItemViewer
                view={shown(kind, flat ? flatSlots : slots, size)}
                name={name || "this piece"}
              />
            </div>
          )}

          {editing && slots[editing]?.lifted && (
            <BackgroundDialog
              title={`Touch up the ${SIDE_LABELS[editing].toLowerCase()}`}
              lifted={slots[editing].lifted}
              onSave={(lifted) => touchUp(editing, lifted)}
              onClose={() => setEditing(null)}
            />
          )}

          <ul className="mt-4 list-disc space-y-1 pl-5 text-body-sm" style={{ color: "var(--color-slate)" }}>
            {(flat ? FLAT_TIPS : SOLID_TIPS).map((tip) => <li key={tip}>{tip}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
