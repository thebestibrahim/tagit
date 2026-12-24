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

export type OwnerRecordRow = {
  id: string;
  owner_name: string;
  owner_email: string;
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
  /** A masked address the owner would recognise. Null when private. */
  emailHint: string | null;
  currency: string;
};

/** Only an explicit true makes a name public. */
export function isNamePublic(value: unknown): boolean {
  return value === true;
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

export function publicOwnerEntries(records: OwnerRecordRow[]): PublicOwnerEntry[] {
  const byId = new Map(records.map((r) => [r.id, r]));
  return records.map((r) => {
    const seller = r.acquired_from_id ? byId.get(r.acquired_from_id) : undefined;
    const priceIsPublic = isNamePublic(r.name_public) && (!r.acquired_from_id || isNamePublic(seller?.name_public));
    return {
      id: r.id,
      name: isNamePublic(r.name_public) ? r.owner_name : PRIVATE_OWNER,
      current: r.is_current,
      acquisitionType: r.acquisition_type,
      acquiredAt: r.acquired_at,
      price: r.sale_price && priceIsPublic ? `${r.currency} ${r.sale_price.toLocaleString()}` : null,
    };
  });
}

export function publicCurrentOwner(record: OwnerRecordRow): PublicCurrentOwner {
  const shown = isNamePublic(record.name_public);
  return {
    name: shown ? record.owner_name : null,
    emailHint: shown ? maskEmail(record.owner_email) : null,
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
