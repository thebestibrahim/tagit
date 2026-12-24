import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { closeOrder } from "@/lib/orders/actions";
import { NextResponse } from "next/server";

// Before approval this declines the order; after approval, but before payment,
// it cancels it. The record is kept either way so the brand can see why.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const authClient = await createServerClient();
  const { data: { user } } = await authClient.auth.getUser();
  if (!user || user.app_metadata?.role !== "tagit_admin") {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const reason = typeof body.reason === "string" ? body.reason : null;
  const admin = createAdminClient();

  const { data: batch } = await admin.from("tag_batches").select("status").eq("id", id).single();
  const reviewing = batch?.status === "pending";

  const result = await closeOrder(admin, id, {
    as: reviewing ? "declined" : "cancelled",
    from: reviewing ? ["pending"] : ["awaiting_payment"],
    reason,
    event: reviewing ? "declined" : "cancelled",
  });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ success: true });
}
