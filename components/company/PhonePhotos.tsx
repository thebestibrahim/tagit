"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { LaptopItem, TargetGroup, Wanted } from "@/lib/handoff/shared";

/** Puts a photo from the phone where it belongs. False when it couldn't be used. */
export type PhotoHandler = (side: string, file: File) => Promise<boolean> | boolean;
type Session = { id: string; link: string; qr: string };

const CHECK_MS = 1500;

/**
 * Lets a phone send photos to this form. Whoever can place a photo registers for
 * its group; the photo then goes through exactly what a picked file would.
 */
export function usePhonePhotos(wanted: Wanted) {
  const [session, setSession] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [connected, setConnected] = useState(false);
  const [arriving, setArriving] = useState(false);
  const handlers = useRef<Partial<Record<TargetGroup, PhotoHandler>>>({});

  const latest = useRef(wanted);
  useEffect(() => {
    latest.current = wanted;
  });

  const register = useCallback((group: TargetGroup, handler: PhotoHandler) => {
    handlers.current[group] = handler;
    return () => {
      if (handlers.current[group] === handler) delete handlers.current[group];
    };
  }, []);

  const sessionId = session?.id;
  useEffect(() => {
    if (!sessionId) return;
    const address = `/api/company/handoff/${sessionId}`;
    let over = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let checking = false;
    let placing = false;
    let known = false;
    const queue: LaptopItem[] = [];
    const seen = new Set<string>();
    let done: { id: string; ok: boolean }[] = [];

    // One at a time: finding an item in a photo is heavy work.
    const place = async () => {
      if (placing) return;
      placing = true;
      for (;;) {
        // A side of the 3D view waits here while the view is switched off.
        const at = queue.findIndex((i) => handlers.current[i.target.split(":")[0] as TargetGroup]);
        if (at < 0 || over) break;
        setArriving(true);
        const [item] = queue.splice(at, 1);
        const [group, side = ""] = item.target.split(":");
        try {
          const res = await fetch(item.url);
          if (!res.ok) throw new Error("not ready");
          const blob = await res.blob();
          const file = new File([blob], `phone.${blob.type.split("/")[1] ?? "jpg"}`, { type: blob.type });
          const ok = await handlers.current[group as TargetGroup]?.(side, file);
          // Let the form settle, so the next check-in counts this photo.
          await new Promise((resolve) => setTimeout(resolve, 50));
          done.push({ id: item.id, ok: ok !== false });
        } catch {
          // The download failed. Its link comes again with the next check-in.
          seen.delete(item.id);
          break;
        }
      }
      placing = false;
      setArriving(false);
    };

    const check = async () => {
      if (checking || over) return;
      checking = true;
      clearTimeout(timer);
      const report = done;
      done = [];
      try {
        const res = await fetch(address, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ wanted: latest.current, done: report }),
        });
        if (res.status === 410) {
          over = true;
          setSession(null);
          setConnected(false);
          setOpen(false);
          return;
        }
        if (!res.ok) throw new Error("check-in failed");
        const state = (await res.json()) as { connected: boolean; items: LaptopItem[] };
        if (over) return;
        if (state.connected && !known) {
          known = true;
          setConnected(true);
          setOpen(false);
          toast.success("Phone connected. Your photos will appear here.");
        }
        for (const item of state.items) {
          const waiting = queue.find((q) => q.id === item.id);
          if (waiting) waiting.url = item.url; // links go stale, so keep the newest
          else if (!seen.has(item.id)) {
            seen.add(item.id);
            queue.push(item);
          }
        }
        void place();
      } catch {
        // Offline or a hiccup: say it again next time.
        done = [...report, ...done];
      } finally {
        checking = false;
        if (!over) timer = setTimeout(check, CHECK_MS);
      }
    };
    // Browsers slow timers in hidden tabs, so catch up the moment it's visible.
    const wake = () => {
      if (document.visibilityState === "visible") void check();
    };
    void check();
    document.addEventListener("visibilitychange", wake);
    const leave = () => void fetch(address, { method: "DELETE", keepalive: true }).catch(() => {});
    window.addEventListener("pagehide", leave);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [sessionId]);

  async function start() {
    if (session) return setOpen(true);
    setStarting(true);
    try {
      const res = await fetch("/api/company/handoff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(wanted),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "We couldn't make a code. Try again.");
      const link = `${window.location.origin}/snap/${json.token}`;
      const { toDataURL } = await import("qrcode");
      const qr = await toDataURL(link, { width: 640, margin: 0, errorCorrectionLevel: "M" });
      setSession({ id: json.id, link, qr });
      setOpen(true);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "We couldn't make a code. Try again.");
    }
    setStarting(false);
  }

  function disconnect() {
    setSession(null);
    setConnected(false);
    setOpen(false);
  }

  return { session, open, setOpen, starting, connected, arriving, start, disconnect, register };
}

export type PhonePhotos = ReturnType<typeof usePhonePhotos>;

/** Hidden on a phone, where the camera is already in reach. */
export function PhoneButton({ phone, disabled }: { phone: PhonePhotos; disabled?: boolean }) {
  return (
    <button type="button" onClick={phone.start} disabled={disabled || phone.starting} className="ov-btn ov-btn-quiet shrink-0 max-sm:hidden!">
      {phone.starting || phone.arriving ? (
        <Loader2 size={15} className="animate-spin" aria-hidden />
      ) : phone.connected ? (
        <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", backgroundColor: "#2F7D4F" }} />
      ) : (
        <Smartphone size={15} aria-hidden />
      )}
      {phone.arriving ? "Adding your photo" : phone.connected ? "Phone connected" : "Use your phone"}
    </button>
  );
}

export function PhoneDialog({ phone }: { phone: PhonePhotos }) {
  const { session, connected } = phone;
  return (
    <Dialog open={phone.open && !!session} onOpenChange={phone.setOpen}>
      <DialogContent className="p-7 text-center sm:max-w-[380px]">
        <DialogHeader className="items-center">
          <DialogTitle className="font-display text-[26px] font-normal">Take photos with your phone</DialogTitle>
          <DialogDescription>Point your phone&apos;s camera at this code and tap the link. You don&apos;t need to sign in.</DialogDescription>
        </DialogHeader>
        {session && (
          // eslint-disable-next-line @next/next/no-img-element -- generated on this page
          <img src={session.qr} alt="QR code that opens the camera page on your phone" className="mx-auto my-2" style={{ width: 232, height: 232, imageRendering: "pixelated" }} />
        )}
        <p role="status" className="flex items-center justify-center gap-2 text-body-sm" style={{ color: "var(--color-graphite)" }}>
          {connected ? "Phone connected." : <><Loader2 size={14} className="animate-spin" aria-hidden /> Waiting for your phone</>}
        </p>
        <div className="flex justify-center gap-3">
          <button
            type="button"
            className="ov-btn ov-btn-quiet"
            onClick={async () => {
              await navigator.clipboard.writeText(session?.link ?? "").then(
                () => toast.success("Link copied. Send it to your phone."),
                () => toast.error("The link couldn't be copied.")
              );
            }}
          >
            Copy link instead
          </button>
          {connected && <button type="button" className="ov-btn ov-btn-quiet" onClick={phone.disconnect}>Disconnect</button>}
        </div>
        <p className="text-caption" style={{ color: "var(--color-slate)" }}>The code works while this form is open.</p>
      </DialogContent>
    </Dialog>
  );
}
