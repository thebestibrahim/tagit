import { describe, it, expect, vi, beforeEach } from "vitest";

const compare = vi.fn();
vi.mock("bcryptjs", () => ({ compare, hash: vi.fn() }));
vi.mock("@/lib/email", () => ({ sendOtpEmail: vi.fn() }));
const { consumeOtp, checkOtpProof } = await import("@/lib/otp");

let found: unknown[];
let proof: unknown;
let flipped: unknown[];
const update = vi.fn();

// Every filter returns the chain; awaiting it gives the rows for that query.
function client() {
  const chain = (rows: () => unknown) => {
    const c: Record<string, unknown> = {};
    for (const m of ["eq", "gt", "order", "limit", "select"]) c[m] = () => c;
    c.maybeSingle = () => Promise.resolve({ data: proof });
    c.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: rows() }).then(r);
    return c;
  };
  return {
    from: () => ({
      select: () => chain(() => found),
      update: (v: unknown) => { update(v); return chain(() => flipped); },
    }),
  } as unknown as Parameters<typeof consumeOtp>[0];
}

const consume = () => consumeOtp(client(), "a@example.com", "claim", "123456");

describe("consumeOtp", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    found = [{ id: "otp-1", code_hash: "h", attempts: 0 }];
    flipped = [{ id: "otp-1" }];
    compare.mockResolvedValue(true);
  });

  it("uses up a good code and returns its id", async () => {
    expect(await consume()).toBe("otp-1");
    expect(update).toHaveBeenCalledWith({ is_used: true });
  });
  it("rejects when there is no live code", async () => {
    found = [];
    expect(await consume()).toBeNull();
  });
  it("rejects after five attempts without checking the code", async () => {
    found = [{ id: "otp-1", code_hash: "h", attempts: 5 }];
    expect(await consume()).toBeNull();
    expect(compare).not.toHaveBeenCalled();
  });
  it("counts a wrong code", async () => {
    compare.mockResolvedValue(false);
    expect(await consume()).toBeNull();
    expect(update).toHaveBeenCalledExactlyOnceWith({ attempts: 1 });
  });
  it("rejects if another request used the code first", async () => {
    flipped = [];
    expect(await consume()).toBeNull();
  });
});

describe("checkOtpProof", () => {
  const good = () => ({ email: "a@example.com", purpose: "claim", is_used: true, created_at: new Date().toISOString() });
  const check = () => checkOtpProof(client(), "otp-1", "a@example.com", "claim");

  it("accepts a recent used code for the same email and purpose", async () => {
    proof = good();
    expect(await check()).toBe(true);
  });
  it.each([
    ["missing", null],
    ["not used", { is_used: false }],
    ["someone else's", { email: "b@example.com" }],
    ["for another purpose", { purpose: "transfer" }],
    ["too old", { created_at: new Date(Date.now() - 31 * 60 * 1000).toISOString() }],
  ])("rejects a proof that is %s", async (_n, over) => {
    proof = over && { ...good(), ...over };
    expect(await check()).toBe(false);
  });
});
