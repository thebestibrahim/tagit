"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Check, Images, Loader2, RotateCcw } from "lucide-react";
import { sideState, sidesFor, type PhoneState, type Side, type SideState, type Target } from "@/lib/handoff/shared";
import { mayBePhoto, PHOTO_ACCEPT, preparePhoto } from "@/lib/photo";
import s from "./snap.module.css";

/** Smaller than the upload limit, to go through quickly on mobile data. */
const SEND = { maxEdge: 2600, maxBytes: 2.5 * 1024 * 1024 };

/** A photo picked on this phone. `id` arrives once the server has it. */
type Shot = { key: number; target: Target; preview: string; file: File; id?: string; error?: string };

const STATE_TEXT: Record<SideState, string> = {
  empty: "",
  sending: "Sending",
  done: "On your laptop",
  failed: "Take it again",
};

/** The phone's half of a photo handoff: one big button that always asks for the next photo. */
export default function SnapPage({ token, initial }: { token: string; initial: PhoneState | null }) {
  const [state, setState] = useState(initial);
  const [over, setOver] = useState(!initial);
  const [offline, setOffline] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const camera = useRef<HTMLInputElement>(null);
  const library = useRef<HTMLInputElement>(null);
  const target = useRef<Target>("gallery");
  const nextKey = useRef(0);
  const address = `/api/snap/${token}`;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(address, { cache: "no-store" });
      if (res.status === 410) setOver(true);
      else if (res.ok) setState(await res.json());
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [address]);

  useEffect(() => {
    if (over) return;
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const tick = async () => {
      if (document.visibilityState === "visible") await refresh();
      if (!stopped) timer = setTimeout(tick, 2000);
    };
    timer = setTimeout(tick, 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [over, refresh]);

  async function send(shot: Shot) {
    const change = (next: Partial<Shot>) => setShots((prev) => prev.map((x) => (x.key === shot.key ? { ...x, ...next } : x)));
    change({ error: undefined });
    try {
      const file = await preparePhoto(shot.file, SEND);
      // Not every phone can show the HEIC it was given, but all can show this.
      if (file !== shot.file) change({ file, preview: URL.createObjectURL(file) });
      const form = new FormData();
      form.append("file", file);
      form.append("target", shot.target);
      const res = await fetch(address, { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (res.status === 410) return setOver(true);
      if (!res.ok) return change({ error: json.error ?? "The photo didn't go through." });
      await refresh();
      change({ id: json.id });
    } catch {
      change({ error: navigator.onLine ? "The photo didn't go through." : "You're offline." });
    }
  }

  async function picked(input: HTMLInputElement) {
    const to = target.current;
    const files = Array.from(input.files ?? []).filter(mayBePhoto).slice(0, to === "gallery" ? room : 1);
    input.value = "";
    if (files.length === 0) return;
    const added = files.map((file) => ({ key: nextKey.current++, target: to, file, preview: URL.createObjectURL(file) }));
    setShots((prev) => [...prev, ...added]);
    // One at a time, to spare the phone's memory and connection.
    for (const shot of added) await send(shot);
  }

  function ask(to: Target, from: "camera" | "library" = "camera") {
    target.current = to;
    (from === "camera" ? camera : library).current?.click();
  }

  if (over || !state) {
    return (
      <main className={s.page}>
        <div className={s.closed}>
          <h1 className={s.title}>{initial ? "All done" : "This code has expired"}</h1>
          <p className={s.lede}>
            {initial ? "The form on your laptop was saved or closed. You can close this page." : "On your laptop, choose Use your phone again and scan the new code."}
          </p>
        </div>
      </main>
    );
  }

  const { wanted, items } = state;
  const unsent = shots.filter((x) => !x.id);
  const sending = unsent.filter((x) => !x.error).map((x) => x.target);
  const sides = sidesFor(wanted.view).map((side) => {
    const last = shots.findLast((x) => x.target === side.target);
    const status = last?.error ? "failed" : sideState(side.target, wanted, items, sending);
    return { ...side, status, last };
  });
  const gallery = shots.filter((x) => x.target === "gallery");
  const inFlight = gallery.filter((x) => !x.error && items.find((i) => i.id === x.id)?.status !== "placed" && items.find((i) => i.id === x.id)?.status !== "failed").length;
  const room = Math.max(0, wanted.room - inFlight);
  const next = sides.find((x) => x.status === "failed") ?? sides.find((x) => x.status === "empty" && !x.optional) ?? sides.find((x) => x.status === "empty");
  const busy = sending.length > 0 || items.some((i) => i.status === "sent");

  const tile = (side: Side & { status: SideState; last?: Shot }) => (
    <li key={side.target}>
      <button type="button" className={s.tile} data-status={side.status} onClick={() => ask(side.target)} aria-label={`${side.status === "empty" ? "Take" : "Retake"} ${side.label.toLowerCase()}. ${STATE_TEXT[side.status]}`}>
        {side.last && side.status !== "empty" ? (
          // eslint-disable-next-line @next/next/no-img-element -- a photo on this phone
          <img src={side.last.preview} alt="" />
        ) : (
          <Camera size={22} aria-hidden />
        )}
        <Badge status={side.status} />
      </button>
      <p className={s.tileName}>{side.label}</p>
      <p className={s.tileNote} data-status={side.status}>{STATE_TEXT[side.status] || (side.optional ? "Optional" : side.hint)}</p>
    </li>
  );

  return (
    <main className={s.page}>
      <header>
        {state.brand && <p className={s.brand}>{state.brand}</p>}
        <h1 className={s.title}>{wanted.name || "Your product photos"}</h1>
        <p className={s.lede} role="status">
          {offline
            ? "You're offline. We'll carry on when you're back."
            : state.laptopAway
              ? "Your laptop is asleep. Photos will arrive when it wakes."
              : "Each photo appears on your laptop as you take it."}
        </p>
      </header>

      {sides.length > 0 && (
        <section>
          <h2 className={s.heading}>3D view</h2>
          <ul className={s.grid}>{sides.map(tile)}</ul>
          {next?.status === "failed" && (
            <p className={s.problem} role="alert">
              {next.last?.error ??
                (wanted.view?.kind === "solid"
                  ? `Your laptop couldn't pick out the piece in the ${next.label.toLowerCase()} photo. Try a plain background that contrasts with it.`
                  : `Your laptop couldn't use the ${next.label.toLowerCase()} photo. Take it again.`)}
            </p>
          )}
        </section>
      )}

      <section>
        <h2 className={s.heading}>Product photos</h2>
        <ul className={s.grid}>
          {gallery.map((shot) => {
            const item = items.find((i) => i.id === shot.id);
            const status: SideState = shot.error || item?.status === "failed" ? "failed" : item?.status === "placed" ? "done" : "sending";
            return (
              <li key={shot.key}>
                <button type="button" className={s.tile} data-status={status} disabled={!shot.error} onClick={() => send(shot)} aria-label={shot.error ? "Send this photo again" : STATE_TEXT[status]}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- a photo on this phone */}
                  <img src={shot.preview} alt="" />
                  <Badge status={status} />
                </button>
                <p className={s.tileNote} data-status={status}>{shot.error ? "Tap to send again" : status === "failed" ? "Couldn't be used" : STATE_TEXT[status]}</p>
              </li>
            );
          })}
        </ul>
        {room > 0 ? (
          <div className={s.row}>
            <button type="button" className={s.quiet} onClick={() => ask("gallery")}><Camera size={17} aria-hidden /> Take one</button>
            <button type="button" className={s.quiet} onClick={() => ask("gallery", "library")}><Images size={17} aria-hidden /> Choose photos</button>
          </div>
        ) : (
          <p className={s.tileNote}>The form has all the product photos it can take.</p>
        )}
      </section>

      <div className={s.bar}>
        {next ? (
          <>
            <button type="button" className={s.primary} onClick={() => ask(next.target)}>
              <Camera size={20} aria-hidden />
              {next.status === "failed" ? "Retake" : "Take"} the {next.label.toLowerCase()}
              {next.optional && next.status === "empty" ? " (optional)" : ""}
            </button>
            <p className={s.hint}>
              {next.hint && <span>{next.hint}. </span>}
              <button type="button" className={s.link} onClick={() => ask(next.target, "library")}>Choose from your phone</button>
            </p>
          </>
        ) : room > 0 && gallery.length === 0 && sides.length === 0 ? (
          <button type="button" className={s.primary} onClick={() => ask("gallery")}><Camera size={20} aria-hidden /> Take a photo</button>
        ) : (
          <p className={s.finished}>{busy ? <><Loader2 size={18} className="animate-spin" aria-hidden /> Sending to your laptop</> : <><Check size={18} aria-hidden /> All sent. Carry on at your laptop.</>}</p>
        )}
      </div>

      <input ref={camera} type="file" accept="image/*" capture="environment" hidden aria-label="Take a photo" onChange={(e) => picked(e.currentTarget)} />
      <input ref={library} type="file" accept={PHOTO_ACCEPT} multiple hidden aria-label="Choose photos" onChange={(e) => picked(e.currentTarget)} />
    </main>
  );
}

function Badge({ status }: { status: SideState }) {
  if (status === "empty") return null;
  return (
    <span className={s.badge} data-status={status}>
      {status === "sending" ? <Loader2 size={14} className="animate-spin" aria-hidden /> : status === "done" ? <Check size={14} aria-hidden /> : <RotateCcw size={13} aria-hidden />}
    </span>
  );
}
