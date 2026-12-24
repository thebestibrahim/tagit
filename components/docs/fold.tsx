"use client";

import { useBlockNoteEditor, useComponentsContext, useSelectedBlocks } from "@blocknote/react";
import { ListCollapse } from "lucide-react";
import { toast } from "sonner";
import { collapseAll, collapseAt, expandAll, isCollapsible, openUp, type Block } from "@/lib/docs/collapse";
import type { DocsBlock, DocsEditor } from "./pdf-block";

/** The editor remembers open toggles under this key. New sections start open, so nothing seems to vanish. */
function keepOpen(blocks: Block[]) {
  for (const b of blocks) {
    if (b.id && isCollapsible(b))
      try {
        localStorage.setItem(`toggle-${b.id}`, "true");
      } catch {}
    keepOpen(b.children ?? []);
  }
}

function swap(editor: DocsEditor, before: Block[], after: Block[]) {
  keepOpen(after);
  editor.replaceBlocks(before.map((b) => b.id!), after as DocsBlock[]);
}

export function foldAll(editor: DocsEditor, on: boolean) {
  const before = editor.document as unknown as Block[];
  const after = on ? collapseAll(before) : expandAll(before);
  if (JSON.stringify(after) === JSON.stringify(before))
    return void toast.info(on ? "There are no headings with text under them to collapse." : "There are no collapsible sections here.");
  swap(editor, before, after);
}

/** On a heading: folds everything under it, or turns it back into a plain heading. */
export function FoldButton() {
  const Components = useComponentsContext()!;
  const editor = useBlockNoteEditor() as unknown as DocsEditor;
  const picked = useSelectedBlocks()[0] as unknown as Block | undefined;
  if (picked?.type !== "heading" || !editor.isEditable) return null;
  const on = isCollapsible(picked);
  const label = on ? "Make plain heading" : "Make collapsible";
  return (
    <Components.FormattingToolbar.Button
      label={label}
      mainTooltip={label}
      isSelected={on}
      icon={<ListCollapse size={16} />}
      onClick={() => {
        const siblings = (editor.getParentBlock(picked.id!)?.children ?? editor.document) as unknown as Block[];
        const at = siblings.findIndex((b) => b.id === picked.id);
        if (at < 0) return;
        if (on) return swap(editor, [siblings[at]], openUp(siblings[at]));
        const folded = collapseAt(siblings, at);
        swap(editor, siblings.slice(at, at + 1 + folded.children!.length - (siblings[at].children?.length ?? 0)), [folded]);
      }}
    />
  );
}
