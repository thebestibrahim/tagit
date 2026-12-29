/**
 * The optional 3D view of a product, in one of two kinds.
 *
 * Solid (shoes, bags, boxes): five or six photos the viewer turns into a shape a
 * buyer can rotate. The right side is the optional sixth. Without it the viewer
 * mirrors the left side and says so.
 *
 * Flat (paintings, prints, framed work): the front, and optionally the back and
 * one edge, on a thin block of the piece's own proportions. What wasn't
 * photographed is left plain and the viewer says so.
 */

export const REQUIRED_SIDES = ["front", "back", "left", "top", "bottom"] as const;
export const VIEW_SIDES = [...REQUIRED_SIDES, "right"] as const;
export type RequiredSide = (typeof REQUIRED_SIDES)[number];
export type ViewSide = (typeof VIEW_SIDES)[number];
/** One value per side: the five required ones, and the right side if there is one. */
export type PerSide<T> = Record<RequiredSide, T> & { right?: T };
export type ViewPhotos = PerSide<string>;

export const FLAT_SIDES = ["front", "back", "edge"] as const;
export type FlatSide = (typeof FLAT_SIDES)[number];
export type FlatPhotos = { front: string; back?: string; edge?: string };
/** Measurements in centimetres, all optional. The photos give the shape without them. */
export const MEASURES = ["width", "height", "depth"] as const;
export type FlatSize = Partial<Record<(typeof MEASURES)[number], number>>;

/** What products.view_3d holds. Views saved before flat pieces existed have no kind and are solid. */
export type View3D =
  | { enabled: boolean; kind: "solid"; photos: Partial<ViewPhotos> }
  | { enabled: boolean; kind: "flat"; photos: Partial<FlatPhotos>; size: FlatSize };
export type ViewKind = View3D["kind"];
/** A complete view, ready to show. */
export type ShownView = { kind: "solid"; photos: ViewPhotos } | { kind: "flat"; photos: FlatPhotos; size: FlatSize };

export const SIDE_LABELS: Record<ViewSide | FlatSide, string> = {
  edge: "Right edge",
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
  const { enabled, kind, photos, size } = value as Record<string, unknown>;
  const source = (photos && typeof photos === "object" ? photos : {}) as Record<string, unknown>;
  const own = (sides: readonly string[]) => Object.fromEntries(sides.filter((side) => isOwnPhoto(source[side], companyId)).map((side) => [side, source[side]]));
  if (kind === "flat") return { enabled: enabled === true, kind, photos: own(FLAT_SIDES), size: readSize(size) };
  return { enabled: enabled === true, kind: "solid", photos: own(VIEW_SIDES) };
}

function readSize(value: unknown): FlatSize {
  const source = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const ok = (n: unknown) => typeof n === "number" && n > 0 && n <= 5000;
  return Object.fromEntries(MEASURES.filter((m) => ok(source[m])).map((m) => [m, source[m]]));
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
  const problem = view.enabled ? incomplete(view) : null;
  return problem ? { ok: false, error: problem } : { ok: true, value: view };
}

/** Why a view can't be shown yet, or null when it can. */
export function incomplete({ kind, photos }: { kind: ViewKind; photos: Partial<Record<ViewSide | FlatSide, unknown>> }): string | null {
  if (kind === "flat") return photos.front ? null : "The 3D view needs a photo of the front.";
  const missing = missingSides(photos);
  return missing.length > 0 ? missingMessage(missing) : null;
}

function missingMessage(missing: ViewSide[]): string {
  return `The 3D view needs at least 5 photos. Still missing: ${missing.map((s) => SIDE_LABELS[s].toLowerCase()).join(", ")}.`;
}

/** The view a buyer's page may show, or null when it is off or incomplete. */
export function publicView(value: unknown, companyId: string): ShownView | null {
  const view = readView3D(value, companyId);
  if (!view?.enabled || incomplete(view)) return null;
  const { kind, photos } = view;
  return (kind === "flat" ? { kind, photos, size: view.size } : { kind, photos }) as ShownView;
}
