import { z } from "zod";
import { FLAT_SIDES, REQUIRED_SIDES, SIDE_LABELS, VIEW_SIDES, type FlatSide, type ViewSide } from "@/lib/item-view/sides";

/**
 * Sending photos from a phone to a product form open on a laptop. Every photo
 * has a target: the product photos, or one side of the 3D view.
 */

export const TARGETS = ["gallery", ...VIEW_SIDES.map((s) => `solid:${s}` as const), ...FLAT_SIDES.map((s) => `flat:${s}` as const)] as const;
export type Target = (typeof TARGETS)[number];
export type TargetGroup = "gallery" | "solid" | "flat";

/** What the laptop's form still has room for, kept up to date as it changes. */
export const Wanted = z.object({
  name: z.string().trim().max(200),
  /** Product photos that still fit. */
  room: z.number().int().min(0).max(20),
  /** The 3D view when it is on, with the sides that already have a photo. */
  view: z.object({ kind: z.enum(["solid", "flat"]), filled: z.array(z.string().max(10)).max(6) }).nullable(),
});
export type Wanted = z.infer<typeof Wanted>;

/** sent: waiting for the laptop. placed: in the form. failed: the laptop couldn't use it. */
export type ItemStatus = "sent" | "placed" | "failed";
export type PhoneItem = { id: string; target: Target; status: ItemStatus };
export type PhoneState = { brand: string; wanted: Wanted; items: PhoneItem[]; laptopAway: boolean };
export type LaptopItem = { id: string; target: Target; url: string };

/** A laptop this quiet has gone to sleep. Hidden tabs still check in about once a minute. */
export const AWAY_AFTER_MS = 100_000;
/** How long a code lasts after the laptop last checked in. */
export const LIFETIME_MS = 60 * 60 * 1000;
export const MAX_ITEMS = 60;

export type Side = { target: Target; label: string; hint?: string; optional: boolean };

const SOLID_HINTS: Partial<Record<ViewSide, string>> = {
  left: "The front points right",
  right: "The front points left",
  top: "Front at the bottom of the photo",
  bottom: "Front at the top of the photo",
};
const FLAT_HINTS: Record<FlatSide, string> = {
  front: "All four corners in the photo",
  back: "All four corners in the photo",
  edge: "Hold the front to the left",
};

/** The sides to photograph for a 3D view, in the order the phone asks for them. */
export function sidesFor(view: Wanted["view"]): Side[] {
  if (!view) return [];
  if (view.kind === "flat") return FLAT_SIDES.map((s) => ({ target: `flat:${s}` as const, label: SIDE_LABELS[s], hint: FLAT_HINTS[s], optional: s !== "front" }));
  return VIEW_SIDES.map((s) => ({ target: `solid:${s}` as const, label: SIDE_LABELS[s], hint: SOLID_HINTS[s], optional: !(REQUIRED_SIDES as readonly string[]).includes(s) }));
}

export type SideState = "empty" | "sending" | "done" | "failed";

/** Where a side stands: what the phone last sent for it, then what the form holds. */
export function sideState(target: Target, wanted: Wanted, items: PhoneItem[], sending: Target[]): SideState {
  if (sending.includes(target)) return "sending";
  const last = items.findLast((i) => i.target === target);
  if (last?.status === "sent") return "sending";
  if (last?.status === "failed") return "failed";
  // Removed on the laptop, a placed photo is wanted again.
  return wanted.view?.filled.includes(target.split(":")[1]) ? "done" : "empty";
}
