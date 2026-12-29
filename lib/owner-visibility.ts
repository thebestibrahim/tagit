import { normalizeEmail } from "@/lib/utils";

/**
 * What the public scan page may say about owners.
 *
 * Owner emails and hidden names must never reach a client component's props:
 * anything passed there is readable in the page source by whoever scans. Turn
 * records into these shapes on the server, and pass only these on.
 */
export const PRIVATE_OWNER = "Private owner";
export const PRIVATELY_OWNED = "Privately owned";
export const MAX_NAME_LENGTH = 120;

/** Every column the public shapes need. Keep in step with OwnerRecordRow. */
export const OWNER_COLUMNS =
  "id, owner_name, owner_email, display_name, acquisition_type, acquired_at, acquired_from_id, sale_price, currency, is_current, name_public";

export type OwnerRecordRow = {
  id: string;
  owner_name: string;
  owner_email: string;
  /** The name they chose to show. Null means owner_name. */
  display_name: string | null;
  acquisition_type: string;
  acquired_at: string;
  acquired_from_id: string | null;
  sale_price: number | null;
  currency: string;
  is_current: boolean;
  name_public: boolean;
};

export type PublicOwnerEntry = {
  id: string;
  name: string;
  current: boolean;
  acquisitionType: string;
  acquiredAt: string;
  /** Null when there is none, or when either side of the sale is private. */
  price: string | null;
};

export type PublicCurrentOwner = {
  /** Null when the owner is private. */
  name: string | null;
  /** A masked address the owner would recognise. Null unless their legal name shows. */
  emailHint: string | null;
  currency: string;
};

/** Only an explicit true makes a name public. */
export function isNamePublic(value: unknown): boolean {
  return value === true;
}

/**
 * The name to show, from what an owner typed. Undefined when it has nothing
 * readable in it; null when it's just their legal name.
 */
export function parseDisplayName(value: unknown, legalName: string): string | null | undefined {
  // Invisible and direction-changing characters can fake or blank out a name.
  const name = cleanName(typeof value === "string" ? value.replace(/\p{C}/gu, "") : value);
  if (!name || !/[\p{L}\p{N}]/u.test(name)) return undefined;
  return name === legalName ? null : name;
}

/**
 * True when the page doesn't show their legal name, whether they're private or
 * go by another name. Nothing public may then hint at who they really are.
 */
export function hidesLegalName(r: { name_public: boolean; display_name: string | null }): boolean {
  return !isNamePublic(r.name_public) || r.display_name !== null;
}

/** Trimmed, single-spaced name, or null when it's empty or too long. */
export function cleanName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name && name.length <= MAX_NAME_LENGTH ? name : null;
}

// A fixed number of stars, so the mask doesn't give away the length.
export function maskEmail(email: string): string | null {
  const [local, domain] = email.split("@");
  if (!local || !domain) return null;
  return `${local.slice(0, local.length > 2 ? 2 : 1)}****@${domain}`;
}

/**
 * The name the page may show, or null for a private owner. If a query forgot
 * display_name we can't tell whether they use another name, so show nothing
 * rather than risk their legal one.
 */
function shownName(r: OwnerRecordRow): string | null {
  if (!isNamePublic(r.name_public) || r.display_name === undefined) return null;
  return r.display_name || r.owner_name;
}

export function publicOwnerEntries(records: OwnerRecordRow[]): PublicOwnerEntry[] {
  const byId = new Map(records.map((r) => [r.id, r]));
  return records.map((r) => {
    const seller = r.acquired_from_id ? byId.get(r.acquired_from_id) : undefined;
    const priceIsPublic = isNamePublic(r.name_public) && (!r.acquired_from_id || isNamePublic(seller?.name_public));
    return {
      id: r.id,
      name: shownName(r) ?? PRIVATE_OWNER,
      current: r.is_current,
      acquisitionType: r.acquisition_type,
      acquiredAt: r.acquired_at,
      price: r.sale_price && priceIsPublic ? `${r.currency} ${r.sale_price.toLocaleString()}` : null,
    };
  });
}

export function publicCurrentOwner(record: OwnerRecordRow): PublicCurrentOwner {
  return {
    name: shownName(record),
    emailHint: hidesLegalName(record) ? null : maskEmail(record.owner_email),
    currency: record.currency || "NGN",
  };
}

/** The records on a piece that belong to an email, newest first. */
export function recordsForEmail<T extends { owner_email: string; acquired_at: string | null }>(
  records: T[],
  email: string
): T[] {
  const wanted = normalizeEmail(email);
  return records
    .filter((r) => normalizeEmail(r.owner_email) === wanted)
    .sort((a, b) => (b.acquired_at ?? "").localeCompare(a.acquired_at ?? ""));
}
