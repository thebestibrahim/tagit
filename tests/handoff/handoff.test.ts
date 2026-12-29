import { beforeEach, describe, expect, it, vi } from "vitest";

/** Just enough of the database and storage to run the handoff for real. */
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const files = new Map<string, Uint8Array>();
let n = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;

function query(table: string) {
  const tests: ((r: Row) => boolean)[] = [];
  let act: "select" | "insert" | "update" | "delete" = "select";
  let value: Row = {};
  const run = () => {
    const rows = (tables[table] ??= []);
    if (act === "insert") {
      const row = { id: uuid(), created_at: n, status: "sent", laptop_seen_at: new Date().toISOString(), phone_seen_at: null, ...value };
      rows.push(row);
      return [row];
    }
    const hit = rows.filter((r) => tests.every((t) => t(r)));
    if (act === "update") hit.forEach((r) => Object.assign(r, value));
    if (act === "delete") {
      tables[table] = rows.filter((r) => !hit.includes(r));
      if (table === "photo_handoffs") tables.photo_handoff_items = (tables.photo_handoff_items ?? []).filter((i) => !hit.some((h) => h.id === i.handoff_id));
    }
    return hit;
  };
  const q = {
    select: () => q,
    insert: (v: Row) => ((act = "insert"), (value = v), q),
    update: (v: Row) => ((act = "update"), (value = v), q),
    delete: () => ((act = "delete"), q),
    eq: (k: string, v: unknown) => (tests.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => (tests.push((r) => v.includes(r[k])), q),
    gt: (k: string, v: string) => (tests.push((r) => (r[k] as string) > v), q),
    lt: (k: string, v: string) => (tests.push((r) => (r[k] as string) < v), q),
    order: () => q,
    limit: () => q,
    single: async () => ({ data: run()[0] ?? null }),
    maybeSingle: async () => ({ data: run()[0] ?? null }),
    then: (done: (v: unknown) => unknown) => {
      const data = run();
      return Promise.resolve({ data, count: data.length, error: null }).then(done);
    },
  };
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: query,
    storage: {
      from: () => ({
        upload: async (path: string, bytes: Uint8Array) => (files.set(path, bytes), { error: null }),
        remove: async (paths: string[]) => (paths.forEach((p) => files.delete(p)), { error: null }),
        createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: `signed:${path}` })) }),
      }),
    },
  }),
}));
let user: { id: string } | null = null;
vi.mock("@/lib/auth", () => ({ getUser: async () => user }));
vi.mock("@/lib/rate-limit", () => ({ rateLimitAsync: async () => true }));

const { POST: open } = await import("@/app/api/company/handoff/route");
const laptop = await import("@/app/api/company/handoff/[id]/route");
const phone = await import("@/app/api/snap/[token]/route");
const { sidesFor, sideState } = await import("@/lib/handoff/shared");

const wanted = { name: "Beach", room: 5, view: { kind: "flat" as const, filled: [] as string[] } };
const json = (body: unknown) => new Request("http://t/", { method: "POST", body: JSON.stringify(body) });
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const photo = (target: string, bytes = JPEG) => {
  const form = new FormData();
  form.append("file", new File([bytes], "a.jpg", { type: "image/jpeg" }));
  form.append("target", target);
  return new Request("http://t/", { method: "POST", body: form });
};
const start = async () => (await (await open(json(wanted))).json()) as { id: string; token: string };
const sync = (id: string, done: unknown[] = []) => laptop.POST(json({ wanted, done }), { params: Promise.resolve({ id }) });
const snap = (token: string, target = "flat:front", bytes = JPEG) => phone.POST(photo(target, bytes), { params: Promise.resolve({ token }) });
const look = (token: string) => phone.GET(new Request("http://t/"), { params: Promise.resolve({ token }) });

beforeEach(() => {
  for (const t of Object.keys(tables)) delete tables[t];
  files.clear();
  user = { id: "brand-a" };
  tables.companies = [{ id: "brand-a", name: "Brand A" }];
});

describe("photo handoff", () => {
  it("carries a photo from the phone to the laptop, then deletes it", async () => {
    const { id, token } = await start();
    expect((await (await sync(id)).json()).connected).toBe(false);
    expect(await (await look(token)).json()).toMatchObject({ brand: "Brand A", wanted, laptopAway: false });
    expect((await snap(token)).status).toBe(200);

    const { connected, items } = await (await sync(id)).json();
    expect(connected).toBe(true);
    expect(items).toMatchObject([{ target: "flat:front", url: expect.stringContaining("signed:") }]);
    expect(files.size).toBe(1);

    expect((await (await sync(id, [{ id: items[0].id, ok: true }])).json()).items).toEqual([]);
    expect(files.size).toBe(0);
    expect((await (await look(token)).json()).items).toMatchObject([{ status: "placed" }]);
  });

  it("tells the phone when the laptop couldn't use a photo", async () => {
    const { id, token } = await start();
    await snap(token);
    const { items } = await (await sync(id)).json();
    await sync(id, [{ id: items[0].id, ok: false }]);
    expect((await (await look(token)).json()).items).toMatchObject([{ status: "failed" }]);
  });

  it("offers a photo again until the laptop says it has it", async () => {
    const { id, token } = await start();
    await snap(token);
    await sync(id);
    expect((await (await sync(id)).json()).items).toHaveLength(1);
  });

  it("stores only a hash of the link's key", async () => {
    const { token } = await start();
    expect(JSON.stringify(tables)).not.toContain(token);
  });

  it("stops working when the form closes, and clears what was waiting", async () => {
    const { id, token } = await start();
    await snap(token);
    await laptop.DELETE(new Request("http://t/"), { params: Promise.resolve({ id }) });
    expect(files.size).toBe(0);
    expect((await look(token)).status).toBe(410);
    expect((await snap(token)).status).toBe(410);
    expect((await sync(id)).status).toBe(410);
  });

  it("stops working once expired, and the next code sweeps it away", async () => {
    const { token } = await start();
    await snap(token);
    tables.photo_handoffs[0].expires_at = "2020-01-01T00:00:00.000Z";
    expect((await snap(token)).status).toBe(410);
    await start();
    expect(files.size).toBe(0);
    expect(tables.photo_handoffs).toHaveLength(1);
  });

  it("keeps one brand out of another's handoff", async () => {
    const { id, token } = await start();
    await snap(token);
    user = { id: "brand-b" };
    expect((await sync(id)).status).toBe(410);
    await laptop.DELETE(new Request("http://t/"), { params: Promise.resolve({ id }) });
    expect((await look(token)).status).toBe(200);
    user = null;
    expect((await sync(id)).status).toBe(401);
    expect((await open(json(wanted))).status).toBe(401);
  });

  it("refuses a wrong key, a made-up side and files that aren't photos", async () => {
    const { token } = await start();
    expect((await look("x".repeat(32))).status).toBe(410);
    expect((await look("../../etc")).status).toBe(410);
    expect((await snap(token, "flat:left")).status).toBe(400);
    expect((await snap(token, "flat:front", new Uint8Array(Buffer.from("<svg onload=x>")))).status).toBe(400);
    expect(files.size).toBe(0);
  });

  it("caps how many photos one code takes", async () => {
    const { token } = await start();
    for (let i = 0; i < 60; i++) await snap(token, "gallery");
    expect((await snap(token, "gallery")).status).toBe(429);
  });
});

describe("what the phone asks for", () => {
  it("follows the kind of piece, with optional sides last", () => {
    expect(sidesFor(null)).toEqual([]);
    expect(sidesFor({ kind: "flat", filled: [] }).map((s) => s.optional)).toEqual([false, true, true]);
    expect(sidesFor({ kind: "solid", filled: [] }).map((s) => s.optional)).toEqual([false, false, false, false, false, true]);
  });

  it("wants a side again when it is removed on the laptop", () => {
    const item = { id: "1", target: "flat:front" as const, status: "placed" as const };
    const has = { ...wanted, view: { kind: "flat" as const, filled: ["front"] } };
    expect(sideState("flat:front", has, [item], [])).toBe("done");
    expect(sideState("flat:front", wanted, [item], [])).toBe("empty");
    expect(sideState("flat:front", wanted, [{ ...item, status: "failed" }], [])).toBe("failed");
    expect(sideState("flat:front", has, [item], ["flat:front"])).toBe("sending");
  });
});
