"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import BackgroundDialog from "@/components/company/BackgroundDialog";
import { PhoneButton, type PhonePhotos } from "@/components/company/PhonePhotos";
import { CutoutError, liftItem, onBackdrop, type Backdrop, type Lifted } from "@/lib/cutout/lift";
import { PHOTO_ACCEPT, preparePhotos } from "@/lib/photo";

export const MAX_PHOTOS = 5;

/**
 * `url` is what's shown. `file` is set while it still has to be uploaded.
 * `source` is the photo as it came, so its background can be put back.
 */
type Photo = { id: string; url: string; file?: File; source: { url: string; file?: File }; lifted?: Lifted; backdrop?: Backdrop | null };

const fresh = (url: string, file?: File): Photo => ({ id: crypto.randomUUID(), url, file, source: { url, file } });

/** The photos of a product, shared by the add and edit forms. */
export function useProductPhotos(initial: string[]) {
  const [photos, setPhotos] = useState<Photo[]>(() => initial.map((url, i) => ({ ...fresh(url), id: `saved-${i}` })));
  const [busy, setBusy] = useState(false);
  const room = Math.max(0, MAX_PHOTOS - photos.length);

  const add = (files: File[]) => setPhotos((prev) => [...prev, ...files.map((file) => fresh(URL.createObjectURL(file), file))].slice(0, MAX_PHOTOS));

  // Release preview images when the form closes.
  const latest = useRef(photos);
  useEffect(() => {
    latest.current = photos;
  });
  useEffect(() => () => latest.current.forEach((p) => [p.url, p.source.url].forEach((url) => url.startsWith("blob:") && URL.revokeObjectURL(url))), []);

  /** Upload what's new and return every photo's address, in order. */
  async function save(): Promise<string[]> {
    const urls: string[] = [];
    for (const photo of photos) {
      if (!photo.file) {
        urls.push(photo.url);
        continue;
      }
      // The server checks the real bytes before anything reaches the public bucket.
      const form = new FormData();
      form.append("file", photo.file);
      const res = await fetch("/api/company/products/upload-image", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Upload failed");
      urls.push(json.url);
      // Keep finished uploads, so trying again doesn't send them twice.
      setPhotos((prev) => prev.map((p) => (p.id === photo.id ? { ...p, url: json.url, file: undefined } : p)));
    }
    return urls;
  }

  return { photos, setPhotos, room, add, busy, setBusy, save };
}

export default function ProductPhotos({ state, phone, disabled }: { state: ReturnType<typeof useProductPhotos>; phone: PhonePhotos; disabled: boolean }) {
  const { photos, setPhotos, room, add, busy, setBusy } = state;
  const [working, setWorking] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; lifted: Lifted } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const locked = disabled || busy;

  const { register } = phone;
  useEffect(() =>
    register("gallery", (_, file) => {
      if (room === 0) return false;
      add([file]);
      return true;
    })
  );

  async function pick(files: File[]) {
    if (files.length === 0) return;
    setBusy(true);
    const { ready, failed } = await preparePhotos(files, room);
    add(ready);
    if (failed.length > 0) toast.error(`We couldn't open ${failed.join(", ")}. Try saving it as a JPG first.`);
    setBusy(false);
  }

  const change = (id: string, to: Partial<Photo>) => setPhotos((prev) => prev.map((p) => (p.id === id ? { ...p, ...to } : p)));

  /** The item in a photo, found once and kept. Null when there isn't one. */
  async function lift(photo: Photo): Promise<Lifted | null> {
    if (photo.lifted) return photo.lifted;
    const lifted = await liftItem(photo.source.file ?? (await fetch(photo.source.url).then((r) => r.blob())));
    if (lifted) change(photo.id, { lifted });
    return lifted;
  }

  async function edit(photo: Photo) {
    setBusy(true);
    setWorking(photo.id);
    try {
      const lifted = await lift(photo);
      if (lifted) setEditing({ id: photo.id, lifted });
      else toast.error("We couldn't tell what the item is in that photo. Try one where it fills more of the picture.");
    } catch (error) {
      toast.error(error instanceof CutoutError ? error.message : "That photo couldn't be opened.");
    }
    setWorking(null);
    setBusy(false);
  }

  /** Put a photo on a background, or back as it was. False when nothing is left of the item. */
  async function apply(photo: Photo, lifted: Lifted, backdrop: Backdrop | null) {
    if (backdrop === null) {
      change(photo.id, { ...photo.source, file: photo.source.file, lifted, backdrop });
      return true;
    }
    const blob = await onBackdrop(lifted, backdrop);
    if (!blob) return false;
    const file = new File([blob], "photo.jpg", { type: blob.type });
    change(photo.id, { url: URL.createObjectURL(file), file, lifted, backdrop });
    return true;
  }

  async function save(lifted: Lifted, backdrop: Backdrop | null) {
    const photo = photos.find((p) => p.id === editing?.id);
    if (photo && !(await apply(photo, lifted, backdrop))) {
      toast.error("There's nothing left of the item. Undo some of the erasing first.");
      return false;
    }
    setEditing(null);
    return true;
  }

  async function saveAll(lifted: Lifted, backdrop: Backdrop | null) {
    const others = photos.filter((p) => p.id !== editing?.id);
    if (!(await save(lifted, backdrop))) return;
    setBusy(true);
    let missed = 0;
    for (const photo of others) {
      setWorking(photo.id);
      try {
        const found = await lift(photo);
        if (!found || !(await apply(photo, found, backdrop))) missed++;
      } catch {
        missed++;
      }
    }
    setWorking(null);
    setBusy(false);
    if (missed > 0) toast.error(missed === 1 ? "One photo kept its own background, because we couldn't find the item in it." : `${missed} photos kept their own background, because we couldn't find the item in them.`);
  }

  const current = photos.find((p) => p.id === editing?.id);

  return (
    <div className="card-raised rounded-xl p-6">
      <div className="mb-4 flex items-start justify-between gap-4">
        <div>
          <h2 className="text-body font-semibold mb-1" style={{ color: "var(--color-charcoal)" }}>Product photos</h2>
          <p className="text-body-sm" style={{ color: "var(--color-slate)" }}>Up to {MAX_PHOTOS} images. First image shown on the scan page.</p>
        </div>
        <PhoneButton phone={phone} disabled={disabled} />
      </div>

      <div className="flex flex-wrap gap-3">
        {photos.map((photo, i) => (
          <div key={photo.id} style={{ width: 104 }}>
            <div className="relative overflow-hidden" style={{ height: 104, borderRadius: "var(--radius-md)", border: "1px solid var(--color-cream)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- may be a blob URL */}
              <img src={photo.url} alt={`Product photo ${i + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
              {working === photo.id && (
                <span className="absolute inset-0 flex items-center justify-center" style={{ backgroundColor: "rgba(250,250,248,0.72)" }}>
                  <Loader2 size={20} className="animate-spin" style={{ color: "var(--color-onyx)" }} />
                </span>
              )}
              {!locked && (
                <button
                  type="button"
                  onClick={() => setPhotos((prev) => prev.filter((p) => p.id !== photo.id))}
                  aria-label={`Remove photo ${i + 1}`}
                  className="absolute flex items-center justify-center"
                  style={{ top: 4, right: 4, width: 24, height: 24, borderRadius: "50%", backgroundColor: "rgba(10,10,11,0.7)", border: "none", cursor: "pointer" }}
                >
                  <X size={12} color="#fff" />
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={locked}
              onClick={() => edit(photo)}
              aria-label={`Change the background of photo ${i + 1}`}
              className="mt-1 w-full py-1.5 text-center text-body-sm font-medium underline-offset-4 hover:underline disabled:no-underline"
              style={{ color: locked && working !== photo.id ? "var(--color-slate)" : "var(--color-charcoal)", cursor: locked ? "default" : "pointer" }}
            >
              {working === photo.id ? "Working" : "Background"}
            </button>
          </div>
        ))}

        {room > 0 && (
          <button
            type="button"
            disabled={locked}
            onClick={() => picker.current?.click()}
            className="flex flex-col items-center justify-center gap-1"
            style={{ width: 104, height: 104, borderRadius: "var(--radius-md)", border: "2px dashed var(--color-stone)", backgroundColor: "var(--color-smoke)", cursor: locked ? "default" : "pointer", color: "var(--color-slate)" }}
          >
            {busy && !working ? <Loader2 size={20} className="animate-spin" /> : <ImagePlus size={20} />}
            <span className="text-caption">{busy && !working ? "Preparing" : "Add photo"}</span>
          </button>
        )}
      </div>

      <input
        ref={picker}
        type="file"
        accept={PHOTO_ACCEPT}
        multiple
        aria-label="Product photos"
        style={{ display: "none" }}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void pick(files);
        }}
      />

      {editing && current && (
        <BackgroundDialog
          title="Photo background"
          lifted={editing.lifted}
          // The same as the last photo done, so a set matches without trying.
          backdrop={current.backdrop !== undefined ? current.backdrop : (photos.findLast((p) => p.backdrop)?.backdrop ?? { color: "#EDE4D3", texture: "linen" })}
          onSave={async (lifted, backdrop) => void (await save(lifted, backdrop))}
          onSaveAll={photos.length > 1 ? saveAll : undefined}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}
