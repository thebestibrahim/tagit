"use client";

import "@blocknote/mantine/style.css";
import { BlockNoteView } from "@blocknote/mantine";
import { useCreateBlockNote } from "@blocknote/react";
import { prepare, schema } from "./pdf-block";
import { useDocsTheme } from "./theme";

export function Reader({ content }: { content: unknown[] }) {
  const editor = useCreateBlockNote({
    schema,
    initialContent: prepare(content),
    tables: TABLES,
  });
  return <BlockNoteView editor={editor} editable={false} theme={useDocsTheme()} />;
}

export const TABLES = { splitCells: true, cellBackgroundColor: true, cellTextColor: true, headers: true };
