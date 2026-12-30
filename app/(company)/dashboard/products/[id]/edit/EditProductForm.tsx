"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PhoneDialog, usePhonePhotos } from "@/components/company/PhonePhotos";
import ProductPhotos, { useProductPhotos } from "@/components/company/ProductPhotos";
import View3DEditor, { useView3D } from "@/components/company/View3DEditor";
import { INDUSTRY_FIELDS, groupFields } from "@/lib/industry-fields";
import type { FieldDef } from "@/lib/industry-fields";
import type { View3D } from "@/lib/item-view/sides";

const CURRENCIES = [
  "NGN", "USD", "EUR", "GBP", "AED", "CHF", "JPY", "CAD", "AUD", "CNY",
] as const;

export default function EditProductForm({
  product,
  industry,
}: {
  product: {
    id: string;
    name: string;
    retail_price: number | null;
    currency: string;
    industry_fields: Record<string, string>;
    photos: string[];
    view3d: View3D | null;
  };
  industry: string;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState(product.name);
  const [price, setPrice] = useState(product.retail_price?.toString() ?? "");
  const [currency, setCurrency] = useState<typeof CURRENCIES[number]>(
    (CURRENCIES as readonly string[]).includes(product.currency)
      ? (product.currency as typeof CURRENCIES[number])
      : "NGN"
  );
  const [fields, setFields] = useState<Record<string, string>>(product.industry_fields ?? {});
  const photos = useProductPhotos(product.photos ?? []);

  const view = useView3D(product.view3d, industry);

  const industryFields = INDUSTRY_FIELDS[industry] ?? [];
  const grouped = groupFields(industryFields);

  function setField(key: string, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  const phone = usePhonePhotos({ name, room: photos.room, view: view.forPhone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);

    let photoUrls: string[] = [];
    let view3d: View3D | undefined;
    try {
      view3d = await view.save();
      photoUrls = await photos.save();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed.");
      setLoading(false);
      return;
    }

    const res = await fetch(`/api/company/products/${product.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: name.trim(),
        retail_price: price ? parseFloat(price) : null,
        currency,
        industry_fields: fields,
        photos: photoUrls,
        ...(view3d ? { view_3d: view3d } : {}),
      }),
    });

    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to update product.");
      setLoading(false);
      return;
    }

    toast.success("Product updated.");
    router.push("/dashboard/products");
    router.refresh();
  }

  function renderField(field: FieldDef) {
    const value = fields[field.key] ?? "";
    const baseStyle = {
      width: "100%",
      border: "1px solid var(--color-stone)",
      borderRadius: "var(--radius-sm)",
      padding: "8px 12px",
      fontSize: "var(--text-body-sm)",
      color: "var(--color-onyx)",
      backgroundColor: "var(--color-pearl)",
      outline: "none",
    };
    if (field.type === "textarea") {
      return <textarea value={value} onChange={(e) => setField(field.key, e.target.value)} placeholder={field.placeholder} required={field.required} rows={3} style={{ ...baseStyle, resize: "vertical" }} />;
    }
    if (field.type === "select" && field.options) {
      return (
        <select value={value} onChange={(e) => setField(field.key, e.target.value)} required={field.required} style={{ ...baseStyle, color: value ? "var(--color-onyx)" : "var(--color-mist)" }}>
          <option value="" disabled>Select…</option>
          {field.options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
        </select>
      );
    }
    return <Input type={field.type === "number" || field.type === "year" ? "number" : "text"} value={value} onChange={(e) => setField(field.key, e.target.value)} placeholder={field.placeholder} required={field.required} style={{ backgroundColor: "var(--color-pearl)", borderColor: "var(--color-stone)", color: "var(--color-onyx)", fontSize: "var(--text-body-sm)" }} />;
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      <PhoneDialog phone={phone} />
      {/* Basics */}
      <div className="card-raised rounded-xl p-6">
        <h2 className="text-body font-semibold mb-4" style={{ color: "var(--color-charcoal)" }}>Product basics</h2>
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label style={{ color: "var(--color-graphite)", fontSize: "var(--text-body-sm)" }}>Display name <span style={{ color: "var(--color-alert)" }}>*</span></Label>
            <Input type="text" value={name} onChange={(e) => setName(e.target.value)} required style={{ backgroundColor: "var(--color-pearl)", borderColor: "var(--color-stone)", color: "var(--color-onyx)", fontSize: "var(--text-body-sm)" }} />
          </div>
          <div className="space-y-1.5">
            <Label style={{ color: "var(--color-graphite)", fontSize: "var(--text-body-sm)" }}>Retail price</Label>
            <div className="flex gap-2">
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as typeof CURRENCIES[number])}
                style={{
                  border: "1px solid var(--color-stone)",
                  borderRadius: "var(--radius-sm)",
                  padding: "8px 10px",
                  fontSize: "var(--text-body-sm)",
                  color: "var(--color-onyx)",
                  backgroundColor: "var(--color-pearl)",
                  fontFamily: "var(--font-jetbrains-mono)",
                  outline: "none",
                  width: "90px",
                  flexShrink: 0,
                }}
              >
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <Input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="e.g. 450000"
                min="0"
                step="0.01"
                style={{ backgroundColor: "var(--color-pearl)", borderColor: "var(--color-stone)", color: "var(--color-onyx)", fontSize: "var(--text-body-sm)", flex: 1 }}
              />
            </div>
          </div>
        </div>
      </div>

      <ProductPhotos state={photos} phone={phone} disabled={loading} />

      {/* 3D view */}
      <View3DEditor view={view} name={name} phone={phone} disabled={loading} />

      {/* Industry fields */}
      {Object.entries(grouped).map(([groupName, groupFields]) => (
        <div key={groupName} className="card-raised rounded-xl p-6">
          <h2 className="text-body font-semibold mb-4" style={{ color: "var(--color-charcoal)" }}>{groupName}</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {groupFields.map((field) => (
              <div key={field.key} style={{ gridColumn: field.type === "textarea" ? "1 / -1" : undefined }}>
                <div className="space-y-1.5">
                  <Label style={{ color: "var(--color-graphite)", fontSize: "var(--text-body-sm)" }}>
                    {field.label}{field.required && <span style={{ color: "var(--color-alert)" }}> *</span>}
                  </Label>
                  {renderField(field)}
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="flex items-center gap-3">
        <button type="submit" disabled={loading || photos.busy || phone.arriving} className="flex items-center gap-2 px-6 py-3 rounded-lg font-medium text-body-sm" style={{ backgroundColor: loading ? "var(--color-stone)" : "var(--color-onyx)", color: "var(--color-pearl)", border: "none", cursor: loading ? "not-allowed" : "pointer" }}>
          {loading && <Loader2 size={14} className="animate-spin" />}
          {loading ? "Saving…" : "Save changes"}
        </button>
        {!loading && (
          <button
            type="button"
            onClick={() => router.back()}
            className="px-6 py-3 rounded-lg font-medium text-body-sm"
            style={{ backgroundColor: "transparent", color: "var(--color-slate)", border: "1px solid var(--color-stone)", cursor: "pointer" }}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
