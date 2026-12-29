import { createAdminClient } from "@/lib/supabase/admin";
import { log } from "@/lib/logger";
import { NextResponse } from "next/server";
import { sendTransferCompleteEmail, sendCertificateEmail, APP_URL } from "@/lib/email";
import {
  generateCertNumber,
  generateCertificatePdf,
  fetchLogoDataUrl,
  certificateUrl,
} from "@/lib/certificate";
import { cleanName, isNamePublic, parseDisplayName } from "@/lib/owner-visibility";

const admin = createAdminClient();

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { acceptance_token, legal_name, name_public, display_name } = body as {
    acceptance_token?: string;
    legal_name?: string;
    name_public?: boolean;
    display_name?: string;
  };

  if (!acceptance_token) {
    return NextResponse.json({ error: "acceptance_token required" }, { status: 400 });
  }

  // The seller typed the recipient's name. The recipient confirms or corrects
  // it here, because it goes on their certificate.
  const confirmedName = cleanName(legal_name);
  if (legal_name !== undefined && !confirmedName) {
    return NextResponse.json({ error: "Enter your full legal name for the certificate." }, { status: 400 });
  }

  const displayName = isNamePublic(name_public) ? parseDisplayName(display_name, confirmedName ?? "") : null;
  if (displayName === undefined) {
    return NextResponse.json({ error: "Enter the name you want to show." }, { status: 400 });
  }

  const now = new Date().toISOString();

  const { data: transferData } = await admin
    .from("transfer_requests")
    .select("id, tag_id, from_owner_id, to_name, to_email, sale_price, currency, status, expires_at")
    .eq("acceptance_token", acceptance_token)
    .single();

  const transfer = transferData as {
    id: string;
    tag_id: string;
    from_owner_id: string;
    to_name: string;
    to_email: string;
    sale_price: number | null;
    currency: string;
    status: string;
    expires_at: string;
  } | null;

  if (!transfer) {
    return NextResponse.json({ error: "Transfer not found" }, { status: 404 });
  }

  if (transfer.status !== "awaiting_acceptance") {
    return NextResponse.json(
      { error: transfer.status === "completed" ? "Transfer already completed" : "Transfer is not ready for acceptance" },
      { status: 409 }
    );
  }

  if (transfer.expires_at != null && new Date(transfer.expires_at) < new Date(now)) {
    await admin
      .from("transfer_requests")
      .update({ status: "expired" })
      .eq("id", transfer.id);
    return NextResponse.json({ error: "Transfer has expired" }, { status: 410 });
  }

  const { data: currentOwnerData, error: ownerError } = await admin
    .from("ownership_records")
    .select("id, owner_name, owner_email, acquired_at")
    .eq("id", transfer.from_owner_id)
    .single();

  if (ownerError || !currentOwnerData) {
    log.error("transfer/accept", "Owner record lookup failed", {
      from_owner_id: transfer.from_owner_id,
      supabase_error: ownerError,
    });
    return NextResponse.json({ error: "Owner record not found", detail: ownerError?.message }, { status: 404 });
  }

  const currentOwner = currentOwnerData as {
    id: string;
    owner_name: string;
    owner_email: string;
    acquired_at: string;
  };

  const completedAt = new Date().toISOString();

  // Atomic completion: end the old owner record, create the new owner record,
  // flip the tag → `transferred`, and mark the transfer completed — all in one
  // database transaction. Idempotent: returns no row if it was already resolved.
  const { data: rpcRows, error: rpcError } = await admin.rpc("complete_transfer", {
    p_transfer_id: transfer.id,
    p_to_name: confirmedName,
    p_name_public: isNamePublic(name_public),
    p_display_name: displayName,
  });

  if (rpcError) {
    log.error("transfer/accept", "complete_transfer RPC failed", rpcError);
    return NextResponse.json({ error: "Failed to complete transfer" }, { status: 500 });
  }

  const rpcResult = (rpcRows ?? [])[0] as { new_owner_id: string; old_owner_id: string } | undefined;
  if (!rpcResult) {
    // Lost a race — the transfer was no longer awaiting acceptance.
    return NextResponse.json({ error: "Transfer already completed" }, { status: 409 });
  }

  const newOwner = { id: rpcResult.new_owner_id };
  if (confirmedName) transfer.to_name = confirmedName;

  // Record the new owner's country (Vercel edge geo, country level) for Resale
  // Analytics. Best-effort — never blocks transfer completion.
  const toCountry = request.headers.get("x-vercel-ip-country");
  if (toCountry) {
    await admin
      .from("transfer_requests")
      .update({ to_country: toCountry })
      .eq("id", transfer.id)
      .then(() => {}, () => {});
  }

  // Fetch tag (with joined product name) and company branding in parallel
  const { data: tagData } = await admin
    .from("tags")
    .select("token, short_id, company_id, product_id, products(name)")
    .eq("id", transfer.tag_id)
    .single();

  const tag = tagData as { token: string; short_id: string; company_id: string; product_id: string | null; products: { name: string } | null } | null;
  const product = tag?.products ?? null;
  const tagUrl = `${APP_URL}/v/${tag?.token ?? transfer.tag_id}`;

  // Fetch company branding
  const { data: companyData } = tag
    ? await admin
        .from("companies")
        .select("name, logo_url, signature_url, brand_primary_color, brand_accent_color, cert_template")
        .eq("id", tag.company_id)
        .single()
    : { data: null };

  const company = companyData as {
    name: string;
    logo_url: string | null;
    signature_url: string | null;
    brand_primary_color: string;
    brand_accent_color: string;
    cert_template: string | null;
  } | null;

  if (product && company && tag) {
    const certNumber = generateCertNumber();
    const template = (company.cert_template ?? "classic") as "classic" | "minimal" | "heritage";

    const { data: certRecord } = await admin
      .from("certificates")
      .insert({
        cert_number: certNumber,
        ownership_record_id: newOwner.id,
        tag_id: transfer.tag_id,
        cert_type: "transfer",
        template,
        issued_to_name: transfer.to_name,
        issued_to_email: transfer.to_email,
      })
      .select("id")
      .single();

    const certId = (certRecord as { id: string } | null)?.id ?? "";
    const verifyUrl = certificateUrl(certId);
    const [logoDataUrl, signatureDataUrl] = await Promise.all([
      fetchLogoDataUrl(company.logo_url),
      fetchLogoDataUrl(company.signature_url),
    ]);

    const pdfBuffer = await generateCertificatePdf({
      certNumber,
      certId,
      certType: "transfer",
      ownerName: transfer.to_name,
      ownerEmail: transfer.to_email,
      productName: product.name,
      companyName: company.name,
      companyLogoDataUrl: logoDataUrl,
      companySignatureDataUrl: signatureDataUrl,
      brandPrimaryColor: company.brand_primary_color,
      brandAccentColor: company.brand_accent_color,
      issuedAt: new Date(),
      tagShortId: tag.short_id,
      verifyUrl,
      fromOwnerName: currentOwner.owner_name,
      template,
    }).catch(() => null);

    // Generate provenance cert for previous owner
    const provCertNumber = generateCertNumber();
    const { data: provCertRecord } = await admin
      .from("certificates")
      .insert({
        cert_number: provCertNumber,
        ownership_record_id: currentOwner.id,
        tag_id: transfer.tag_id,
        cert_type: "provenance",
        template,
        issued_to_name: currentOwner.owner_name,
        issued_to_email: currentOwner.owner_email,
      })
      .select("id")
      .single();

    const provCertId = (provCertRecord as { id: string } | null)?.id ?? "";
    const provVerifyUrl = certificateUrl(provCertId);

    const provPdfBuffer = await generateCertificatePdf({
      certNumber: provCertNumber,
      certId: provCertId,
      certType: "provenance",
      ownerName: currentOwner.owner_name,
      ownerEmail: currentOwner.owner_email,
      productName: product.name,
      companyName: company.name,
      companyLogoDataUrl: logoDataUrl,
      companySignatureDataUrl: signatureDataUrl,
      brandPrimaryColor: company.brand_primary_color,
      brandAccentColor: company.brand_accent_color,
      issuedAt: new Date(),
      tagShortId: tag.short_id,
      verifyUrl: provVerifyUrl,
      transferredToName: transfer.to_name,
      ownedFrom: new Date(currentOwner.acquired_at),
      ownedUntil: new Date(completedAt),
      template,
    }).catch(() => null);

    await Promise.all([
      // Transfer complete emails (sender + recipient)
      sendTransferCompleteEmail(transfer.to_email, {
        name: transfer.to_name,
        productName: product.name,
        tagUrl,
        role: "recipient",
      }).catch((err) => log.error("transfer/accept", "Recipient email failed", err)),
      sendTransferCompleteEmail(currentOwner.owner_email, {
        name: currentOwner.owner_name,
        productName: product.name,
        tagUrl,
        role: "sender",
      }).catch((err) => log.error("transfer/accept", "Sender email failed", err)),
      // Transfer cert to new owner
      pdfBuffer
        ? sendCertificateEmail(transfer.to_email, {
            ownerName: transfer.to_name,
            productName: product.name,
            companyName: company.name,
            certNumber,
            certType: "transfer",
            tagUrl,
            pdfBuffer,
          }).catch((err) => log.error("transfer/accept", "Certificate email failed", err))
        : Promise.resolve(),
      // Provenance cert to previous owner
      provPdfBuffer
        ? sendCertificateEmail(currentOwner.owner_email, {
            ownerName: currentOwner.owner_name,
            productName: product.name,
            companyName: company.name,
            certNumber: provCertNumber,
            certType: "provenance",
            tagUrl,
            pdfBuffer: provPdfBuffer,
          }).catch((err) => log.error("transfer/accept", "Provenance cert email failed", err))
        : Promise.resolve(),
    ]);
  } else if (product) {
    // Fallback: send transfer complete emails without certificate
    await Promise.all([
      sendTransferCompleteEmail(transfer.to_email, {
        name: transfer.to_name,
        productName: product.name,
        tagUrl,
        role: "recipient",
      }).catch((err) => log.error("transfer/accept", "Recipient email failed", err)),
      sendTransferCompleteEmail(currentOwner.owner_email, {
        name: currentOwner.owner_name,
        productName: product.name,
        tagUrl,
        role: "sender",
      }).catch((err) => log.error("transfer/accept", "Sender email failed", err)),
    ]);
  }

  return NextResponse.json({ success: true });
}
