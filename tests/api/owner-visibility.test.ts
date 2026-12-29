import { describe, it, expect, vi, beforeEach } from "vitest";
import { makeRequest } from "../setup";

const findOwnRecords = vi.fn();
const issueOtp = vi.fn(() => Promise.resolve());
const consumeOtp = vi.fn();
const checkOtpProof = vi.fn();
const update = vi.fn();
const updatedIds = vi.fn();
const pending: Promise<unknown>[] = [];

vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (fn: () => Promise<unknown>) => pending.push(fn()),
}));
vi.mock("@/lib/rate-limit", () => ({ rateLimitAsync: () => Promise.resolve(true), getIp: () => "ip" }));
vi.mock("@/lib/owner-lookup", () => ({ findOwnRecords }));
vi.mock("@/lib/otp", () => ({ issueOtp, consumeOtp, checkOtpProof, BAD_CODE: "bad code" }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      update: (v: unknown) => {
        update(v);
        return { in: (_c: string, ids: string[]) => { updatedIds(ids); return Promise.resolve({ error: null }); } };
      },
    }),
  }),
}));

const code = (await import("@/app/api/ownership/visibility/code/route")).POST;
const verify = (await import("@/app/api/ownership/visibility/verify/route")).POST;
const save = (await import("@/app/api/ownership/visibility/route")).POST;

const mine = [{ id: "r2", owner_name: "Ada Obi", name_public: false, display_name: null }, { id: "r1", owner_name: "Ada Obi", name_public: true, display_name: null }];
const who = { tag_id: "tag", email: "Ada@Example.com" };

describe("owner visibility API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    pending.length = 0;
    findOwnRecords.mockResolvedValue(mine);
    checkOtpProof.mockResolvedValue(true);
    consumeOtp.mockResolvedValue("proof");
  });

  it("answers the same for a stranger, but only emails people on the record", async () => {
    const real = await code(makeRequest(who));
    await Promise.all(pending);
    expect(issueOtp).toHaveBeenCalledTimes(1);

    findOwnRecords.mockResolvedValue([]);
    const stranger = await code(makeRequest({ ...who, email: "x@example.com" }));
    await Promise.all(pending);
    expect(issueOtp).toHaveBeenCalledTimes(1);

    expect(stranger.status).toBe(real.status);
    expect(await stranger.json()).toEqual(await real.json());
  });

  it("gives the same error for a bad code and for someone not on the record", async () => {
    consumeOtp.mockResolvedValue(null);
    const bad = await verify(makeRequest({ ...who, code: "000000" }));
    consumeOtp.mockResolvedValue("proof");
    findOwnRecords.mockResolvedValue([]);
    const stranger = await verify(makeRequest({ ...who, code: "123456" }));
    expect([bad.status, stranger.status]).toEqual([400, 400]);
    expect(await stranger.json()).toEqual(await bad.json());
  });

  it("returns the owner's current choice once verified", async () => {
    const res = await verify(makeRequest({ ...who, code: "123456" }));
    expect(await res.json()).toEqual({ verification: "proof", name: "Ada Obi", display_name: "Ada Obi", name_public: false });
  });

  it("won't save without proof", async () => {
    checkOtpProof.mockResolvedValue(false);
    const res = await save(makeRequest({ ...who, verification: "nope", name_public: true }));
    expect(res.status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it("saves to all of the person's entries, and needs a real true or false", async () => {
    expect((await save(makeRequest({ ...who, verification: "proof", name_public: "yes" }))).status).toBe(400);
    expect((await save(makeRequest({ ...who, verification: "proof", name_public: true, display_name: "The Collector" }))).status).toBe(200);
    expect(update).toHaveBeenCalledExactlyOnceWith({ name_public: true, display_name: "The Collector" });
    expect(updatedIds).toHaveBeenCalledWith(["r2", "r1"]);
  });

  it("won't go public without a name, and keeps the saved one when going private", async () => {
    expect((await save(makeRequest({ ...who, verification: "proof", name_public: true, display_name: "  " }))).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
    expect((await save(makeRequest({ ...who, verification: "proof", name_public: false }))).status).toBe(200);
    expect(update).toHaveBeenCalledExactlyOnceWith({ name_public: false });
  });
});
