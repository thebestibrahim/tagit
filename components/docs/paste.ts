import type { BlockNoteEditorOptions } from "@blocknote/core";
import { toast } from "sonner";
import { splitDetails } from "@/lib/docs/collapse";
import { notionToBlocks } from "@/lib/docs/notion";
import type { DocsBlock, DocsEditor } from "./pdf-block";

type Handler = NonNullable<BlockNoteEditorOptions<DocsEditor["schema"]["blockSchema"], DocsEditor["schema"]["inlineContentSchema"], DocsEditor["schema"]["styleSchema"]>["pasteHandler"]>;

const NOTION = "text/_notion-blocks-v3-production";
const NOTION_DRAG = "text/_notion-multi-text-production";
/** HTML that says more than plain text would. Code editors copy only coloured spans. */
const RICH = "table, ul, ol, h1, h2, h3, h4, h5, h6, a[href], details, blockquote, img, hr, input, strong, em, [role=table], [role=grid], p[class^=Mso]";

/** Keeps the structure of documents copied from other tools. */
export const pasteHandler: Handler = ({ event, editor: any, defaultPasteHandler }) => {
  const editor = any as unknown as DocsEditor;
  const data = event.clipboardData;
  const types = data?.types ?? [];
  const inCode = editor.getTextCursorPosition().block.type === "codeBlock";
  if (!data || inCode || types.includes("blocknote/html") || types.includes("vscode-editor-data")) return defaultPasteHandler();

  const before = new Set(pictures(editor).map((b) => b.id));
  const finish = (missing: number) => void keepPictures(editor, before, missing);

  const notion = data.getData(NOTION) || data.getData(NOTION_DRAG);
  const blocks = notion ? notionToBlocks(notion) : null;
  if (blocks) {
    try {
      editor.pasteHTML(editor.blocksToFullHTML(blocks as DocsBlock[] as never), true);
      const count = (all: typeof blocks): number =>
        all.reduce((n, b) => n + (b.props && "url" in b.props && !b.props.url ? 1 : 0) + count(b.children ?? []), 0);
      finish(count(blocks));
      return true;
    } catch (err) {
      console.warn("[docs] Notion blocks not read, using the HTML", err);
    }
  }

  const html = data.getData("text/html");
  const plain = data.getData("text/plain");
  // Markdown sections, which the usual Markdown reader would drop.
  const sections = () => {
    if (!/^\s*<details/im.test(plain)) return false;
    editor.pasteHTML(editor.blocksToFullHTML(readMarkdown(editor, plain) as never), true);
    return true;
  };
  if (!html) {
    if (sections()) return true;
    const table = tabsToTable(plain);
    if (!table) return defaultPasteHandler();
    editor.pasteHTML(table);
    return true;
  }
  const page = new DOMParser().parseFromString(html, "text/html");
  if (!page.querySelector(RICH)) return sections() || defaultPasteHandler();

  // The editor's own handler still does the reading (it knows Word's lists and
  // Excel's styles); it is given the tidied HTML in place of the original.
  const missing = tidy(page);
  if (!page.querySelector("details") && sections()) return true;
  const tidied = new DataTransfer();
  tidied.setData("text/plain", plain);
  const office = OFFICE.exec(html);
  tidied.setData("text/html", (office ? `<!-- ${office[0]} -->${page.head.innerHTML}` : "") + page.body.innerHTML);
  Object.defineProperty(event, "clipboardData", { value: tidied });
  const done = defaultPasteHandler({ prioritizeMarkdownOverHTML: false });
  finish(missing);
  return done;
};

/** The editor recognises Office by these names, which sit on the <html> tag. */
const OFFICE = /urn:schemas-microsoft-com:office:(word|excel)/i;

/** An HTML file as blocks, tidied the same way as something pasted. */
export function readHtml(editor: Pick<DocsEditor, "tryParseHTMLToBlocks">, html: string): DocsBlock[] {
  const page = new DOMParser().parseFromString(html, "text/html");
  tidy(page);
  return editor.tryParseHTMLToBlocks(page.body.innerHTML) as DocsBlock[];
}

/** Markdown as blocks, with <details> sections kept as collapsible ones. */
export function readMarkdown(editor: Pick<DocsEditor, "tryParseMarkdownToBlocks">, markdown: string): DocsBlock[] {
  const read = (parts: ReturnType<typeof splitDetails>): DocsBlock[] =>
    parts.flatMap((part): DocsBlock[] => {
      if (typeof part === "string") return editor.tryParseMarkdownToBlocks(part) as DocsBlock[];
      const level = Number(/<h([1-6])/i.exec(part.summary)?.[1] ?? /^(#{1,6})\s/.exec(part.summary)?.[1].length ?? 0);
      const title = part.summary.replace(/<\/?(b|strong)>/gi, "**").replace(/<[^>]+>/g, "").replace(/^#{1,6}\s+/, "").trim();
      const content = (editor.tryParseMarkdownToBlocks(title)[0] as { content?: unknown } | undefined)?.content ?? title;
      const children = read(part.inside);
      return [(level ? { type: "heading", props: { level, isToggleable: true }, content, children } : { type: "toggleListItem", content, children }) as DocsBlock];
    });
  return read(splitDetails(markdown));
}

/** Rows copied as tab-separated text, from Numbers for example. */
export function tabsToTable(text: string): string | null {
  const rows = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n").map((r) => r.split("\t"));
  if (rows.length < 2 || rows[0].length < 2 || rows.some((r) => r.length !== rows[0].length) || rows.every((r) => !r[0].trim())) return null;
  const table = document.createElement("table");
  for (const row of rows) {
    const tr = table.insertRow();
    for (const cell of row) tr.insertCell().textContent = cell;
  }
  return table.outerHTML;
}

const LINES = "p, div, ul, ol, li, h1, h2, h3, h4, h5, h6";
const all = <T extends HTMLElement = HTMLElement>(root: ParentNode, sel: string) => Array.from(root.querySelectorAll<T>(sel));

/** Rewrites other tools' ways of saying "checkbox", "toggle" or "table" as plain HTML. Returns how many pictures cannot come along. */
export function tidy(page: Document): number {
  const make = <K extends keyof HTMLElementTagNameMap>(tag: K, ...inside: (Node | string)[]) => {
    const el = page.createElement(tag);
    el.append(...inside);
    return el;
  };
  const rename = (el: HTMLElement, tag: keyof HTMLElementTagNameMap) => {
    const next = make(tag, ...el.childNodes);
    el.replaceWith(next);
    return next;
  };

  // Links: undo Google's redirect, and drop addresses that only work in the source app.
  for (const a of all<HTMLAnchorElement>(page, "a[href]")) {
    const href = a.getAttribute("href")!;
    if (/^https?:\/\/www\.google\.com\/url\?/.test(href)) {
      const to = new URL(href).searchParams;
      a.setAttribute("href", to.get("q") ?? to.get("url") ?? href);
    } else if (!/^(https?:|mailto:|tel:)/i.test(href)) a.replaceWith(...a.childNodes);
    // Links have their own look here.
    for (const el of [a, ...all(a, "[style]")]) for (const p of ["color", "background-color", "text-decoration", "text-decoration-line"]) el.style.removeProperty(p);
    for (const u of all(a, "u")) u.replaceWith(...u.childNodes);
  }

  // Black, white and grey come from the other app's theme and can be unreadable here.
  // Real colours become the closest one the editor has.
  for (const el of all(page, "[style]")) {
    for (const p of ["color", "background-color"]) {
      const value = el.style.getPropertyValue(p);
      if (value && isPlain(value)) el.style.removeProperty(p);
      else if (value) el.style.setProperty(p, nearest(value));
    }
    if (el.style.background && !el.closest("td, th")) el.style.removeProperty("background");
  }

  // Titles that are only big text.
  for (const p of all(page, "p.MsoTitle")) rename(p, "h1");
  if (page.querySelector('[id^="docs-internal-guid"]') && !page.querySelector("h1"))
    for (const p of all(page, "p")) {
      const spans = all(p, "span[style]").filter((s) => s.textContent?.trim());
      if (spans.length && !p.closest("li, td, th") && spans.every((s) => parseFloat(s.style.fontSize) >= 20 && s.style.fontSize.endsWith("pt"))) {
        rename(p, "h1");
        break;
      }
    }

  // Tables drawn without table tags.
  for (const grid of all(page, "[role=table], [role=grid], [role=treegrid]")) {
    if (grid.tagName === "TABLE") continue;
    const rows = all(grid, "[role=row]").map((row) =>
      make("tr", ...all(row, "[role=cell], [role=gridcell], [role=columnheader], [role=rowheader]").map((c) => make(c.getAttribute("role") === "columnheader" ? "th" : "td", ...c.childNodes)))
    );
    const full = rows.filter((r) => r.childElementCount);
    if (full.length) grid.replaceWith(make("table", make("tbody", ...full)));
  }

  // Quill (ClickUp, Slack and others) puts every kind of list in one <ol>.
  for (const old of all(page, "ol, ul")) {
    const items = Array.from(old.children) as HTMLElement[];
    if (!items.some((i) => i.dataset.list)) continue;
    const open: HTMLElement[] = []; // the list being filled at each depth
    for (const item of items) {
      const tag = item.dataset.list === "ordered" ? "ol" : "ul";
      const depth = Math.min(Number(/ql-indent-(\d)/.exec(item.className)?.[1] ?? 0), open.length);
      open.length = Math.min(open.length, depth + 1);
      if (open[depth]?.tagName.toLowerCase() !== tag) {
        const fresh = make(tag);
        const parent = depth ? open[depth - 1].lastElementChild : null;
        if (parent) parent.append(fresh);
        else old.before(fresh);
        open[depth] = fresh;
      }
      open[depth].append(item);
    }
    old.remove();
  }

  // Checklists.
  const check = (item: HTMLElement, on: boolean) => {
    for (const el of all(item, "input[type=checkbox], [role=checkbox], img[aria-roledescription=checkbox]"))
      if (el.closest("li") === item) el.remove();
    const input = make("input");
    input.type = "checkbox";
    input.toggleAttribute("checked", on);
    item.prepend(input);
    if (item.parentElement?.tagName === "OL") rename(item.parentElement, "ul");
  };
  for (const item of all(page, "li")) {
    if (item.closest("td, th")) continue;
    const own = <E extends HTMLElement>(sel: string) => all<E>(item, sel).find((el) => el.closest("li") === item);
    const d = item.dataset;
    const state =
      item.getAttribute("aria-checked") ??
      own("[role=checkbox][aria-checked]")?.getAttribute("aria-checked") ??
      d.checked ??
      (d.list === "checked" ? "true" : d.list === "unchecked" ? "false" : null) ??
      (d.taskState ? String(d.taskState === "DONE") : null) ??
      (/--en-checked:\s*(true|false)/.exec(item.getAttribute("style") ?? "")?.[1] ?? null) ??
      (own(".checkbox-on") ? "true" : own(".checkbox-off") ? "false" : null);
    if (state !== null) check(item, state === "true" || state === "");
  }
  for (const el of all(page, "li, p")) {
    if (el.closest("td, th") || (el.tagName === "P" && el.closest("li, summary"))) continue;
    const mark = /^\s*(?:\[([ xX]?)\]|([☐☑☒✓✔]))(?:\s|\u00a0)+/.exec(el.textContent ?? "");
    if (!mark) continue;
    cut(el, mark[0].length);
    const item = el.tagName === "LI" ? el : make("li");
    if (item !== el) {
      el.replaceWith(make("ul", item));
      item.append(...el.childNodes);
    }
    check(item, !!(mark[1] ?? mark[2]).trim() && mark[2] !== "☐");
  }

  // Collapsible parts that are not written as <details>.
  const section = (title: (Node | string)[], inside: Node[]) => make("details", make("summary", ...title), ...inside);
  for (const el of all(page, "[data-node-type=expand], [data-node-type=nestedExpand]"))
    el.replaceWith(section([el.dataset.title || "Details"], Array.from(el.childNodes)));
  for (const el of all(page, "[data-type=details], [data-type=toggle], [data-type=collapsible], [data-type=accordion]")) {
    const [first, ...rest] = Array.from(el.children);
    if (el.matches("details, li, ul, ol") || !first || !rest.length) continue;
    el.replaceWith(section(Array.from(first.childNodes), rest));
  }
  // A button that opens a named part of the page.
  for (const button of all(page, "[aria-expanded][aria-controls]")) {
    const target = page.getElementById(button.getAttribute("aria-controls")!);
    if (!target || target.contains(button) || button.closest("li, summary, nav, td, th")) continue;
    const heading = button.closest<HTMLElement>("h1, h2, h3, h4, h5, h6");
    const title = heading ? make(heading.tagName.toLowerCase() as "h2", ...button.childNodes) : button.textContent?.trim() || "Details";
    const made = section([title], Array.from(target.childNodes));
    target.remove();
    (heading ?? button).replaceWith(made);
  }
  // A heading marked as collapsible takes what follows it, up to the next one of its level.
  for (const h of all(page, "h1, h2, h3, h4, h5, h6").reverse()) {
    if (!folds(h) || h.closest("summary, li, td, th")) continue;
    const inside: Element[] = [];
    for (let n = h.nextElementSibling; n; n = n.nextElementSibling) {
      const next = /^H([1-6])$/.exec(n.tagName) ?? /^H([1-6])$/.exec(n.querySelector(":scope > summary > :is(h1,h2,h3,h4,h5,h6)")?.tagName ?? "");
      if (next && next[1] <= h.tagName[1]) break;
      inside.push(n);
    }
    const made = make("details");
    h.replaceWith(made);
    made.append(make("summary", h), ...inside);
  }

  // Toggles: an arrow typed or drawn before the text, or a toggle list without <details>.
  for (const item of all(page, "li")) {
    const arrow = /^\s*[▶▸►▼▾]\uFE0E?\s+/.exec(item.textContent ?? "");
    const named = folds(item) || item.parentElement?.matches("ul.toggle, ul[data-type=toggleList]");
    if ((!arrow && !named) || item.querySelector(":scope > details") || item.closest("td, th")) continue;
    if (arrow) cut(item, arrow[0].length);
    const inner = Array.from(item.childNodes);
    const firstBlock = inner.find((n) => n instanceof Element && /^(P|DIV|UL|OL|TABLE|PRE|BLOCKQUOTE|H[1-6])$/.test(n.tagName));
    const at = firstBlock ? inner.indexOf(firstBlock) : inner.length;
    const lead = inner.slice(0, at).some((n) => n.textContent?.trim()) ? at : at + 1;
    item.append(make("details", make("summary", ...inner.slice(0, lead)), ...inner.slice(lead)));
    if (item.parentElement?.tagName === "OL") rename(item.parentElement, "ul");
  }

  // Callouts. Notion writes the tag out as words in its plain HTML.
  for (const p of all(page, "p")) {
    const text = p.textContent?.trim() ?? "";
    if (text === "</aside>") p.remove();
    else if (text.startsWith("<aside>")) {
      const icon = text.slice(7).trim();
      const next = p.nextElementSibling;
      if (next?.tagName === "P" && next.textContent?.trim() !== "</aside>") {
        next.replaceWith(make("blockquote", icon && `${icon} `, ...next.childNodes));
        p.remove();
      } else if (icon) p.textContent = icon;
      else p.remove();
    }
  }
  for (const aside of all(page, "aside")) if (!aside.querySelector("ul, ol, table, h1, h2, h3, pre")) rename(aside, "blockquote");

  // A table cell here holds lines of text, so keep its lines apart and its marks visible.
  for (const cell of all(page, "td, th")) {
    if (cell.querySelector("table")) continue;
    for (const box of all<HTMLInputElement>(cell, "input[type=checkbox]")) box.replaceWith(box.checked ? "☑ " : "☐ ");
    for (const item of all(cell, "li")) {
      const n = Array.from(item.parentElement!.children).indexOf(item) + 1;
      item.prepend(item.parentElement!.tagName === "OL" ? `${n}. ` : "• ");
    }
    for (const p of all(cell, "li p, li div")) p.replaceWith(...p.childNodes);
    const isLine = (n: Node) => n instanceof Element && n.matches(LINES);
    const lines = all(cell, LINES).filter((l) => Array.from(l.childNodes).some((n) => !isLine(n) && n.textContent?.trim()));
    for (const line of lines.slice(1)) line.before(make("br"));
    for (const line of all(cell, LINES)) line.replaceWith(...line.childNodes);
  }

  // Pictures that live on the other computer or inside the other app.
  let missing = 0;
  for (const img of all<HTMLImageElement>(page, "img")) {
    const src = img.getAttribute("src") ?? "";
    const tiny = Number(img.getAttribute("width")) === 1 || img.style.display === "none";
    if (/^(https?:|data:image\/)/i.test(src) && !tiny) continue;
    if (src && !tiny) missing++;
    img.remove();
  }
  return missing;
}

/** Is this bullet or heading marked as one that opens and closes? Tools name the mark differently. */
function folds(el: HTMLElement): boolean {
  return (
    /(^|[\s_-])(toggle|collapsible|collapsed|foldable)([\s_-]|$)/i.test(el.className) ||
    Array.from(el.attributes).some(
      ({ name, value }) =>
        (/^data-.*toggle/.test(name) && !/^(false|tooltip|dropdown|tab|modal|pill|popover)$/i.test(value)) ||
        (/^data-.*(collapsed|folded)$/.test(name)) ||
        (/^data-.*(collapsible|foldable)$/.test(name) && value !== "false") ||
        (name === "data-type" && /^toggle/i.test(value))
    )
  );
}

/** Removes the first n characters of an element's text, keeping its formatting. */
function cut(el: HTMLElement, n: number) {
  const walk = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  while (n > 0 && walk.nextNode()) {
    const node = walk.currentNode as globalThis.Text;
    const take = Math.min(n, node.data.length);
    node.data = node.data.slice(take);
    n -= take;
  }
}

/** Is this a black, white, grey or see-through colour? */
export function isPlain(value: string): boolean {
  if (/^(transparent|inherit|initial|unset|currentcolor|black|white|gr[ae]y|windowtext|window|var\(.*)$/i.test(value.trim())) return true;
  const [r, g, b, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number);
  if (!/^rgba?\(/i.test(value) || b === undefined) return false;
  return a < 0.05 || Math.max(r, g, b) - Math.min(r, g, b) < 28;
}

function nearest(value: string): string {
  if (!/^rgba?\(/i.test(value)) return value;
  const [r, g, b] = value.match(/[\d.]+/g)!.map(Number);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b) || 1;
  const hue = ((max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 + 360) % 360;
  if (hue < 45 && hue >= 15 && max < 170) return "brown";
  return hue < 15 || hue >= 345 ? "red" : hue < 45 ? "orange" : hue < 70 ? "yellow" : hue < 185 ? "green" : hue < 255 ? "blue" : hue < 295 ? "purple" : "pink";
}

type Picture = { id: string; props: { url: string; name: string } };
function pictures(editor: DocsEditor): Picture[] {
  const found: Picture[] = [];
  editor.forEachBlock((b) => {
    if (b.type === "image") found.push(b as unknown as Picture);
    return true;
  });
  return found;
}

/** Copies pasted pictures into this document, so they do not vanish when the original does. */
async function keepPictures(editor: DocsEditor, before: Set<string>, missing: number) {
  const fresh = pictures(editor).filter((b) => !before.has(b.id) && /^(https?:|data:)/i.test(b.props.url) && !b.props.url.startsWith(window.location.origin));
  for (const { id, props } of fresh) {
    const inline = props.url.startsWith("data:");
    let url = "";
    try {
      // Many sites refuse this; their pictures then stay linked to the original.
      const res = await fetch(props.url, { signal: AbortSignal.timeout(20_000), credentials: "omit" });
      const blob = await res.blob();
      if (res.ok && blob.type.startsWith("image/") && editor.uploadFile)
        url = String(await editor.uploadFile(new File([blob], (!inline && props.name) || `picture.${blob.type.slice(6).split("+")[0]}`, { type: blob.type })));
    } catch {}
    if (!editor.getBlock(id)) continue;
    if (url) editor.updateBlock(id, { type: "image", props: { url } });
    else if (inline) {
      editor.removeBlocks([id]);
      missing++;
    }
  }
  if (missing)
    toast.info(`${missing === 1 ? "One picture or file" : `${missing} pictures or files`} could not be copied from the other app. Drag ${missing === 1 ? "it" : "them"} in to add ${missing === 1 ? "it" : "them"}.`);
}
