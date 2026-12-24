"use client";

import { useEffect, useState } from "react";
import { MonitorDown } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function steps(): string[] {
  const ua = navigator.userAgent;
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1))
    return ["Open this page in Safari.", "Tap the Share button.", "Choose Add to Home Screen, then Add."];
  if (/Android/.test(ua)) return ["Open the browser menu (three dots).", "Tap Install app or Add to Home screen."];
  if (/Safari/.test(ua) && !/Chrome|Chromium|Edg/.test(ua)) return ["In the menu bar, open File.", "Choose Add to Dock, then Add."];
  if (/Firefox/.test(ua)) return ["Firefox can’t install apps on every computer. Open this page in Chrome, Edge or Safari.", "Then choose Install app again."];
  return ["Look for the install icon at the right of the address bar.", "Or open the browser menu and choose Install Tagit Docs. In Chrome it is under Cast, save and share."];
}

/** Sidebar button that installs Docs, or explains how where browsers insist. */
export function InstallApp({ base }: { base: string }) {
  const [prompt, setPrompt] = useState<InstallEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [help, setHelp] = useState<string[] | null>(null);

  useEffect(() => {
    navigator.serviceWorker?.register("/docs-sw.js", { scope: base || "/" }).catch(() => {});
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as InstallEvent);
    };
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [base]);

  if (installed) return null;
  return (
    <>
      <button
        className="td-side-item td-install"
        onClick={async () => {
          if (!prompt) return setHelp(steps());
          await prompt.prompt();
          await prompt.userChoice;
          setPrompt(null); // each prompt works once
        }}
      >
        <MonitorDown size={15} /> Install app
      </button>
      {help && (
        <Dialog open onOpenChange={(o) => !o && setHelp(null)}>
          <DialogContent className="td-dialog">
            <DialogTitle>Install Tagit Docs</DialogTitle>
            <ol className="td-steps">
              {help.map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
