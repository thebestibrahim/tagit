import { createClient as createServerClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { closeOrder } from "@/lib/orders/actions";
import { CANCELLABLE } from "@/lib/orders/shared";
import { NextResponse } from "next/server";

// A brand can walk away from any order it has not paid for.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const authClient = await createServerClient();
  const { data: { user } } = await authClient.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const { data: batch } = await admin.from("tag_batches").select("company_id").eq("id", id).maybeSingle();
  if (!batch || batch.company_id !== user.id) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  const result = await closeOrder(admin, id, { as: "cancelled", from: CANCELLABLE, reason: "Cancelled before payment, at the brand's request.", event: "cancelled" });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  return NextResponse.json({ success: true });
}
