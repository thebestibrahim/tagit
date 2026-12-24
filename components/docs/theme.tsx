"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { useServerInsertedHTML } from "next/navigation";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

// The website keeps its own theme in data-theme. Docs has a separate one, so
// choosing dark here never changes tagitlux.com, or the other way round.
const KEY = "tagit-docs-theme";
const CHANGED = "tagit-docs-theme";
const PREFERS_DARK = "(prefers-color-scheme: dark)";
type Choice = "light" | "dark" | "system";

function stored(): Choice {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "light" || v === "dark") return v;
  } catch {}
  return "system";
}

const shown = () => (document.documentElement.dataset.docsTheme === "dark" ? "dark" : "light");

function apply(choice: Choice) {
  const dark = choice === "dark" || (choice === "system" && matchMedia(PREFERS_DARK).matches);
  document.documentElement.dataset.docsTheme = dark ? "dark" : "light";
  // The strip around the installed app and mobile browsers.
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => (m.content = dark ? "#131211" : "#f6f4ef"));
  window.dispatchEvent(new Event(CHANGED));
}

/** Runs while the page is still being read, so a dark page never flashes white. */
const EARLY = `(function(){var c;try{c=localStorage.getItem("${KEY}")}catch(e){}document.documentElement.dataset.docsTheme=c==="dark"||(c!=="light"&&matchMedia("${PREFERS_DARK}").matches)?"dark":"light"})()`;

/** Sets the theme on load and follows the device and other tabs. */
export function DocsTheme() {
  const sent = useRef(false);
  useServerInsertedHTML(() => {
    if (sent.current) return null;
    sent.current = true;
    return <script dangerouslySetInnerHTML={{ __html: EARLY }} />;
  });
  useEffect(() => {
    const sync = () => apply(stored());
    const device = matchMedia(PREFERS_DARK);
    sync();
    device.addEventListener("change", sync);
    window.addEventListener("storage", sync);
    return () => {
      device.removeEventListener("change", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  return null;
}

function subscribe(fn: () => void) {
  window.addEventListener(CHANGED, fn);
  return () => window.removeEventListener(CHANGED, fn);
}

/** The theme on screen, for the editor, which styles itself. */
export const useDocsTheme = () => useSyncExternalStore<"light" | "dark">(subscribe, shown, () => "light");

const CHOICES = [
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
  ["system", "Match device", Monitor],
] as const;

export function ThemeMenu() {
  const choice = useSyncExternalStore<Choice>(subscribe, stored, () => "system");
  const [, label, Icon] = CHOICES.find(([id]) => id === choice)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="td-side-item" aria-label={`Theme: ${label}`}>
        <Icon size={15} /> Theme <kbd>{label}</kbd>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" className="w-48">
        {CHOICES.map(([id, name, I]) => (
          <DropdownMenuItem
            key={id}
            onClick={() => {
              try {
                localStorage.setItem(KEY, id);
              } catch {}
              apply(id);
            }}
          >
            <I /> {name} {id === choice && <Check className="ml-auto" />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
