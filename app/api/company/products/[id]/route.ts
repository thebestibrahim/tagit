import type { Json } from "@/types/database";
import { createClient } from "@/lib/supabase/server";
import { log } from "@/lib/logger";
import { NextResponse } from "next/server";
import { parseView3DInput } from "@/lib/item-view/sides";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // Verify ownership
  const { data: product } = await supabase
    .from("products")
    .select("id")
    .eq("id", id)
    .eq("company_id", user.id)
    .single();

  if (!product) return NextResponse.json({ error: "Product not found" }, { status: 404 });

  const body = await request.json().catch(() => ({}));
  const { name, retail_price, currency, industry_fields, photos, view_3d } = body;

  // Left out of the request, the stored 3D view stays as it is.
  const view = view_3d === undefined ? null : parseView3DInput(view_3d, user.id);
  if (view && !view.ok) return NextResponse.json({ error: view.error }, { status: 400 });

  const { error } = await supabase
    .from("products")
    .update({
      name,
      retail_price: retail_price ?? null,
      currency: currency ?? "NGN",
      industry_fields,
      photos: photos ?? [],
      ...(view ? { view_3d: view.value as Json } : {}),
    })
    .eq("id", id);

  if (error) { log.error("company/products", "Update failed", error); return NextResponse.json({ error: "Internal server error" }, { status: 500 }); }
  return NextResponse.json({ success: true });
}
