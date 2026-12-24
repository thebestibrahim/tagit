"use client";

import { useSyncExternalStore } from "react";
import { Check, Folder } from "lucide-react";
import { FOLDER_COLORS, type DocFolder } from "@/lib/docs/shared";

const ICONS = "💼 📈 📣 🤝 💡 🔎 🎯 🧭 🏷️ 💎 👜 ⌚ 👗 🧵 🔐 📦 🚚 💳 🎨 🌍 🗓️ ✅ ⭐ ❤️".split(" ");
export type Look = Pick<DocFolder, "icon" | "color">;

export function FolderIcon({ icon, color, size = 16 }: Partial<Look> & { size?: number }) {
  return (
    <span className="td-fi" data-color={color ?? undefined} data-emoji={icon ? "" : undefined} style={{ fontSize: size }}>
      {icon ?? <Folder size={size} fill="currentColor" fillOpacity={color ? 0.28 : 0} />}
    </span>
  );
}

export function LookPicker({ look, onChange }: { look: Look; onChange: (l: Look) => void }) {
  return (
    <>
      <fieldset className="td-swatches">
        <legend>Colour</legend>
        {[null, ...FOLDER_COLORS].map((c) => (
          <button key={c ?? "none"} type="button" data-color={c ?? undefined} aria-pressed={look.color === c} aria-label={c ?? "No colour"} title={c ?? "No colour"} onClick={() => onChange({ ...look, color: c })}>
            {look.color === c && <Check size={14} />}
          </button>
        ))}
      </fieldset>
      <fieldset className="td-emojis">
        <legend>Icon</legend>
        {[null, ...ICONS].map((i) => (
          <button key={i ?? "none"} type="button" aria-pressed={look.icon === i} aria-label={i ?? "Folder icon"} onClick={() => onChange({ ...look, icon: i })}>
            {i ?? <FolderIcon color={look.color} size={18} />}
          </button>
        ))}
      </fieldset>
    </>
  );
}

const FOLDED = "tagit-docs-fold";
const listen = (fn: () => void) => {
  window.addEventListener(FOLDED, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(FOLDED, fn);
    window.removeEventListener("storage", fn);
  };
};
const read = (key: string) => {
  try {
    return localStorage.getItem(`${FOLDED}:${key}`);
  } catch {
    return null;
  }
};

/** Open or closed, remembered in this browser once the person has chosen. */
export function useFold(key: string, start: boolean): [boolean, () => void] {
  const saved = useSyncExternalStore(listen, () => read(key), () => null);
  const open = saved === null ? start : saved === "open";
  return [
    open,
    () => {
      try {
        localStorage.setItem(`${FOLDED}:${key}`, open ? "closed" : "open");
      } catch {}
      window.dispatchEvent(new Event(FOLDED));
    },
  ];
}
