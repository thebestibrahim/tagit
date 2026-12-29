import { preparePhoto } from "@/lib/photo";
import { MAX_FILE_BYTES } from "@/lib/docs/shared";

export class ApiError extends Error {
  constructor(message: string, public status: number, public data: Record<string, unknown>) {
    super(message);
  }
}

/** JSON call to /api/docs. Throws ApiError with a message fit to show. */
export async function api<T = Record<string, unknown>>(path: string, method = "GET", body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/docs${path}`, {
      method,
      ...(body !== undefined && { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    });
  } catch {
    throw new ApiError("You appear to be offline.", 0, {});
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data.error as string) ?? "Something went wrong. Please try again.", res.status, data);
  return data as T;
}

export async function uploadFile(docId: string, picked: File): Promise<string> {
  // Most browsers can't show an iPhone HEIC photo, so it goes in as a JPG.
  const file = await preparePhoto(picked, { maxBytes: MAX_FILE_BYTES }).catch(() => picked);
  if (file.size > MAX_FILE_BYTES) throw new ApiError("Files can be up to 25 MB.", 413, {});
  const { url, uploadUrl } = await api<{ url: string; uploadUrl: string }>("/files", "POST", {
    docId,
    name: file.name,
    mime: file.type,
    size: file.size,
  });
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": file.type || "application/octet-stream" },
    body: file,
  });
  if (!res.ok) throw new ApiError("The upload failed. Please try again.", res.status, {});
  return url;
}

export function download(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
