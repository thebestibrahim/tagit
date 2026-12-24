"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { BlockNoteSchema, insertOrUpdateBlockForSlashMenu, type PartialBlock } from "@blocknote/core";
import { createReactBlockSpec, getDefaultReactSlashMenuItems, type DefaultReactSuggestionItem } from "@blocknote/react";
import { ChevronDown, Download, ExternalLink, FileText, FileUp, Loader2, PencilLine } from "lucide-react";
import { toast } from "sonner";

const load = () => import("./pdf");
const isPdfName = (v: unknown) => typeof v === "string" && /\.pdf$/i.test(v);

/** A PDF shown on the page, readable in place, with a way to make it editable. */
const pdfBlock = createReactBlockSpec(
  {
    type: "pdf",
    propSchema: { url: { default: "" }, name: { default: "" }, open: { default: true } },
    content: "none",
  },
  {
    meta: { fileBlockAccept: ["application/pdf", ".pdf"] },
    render: ({ block, editor }) => {
      const set = (props: Partial<typeof block.props>) => editor.updateBlock(block, { props });
      const { url, name, open } = block.props;
      if (!url) return editor.isEditable ? <Pick upload={editor.uploadFile} onDone={(u, n) => set({ url: u, name: n })} /> : <></>;
      return (
        <PdfView
          url={url}
          name={name || "Document.pdf"}
          open={open}
          onToggle={editor.isEditable ? () => set({ open: !open }) : undefined}
          onConvert={
            editor.isEditable && editor.uploadFile
              ? async (progress) => {
                  const res = await fetch(url);
                  if (!res.ok) throw new Error("The PDF could not be opened.");
                  const { convertPdf } = await load();
                  const blocks = await convertPdf(await res.arrayBuffer(), async (f) => String(await editor.uploadFile!(f)), progress);
                  editor.insertBlocks(blocks as never, block, "after");
                  set({ open: false });
                }
              : undefined
          }
        />
      );
    },
    toExternalHTML: ({ block }) => <a href={block.props.url}>{block.props.name || "PDF"}</a>,
  }
);

export const schema = BlockNoteSchema.create().extend({ blockSpecs: { pdf: pdfBlock() } });
export type DocsEditor = typeof schema.BlockNoteEditor;
export type DocsBlock = PartialBlock<typeof schema.blockSchema>;

/** Saved content, ready for the editor. PDFs attached before the viewer existed get it too. */
export function prepare(content: unknown[]): DocsBlock[] | undefined {
  if (!content.length) return undefined;
  const fix = (b: Record<string, unknown>): Record<string, unknown> => {
    const props = b.props as Record<string, unknown> | undefined;
    const children = Array.isArray(b.children) ? b.children.map(fix) : b.children;
    if (b.type === "file" && props?.url && isPdfName(props.name))
      return { id: b.id, type: "pdf", props: { url: props.url, name: props.name }, children };
    return children === undefined ? b : { ...b, children };
  };
  return (content as Record<string, unknown>[]).map(fix) as DocsBlock[];
}

export function slashItems(editor: DocsEditor): DefaultReactSuggestionItem[] {
  // "Toggle" is the editor's word; people also look for "collapsible".
  const items = getDefaultReactSlashMenuItems(editor).map((i) =>
    /toggle/i.test(i.title) ? { ...i, aliases: [...(i.aliases ?? []), "collapsible", "collapse", "section", "fold", "accordion"] } : i
  );
  const media = items.findLastIndex((i) => i.group === "Media");
  items.splice(media + 1, 0, {
    title: "PDF",
    subtext: "Show a PDF, or turn it into text",
    aliases: ["pdf", "document", "attachment"],
    group: "Media",
    icon: <FileText size={18} />,
    onItemClick: () => insertOrUpdateBlockForSlashMenu(editor, { type: "pdf" }),
  });
  return items;
}

function Pick({ upload, onDone }: { upload?: (f: File) => Promise<string | Record<string, unknown>>; onDone: (url: string, name: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="td-pdf-pick" contentEditable={false}>
      {busy ? <Loader2 size={18} className="animate-spin" /> : <FileUp size={18} />}
      {busy ? "Uploading…" : "Choose a PDF"}
      <input
        type="file"
        accept="application/pdf,.pdf"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file || !upload) return;
          setBusy(true);
          try {
            onDone(String(await upload(file)), file.name);
          } catch {
            setBusy(false); // the uploader has already said why
          }
        }}
      />
    </label>
  );
}

function PdfView({
  url,
  name,
  open,
  onToggle,
  onConvert,
}: {
  url: string;
  name: string;
  open: boolean;
  onToggle?: () => void;
  onConvert?: (progress: (n: number, total: number) => void) => Promise<void>;
}) {
  const [shown, setShown] = useState(open);
  const [was, setWas] = useState(open);
  if (was !== open) {
    setWas(open);
    setShown(open);
  }
  const [pdf, setPdf] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");
  const [working, setWorking] = useState("");
  const pages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!shown) return;
    let live = true;
    let doc: PDFDocumentProxy | null = null;
    (async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error("This PDF could not be opened.");
      const { openPdf } = await load();
      doc = await openPdf(await res.arrayBuffer());
      if (live) setPdf(doc);
      else void doc.loadingTask.destroy();
    })().catch((err) => live && setError((err as Error).message));
    return () => {
      live = false;
      setPdf(null);
      void doc?.loadingTask.destroy();
    };
  }, [url, shown]);

  return (
    <div className="td-pdf" contentEditable={false}>
      <div className="td-pdf-bar">
        <button
          className="td-pdf-name"
          aria-expanded={shown}
          onClick={() => (onToggle ? onToggle() : setShown(!shown))}
        >
          <ChevronDown size={15} className={shown ? "td-chev" : "td-chev td-chev-shut"} />
          <FileText size={16} />
          <span className="td-ellipsis">{name}</span>
          {pdf && <small>{pdf.numPages === 1 ? "1 page" : `${pdf.numPages} pages`}</small>}
        </button>
        {onConvert && (
          <button
            className="td-btn"
            disabled={!!working}
            onClick={async () => {
              setWorking("Reading…");
              try {
                await onConvert((n, total) => setWorking(`Page ${n} of ${total}`));
                toast.success("The text is on the page. The PDF is still here if you need it.");
              } catch (err) {
                toast.error((err as Error).message);
              }
              setWorking("");
            }}
          >
            {working ? <Loader2 size={14} className="animate-spin" /> : <PencilLine size={14} />} {working || "Make editable"}
          </button>
        )}
        <a className="td-icon-btn" href={url} target="_blank" rel="noreferrer" aria-label="Open in a new tab" title="Open in a new tab">
          <ExternalLink size={15} />
        </a>
        <a className="td-icon-btn" href={`${url}${url.includes("?") ? "&" : "?"}download=1`} aria-label="Download" title="Download">
          <Download size={15} />
        </a>
      </div>
      {shown && (
        <div className="td-pdf-pages" ref={pages} tabIndex={0} aria-label={`Pages of ${name}`}>
          {error ? (
            <p>{error}</p>
          ) : pdf ? (
            Array.from({ length: pdf.numPages }, (_, i) => <PdfPageView key={i} pdf={pdf} n={i + 1} scroller={pages} />)
          ) : (
            <p>Loading…</p>
          )}
        </div>
      )}
    </div>
  );
}

/** Draws one page once it is near the visible area, so long files stay light. */
function PdfPageView({ pdf, n, scroller }: { pdf: PDFDocumentProxy; n: number; scroller: React.RefObject<HTMLDivElement | null> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    let task: { cancel: () => void } | null = null;
    let gone = false;
    const watch = new IntersectionObserver(
      async ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        try {
          const page = await pdf.getPage(n);
          if (gone) return;
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: (el.clientWidth / base.width) * Math.min(2, window.devicePixelRatio || 1) });
          el.width = viewport.width;
          el.height = viewport.height;
          el.style.aspectRatio = `${base.width} / ${base.height}`;
          const render = page.render({ canvas: el, viewport });
          task = render;
          await render.promise;
          el.dataset.drawn = "true";
        } catch (err) {
          if (!gone) console.warn("[docs] page not drawn", err);
        }
      },
      { root: scroller.current, rootMargin: "600px" }
    );
    watch.observe(el);
    return () => {
      gone = true;
      watch.disconnect();
      task?.cancel();
    };
  }, [pdf, n, scroller]);
  return <canvas ref={canvas} role="img" aria-label={`Page ${n}`} />;
}
