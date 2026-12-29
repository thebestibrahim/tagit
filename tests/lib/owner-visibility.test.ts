import { describe, it, expect } from "vitest";
import {
  cleanName,
  OWNER_COLUMNS,
  parseDisplayName,
  isNamePublic,
  maskEmail,
  publicCurrentOwner,
  publicOwnerEntries,
  recordsForEmail,
  type OwnerRecordRow,
} from "@/lib/owner-visibility";

const row = (over: Partial<OwnerRecordRow>): OwnerRecordRow => ({
  id: "a",
  owner_name: "Ada Obi",
  owner_email: "ada@example.com",
  display_name: null,
  acquisition_type: "origin",
  acquired_at: "2026-01-01T00:00:00Z",
  acquired_from_id: null,
  sale_price: null,
  currency: "NGN",
  is_current: true,
  name_public: true,
  ...over,
});

describe("owner visibility", () => {
  it("only an explicit true is public", () => {
    expect(isNamePublic(true)).toBe(true);
    for (const v of [undefined, null, false, "true", 1]) expect(isNamePublic(v)).toBe(false);
  });

  it("never lets a private owner's name or email out", () => {
    const r = row({ name_public: false, sale_price: 5000 });
    const out = JSON.stringify([publicOwnerEntries([r]), publicCurrentOwner(r)]);
    expect(out).not.toContain("Ada");
    expect(out).not.toContain("example.com");
    expect(out).not.toContain("5,000");
  });

  it("never lets a public owner's full email out", () => {
    const out = JSON.stringify([publicOwnerEntries([row({})]), publicCurrentOwner(row({}))]);
    expect(out).toContain("Ada Obi");
    expect(out).not.toContain("ada@example.com");
  });

  it("shows a price only when both sides are public", () => {
    const price = (seller: boolean, buyer: boolean) =>
      publicOwnerEntries([
        row({ id: "a", is_current: false, name_public: seller }),
        row({ id: "b", acquired_from_id: "a", sale_price: 5000, name_public: buyer }),
      ])[1].price;
    expect(price(true, true)).toBe("NGN 5,000");
    expect(price(false, true)).toBeNull();
    expect(price(true, false)).toBeNull();
  });

  it("masks emails without giving away their length", () => {
    expect(maskEmail("adaobi@example.com")).toBe("ad****@example.com");
    expect(maskEmail("al@example.com")).toBe("a****@example.com");
    expect(maskEmail("nonsense")).toBeNull();
  });

  it("tidies names and rejects empty or oversized ones", () => {
    expect(cleanName("  Ada   Obi ")).toBe("Ada Obi");
    expect(cleanName("   ")).toBeNull();
    expect(cleanName("x".repeat(121))).toBeNull();
    expect(cleanName(42)).toBeNull();
  });

  it("finds all of a person's records, newest first, whatever the case", () => {
    const rows = [
      row({ id: "old", owner_email: "ADA@example.com" }),
      row({ id: "other", owner_email: "ben@example.com" }),
      row({ id: "new", acquired_at: "2026-06-01T00:00:00Z" }),
    ];
    expect(recordsForEmail(rows, " Ada@Example.com ").map((r) => r.id)).toEqual(["new", "old"]);
  });

  it("shows a chosen name and gives no hint of the legal one", () => {
    const r = row({ display_name: "The Collector" });
    const out = JSON.stringify([publicOwnerEntries([r]), publicCurrentOwner(r)]);
    expect(out).toContain("The Collector");
    expect(out).not.toContain("Ada");
    expect(out).not.toContain("example.com");
  });

  it("keeps a private owner private even with a display name saved", () => {
    const r = row({ name_public: false, display_name: "The Collector" });
    expect(JSON.stringify([publicOwnerEntries([r]), publicCurrentOwner(r)])).not.toContain("Collector");
  });

  it("requires something readable as a display name", () => {
    expect(parseDisplayName(" The  Collector ", "Ada Obi")).toBe("The Collector");
    expect(parseDisplayName("Ada Obi", "Ada Obi")).toBeNull();
    for (const bad of [undefined, "", "   ", "...", "\u200b\u202e", "x".repeat(121)]) {
      expect(parseDisplayName(bad, "Ada Obi")).toBeUndefined();
    }
  });

  it("hides the name if a query forgot to load the display name", () => {
    const r = row({ display_name: undefined as unknown as null });
    const out = JSON.stringify([publicOwnerEntries([r]), publicCurrentOwner(r)]);
    expect(out).not.toContain("Ada");
    expect(out).not.toContain("example.com");
  });

  it("loads every column the page relies on", () => {
    expect(OWNER_COLUMNS.split(", ").sort()).toEqual(Object.keys(row({})).sort());
  });
});
