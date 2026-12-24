/**
 * The optional 3D view of a product: five or six photos the viewer turns into a
 * shape a buyer can rotate. The right side is the optional sixth. Without it the
 * viewer mirrors the left side and says so.
 */

export const REQUIRED_SIDES = ["front", "back", "left", "top", "bottom"] as const;
export const VIEW_SIDES = [...REQUIRED_SIDES, "right"] as const;
export type RequiredSide = (typeof REQUIRED_SIDES)[number];
export type ViewSide = (typeof VIEW_SIDES)[number];
/** One value per side: the five required ones, and the right side if there is one. */
export type PerSide<T> = Record<RequiredSide, T> & { right?: T };
export type ViewPhotos = PerSide<string>;

/** What products.view_3d holds. */
export type View3D = { enabled: boolean; photos: Partial<ViewPhotos> };

export const SIDE_LABELS: Record<ViewSide, string> = {
  front: "Front",
  back: "Back",
  left: "Left side",
  top: "Top",
  bottom: "Bottom",
  right: "Right side",
};

/** Only photos the brand uploaded itself, to its own folder, are ever used. */
function isOwnPhoto(url: unknown, companyId: string): url is string {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  if (typeof url !== "string" || !base || !companyId) return false;
  const prefix = `${base}/storage/v1/object/public/product-images/${companyId}/`;
  return url.startsWith(prefix) && /^[A-Za-z0-9-]+\.(png|jpeg|webp|gif)$/.test(url.slice(prefix.length));
}

/** Read a stored or submitted value, dropping anything that isn't a photo of the brand's own. */
export function readView3D(value: unknown, companyId: string): View3D | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { enabled, photos } = value as { enabled?: unknown; photos?: unknown };
  const source = (photos && typeof photos === "object" ? photos : {}) as Record<string, unknown>;
  const kept: Partial<ViewPhotos> = {};
  for (const side of VIEW_SIDES) {
    const url = source[side];
    if (isOwnPhoto(url, companyId)) kept[side] = url;
  }
  return { enabled: enabled === true, photos: kept };
}

export function missingSides(photos: Partial<Record<ViewSide, unknown>>): RequiredSide[] {
  return REQUIRED_SIDES.filter((side) => !photos[side]);
}

/** Validate a view a brand is saving. Turned on, it needs the five required photos. */
export function parseView3DInput(
  value: unknown,
  companyId: string
): { ok: true; value: View3D | null } | { ok: false; error: string } {
  if (value === null) return { ok: true, value: null };
  const view = readView3D(value, companyId);
  if (!view) return { ok: false, error: "The 3D view could not be read." };
  if (view.enabled) {
    const missing = missingSides(view.photos);
    if (missing.length > 0) {
      return { ok: false, error: missingMessage(missing) };
    }
  }
  return { ok: true, value: view };
}

export function missingMessage(missing: ViewSide[]): string {
  return `The 3D view needs at least 5 photos. Still missing: ${missing.map((s) => SIDE_LABELS[s].toLowerCase()).join(", ")}.`;
}

/** The photos a buyer's page may show, or null when the view is off or incomplete. */
export function publicViewPhotos(value: unknown, companyId: string): ViewPhotos | null {
  const view = readView3D(value, companyId);
  if (!view?.enabled || missingSides(view.photos).length > 0) return null;
  return view.photos as ViewPhotos;
}
