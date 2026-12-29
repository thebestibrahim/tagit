import { NextResponse } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth";
import { closeHandoff, syncLaptop } from "@/lib/handoff/server";
import { MAX_ITEMS, Wanted } from "@/lib/handoff/shared";

type Context = { params: Promise<{ id: string }> };
const Sync = z.object({ wanted: Wanted, done: z.array(z.object({ id: z.uuid(), ok: z.boolean() })).max(MAX_ITEMS) });

// POST: the laptop checking in, every couple of seconds while the form is open.
export async function POST(request: Request, { params }: Context) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  const body = Sync.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) return NextResponse.json({ error: "That request could not be read." }, { status: 400 });
  const state = await syncLaptop(user.id, id.data, body.data.wanted, body.data.done);
  return state ? NextResponse.json(state) : NextResponse.json({ error: "This code has expired." }, { status: 410 });
}

// DELETE: the form was saved or closed.
export async function DELETE(_request: Request, { params }: Context) {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = z.uuid().safeParse((await params).id);
  if (id.success) await closeHandoff(user.id, id.data);
  return NextResponse.json({ success: true });
}
