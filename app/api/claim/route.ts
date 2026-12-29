import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { NextResponse } from "next/server";
import { sendClaimNotificationEmail, APP_URL } from "@/lib/email";
import { claimExpiresAt, releaseExpiredClaims } from "@/lib/claims";
import { checkOtpProof } from "@/lib/otp";
import { getSiblingTagIds } from "@/lib/tags";
import { normalizeEmail } from "@/lib/utils";
import { cleanName, isNamePublic, parseDisplayName } from "@/lib/owner-visibility";
import { headers } from "next/headers";

const admin = createAdminClient();

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { tag_id, claimant_name: rawClaimantName, claimant_email: rawClaimantEmail, claim_location, verification, name_public, display_name } = body as {
    tag_id?: string;
    claimant_name?: string;
    claimant_email?: string;
    claim_location?: string;
    verification?: string;
    name_public?: boolean;
    display_name?: string;
  };
  const claimant_name = cleanName(rawClaimantName);

  if (!tag_id || !claimant_name || !rawClaimantEmail || !verification) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const claimant_email = normalizeEmail(rawClaimantEmail);

  const displayName = isNamePublic(name_public) ? parseDisplayName(display_name, claimant_name) : null;
  if (displayName === undefined) {
    return NextResponse.json({ error: "Enter the name you want to show." }, { status: 400 });
  }

  // The email was confirmed at /api/claim/verify; this is the proof of it.
  if (!(await checkOtpProof(admin, verification, claimant_email, "claim"))) {
    return NextResponse.json({ error: "That took a while, so confirm your email again." }, { status: 403 });
  }

  // Verify tag is in a claimable state
  const { data: tagData } = await admin
    .from("tags")
    .select("id, status, company_id, short_id, product_id")
    .eq("id", tag_id)
    .single();

  const tag = tagData as {
    id: string;
    status: string;
    company_id: string;
    short_id: string;
    product_id: string | null;
  } | null;

  if (!tag) {
    return NextResponse.json({ error: "Tag not found" }, { status: 404 });
  }

  // A tag is claimable only while `live` (product attached, no owner).
  if (tag.status !== "live") {
    return NextResponse.json(
      { error: "This item is not available for claiming" },
      { status: 409 }
    );
  }

  // Ownership is unified across the product's tag group — resolve siblings and
  // expire any lapsed pending claims before deciding eligibility.
  const siblingIds = await getSiblingTagIds(admin, tag);
  await releaseExpiredClaims(admin, siblingIds);

  // If the item already has an owner (claim confirmed via any sibling tag), it
  // is not claimable.
  const { data: ownerRows } = await admin
    .from("ownership_records")
    .select("id")
    .in("tag_id", siblingIds)
    .eq("is_current", true)
    .limit(1);
  if ((ownerRows ?? []).length > 0) {
    return NextResponse.json(
      { error: "This item has already been claimed" },
      { status: 409 }
    );
  }

  // Lock the whole group: any still-pending claim on a sibling tag blocks a new
  // claim on this item.
  const { data: existingClaims } = await admin
    .from("ownership_claims")
    .select("id")
    .in("tag_id", siblingIds)
    .eq("status", "pending")
    .limit(1);

  if ((existingClaims ?? []).length > 0) {
    return NextResponse.json(
      { error: "A claim is already pending for this item" },
      { status: 409 }
    );
  }

  const headerStore = await headers();
  const ip = headerStore.get("x-forwarded-for") ?? headerStore.get("x-real-ip") ?? null;

  // Country of the claimant from Vercel edge geo (country level only) — mapped
  // to a full name. Powers the "Where ownership is being claimed" location card.
  // An explicit client-provided location still wins; geo is the fallback so the
  // data is captured even though the claim form collects no location field.
  const countryCode = headerStore.get("x-vercel-ip-country");
  let geoCountry: string | null = null;
  if (countryCode && /^[A-Za-z]{2}$/.test(countryCode)) {
    try {
      geoCountry = new Intl.DisplayNames(["en"], { type: "region" }).of(countryCode.toUpperCase()) ?? countryCode;
    } catch {
      geoCountry = countryCode;
    }
  }

  // Create claim
  const { data: claimData, error: claimError } = await admin
    .from("ownership_claims")
    .insert({
      tag_id,
      claimant_name,
      claimant_email,
      // Private unless they asked to be shown.
      name_public: isNamePublic(name_public),
      display_name: displayName,
      claim_ip: ip,
      claim_location: (claim_location?.trim() || geoCountry) ?? null,
      status: "pending",
      // Tag stays `live`; the brand must manually approve before this expiry
      // (now + 24h), after which the claim lapses and the item is claimable again.
      expires_at: claimExpiresAt(),
    })
    .select("id")
    .single();

  if (claimError || !claimData) {
    return NextResponse.json({ error: "Failed to create claim" }, { status: 500 });
  }

  // Fetch product name (via tags.product_id FK) and company email for notification
  const [{ data: tagProductData }, { data: companyData }] = await Promise.all([
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (admin as any).from("tags").select("products(name)").eq("id", tag_id).single(),
    admin.from("companies").select("email, name").eq("id", tag.company_id).single(),
  ]);

  const rawProd = (tagProductData as { products: unknown } | null)?.products;
  const product = (Array.isArray(rawProd) ? rawProd[0] : rawProd) as { name: string } | null;
  const company = companyData as { email: string; name: string } | null;

  if (product && company) {
    const claim = claimData as { id: string };
    const claimUrl = `${APP_URL}/dashboard/ownership/${claim.id}`;
    await sendClaimNotificationEmail(company.email, {
      companyName: company.name,
      productName: product.name,
      claimantName: claimant_name,
      claimantEmail: claimant_email,
      claimUrl,
    }).catch((err) => log.error("claim", "Notification email failed", err));
  }

  return NextResponse.json({ success: true });
}
