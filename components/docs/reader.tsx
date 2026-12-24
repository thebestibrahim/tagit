"use client";

import "@blocknote/mantine/style.css";
import type { PartialBlock } from "@blocknote/core";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";

export function Reader({ content }: { content: unknown[] }) {
  const editor = useCreateBlockNote({
    initialContent: content.length ? (content as PartialBlock[]) : undefined,
    tables: TABLES,
  });
  return <BlockNoteView editor={editor} editable={false} theme="light" />;
}

export const TABLES = { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true };
