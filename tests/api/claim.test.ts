import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest } from "../setup";

const mockCheckOtpProof = vi.fn();
const mockTagSelect = vi.fn();
const mockOwnerSelect = vi.fn();
const mockClaimsSelect = vi.fn();
const mockClaimInsert = vi.fn();
const mockTagsProductSelect = vi.fn();
const mockCompanySelect = vi.fn();
const mockSendClaimNotificationEmail = vi.fn(() => Promise.resolve());
const mockGetSiblingTagIds = vi.fn();
const mockReleaseExpiredClaims = vi.fn(() => Promise.resolve());

vi.mock("@supabase/supabase-js", () => ({
  createClient: vi.fn(() => ({
    from: vi.fn((table: string) => {
      if (table === "tags") {
        return {
          select: vi.fn((cols: string) => {
            if (cols.includes("products")) {
              return {
                eq: vi.fn(() => ({
                  single: vi.fn(() => Promise.resolve(mockTagsProductSelect())),
                })),
              };
            }
            return {
              eq: vi.fn(() => ({
                single: vi.fn(() => Promise.resolve(mockTagSelect())),
              })),
            };
          }),
        };
      }
      if (table === "ownership_records") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn(() => ({
                limit: vi.fn(() => Promise.resolve(mockOwnerSelect())),
              })),
            })),
          })),
        };
      }
      if (table === "ownership_claims") {
        return {
          select: vi.fn(() => ({
            in: vi.fn(() => ({
              eq: vi.fn(() => ({
                limit: vi.fn(() => Promise.resolve(mockClaimsSelect())),
              })),
            })),
          })),
          insert: vi.fn(() => ({
            select: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve(mockClaimInsert())),
            })),
          })),
        };
      }
      if (table === "companies") {
        return {
          select: vi.fn(() => ({
            eq: vi.fn(() => ({
              single: vi.fn(() => Promise.resolve(mockCompanySelect())),
            })),
          })),
        };
      }
      return {};
    }),
  })),
}));

vi.mock("@/lib/otp", () => ({ checkOtpProof: mockCheckOtpProof }));

vi.mock("@/lib/email", () => ({
  sendClaimNotificationEmail: mockSendClaimNotificationEmail,
  APP_URL: "http://localhost:3000",
}));

vi.mock("@/lib/claims", () => ({
  claimExpiresAt: () => "2026-07-01T00:00:00.000Z",
  releaseExpiredClaims: mockReleaseExpiredClaims,
}));

vi.mock("@/lib/tags", () => ({
  getSiblingTagIds: mockGetSiblingTagIds,
}));

vi.mock("next/headers", () => ({
  headers: vi.fn(() =>
    Promise.resolve({
      get: (key: string) => (key === "x-forwarded-for" ? "1.2.3.4" : null),
    })
  ),
}));

const { POST } = await import("@/app/api/claim/route");

const validBody = {
  tag_id: "tag-uuid",
  claimant_name: "Amara Okafor",
  claimant_email: "amara@example.com",
  verification: "otp-1",
};

describe("POST /api/claim", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCheckOtpProof.mockResolvedValue(true);
    mockTagSelect.mockReturnValue({
      data: { id: "tag-uuid", status: "live", company_id: "company-uuid", short_id: "ABC123", product_id: "product-uuid" },
      error: null,
    });
    mockGetSiblingTagIds.mockResolvedValue(["tag-uuid"]);
    mockOwnerSelect.mockReturnValue({ data: [], error: null });
    mockClaimsSelect.mockReturnValue({ data: [], error: null });
    mockClaimInsert.mockReturnValue({ data: { id: "claim-uuid" }, error: null });
    mockTagsProductSelect.mockReturnValue({ data: { products: { name: "The Midnight Tote" } }, error: null });
    mockCompanySelect.mockReturnValue({ data: { email: "brand@example.com", name: "Studio Noir" }, error: null });
  });

  it("returns 400 when required fields are missing", async () => {
    const res = await POST(makeRequest({ tag_id: "tag-uuid" }));
    expect(res.status).toBe(400);
  });

  it("returns 403 and does not create a claim without proof of the email", async () => {
    mockCheckOtpProof.mockResolvedValue(false);
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(403);
    expect(mockClaimInsert).not.toHaveBeenCalled();
  });

  it("returns 404 when the tag does not exist", async () => {
    mockTagSelect.mockReturnValue({ data: null, error: null });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(404);
  });

  it("returns 409 when the tag is not in a claimable state", async () => {
    mockTagSelect.mockReturnValue({
      data: { id: "tag-uuid", status: "owned", company_id: "company-uuid", short_id: "ABC123", product_id: null },
      error: null,
    });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(409);
  });

  it("returns 409 when the item already has a current owner", async () => {
    mockOwnerSelect.mockReturnValue({ data: [{ id: "owner-1" }], error: null });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(409);
  });

  it("returns 409 when a claim is already pending for the item", async () => {
    mockClaimsSelect.mockReturnValue({ data: [{ id: "claim-existing" }], error: null });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(409);
  });

  it("returns 500 when claim creation fails", async () => {
    mockClaimInsert.mockReturnValue({ data: null, error: { message: "db error" } });
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(500);
  });

  it("creates the claim and notifies the brand on success", async () => {
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(mockSendClaimNotificationEmail).toHaveBeenCalledWith(
      "brand@example.com",
      expect.objectContaining({
        companyName: "Studio Noir",
        productName: "The Midnight Tote",
        claimantName: "Amara Okafor",
      })
    );
  });

  it("still succeeds even if the notification email fails", async () => {
    mockSendClaimNotificationEmail.mockRejectedValueOnce(new Error("resend down"));
    const res = await POST(makeRequest(validBody));
    expect(res.status).toBe(200);
  });
});
