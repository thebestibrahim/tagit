// Turns the positioned text of a PDF into document blocks. A PDF stores letters
// at coordinates, not paragraphs, so structure is inferred from size, weight,
// spacing and alignment. Pure functions: no browser, no PDF library.

export type PdfItem = {
  text: string;
  x: number;
  /** Distance from the top of the page to the baseline. */
  y: number;
  width: number;
  size: number;
  bold: boolean;
  italic: boolean;
  link?: string;
};
export type PdfImage = { y: number; x: number; width: number; height: number; url: string };
export type PdfPage = { width: number; height: number; items: PdfItem[]; images: PdfImage[] };

export type Box = { left: number; right: number; top: number; bottom: number };

/** Many programs draw list bullets as little circles, not text. Puts them back as text. */
export function addDots(items: PdfItem[], dots: Box[]): PdfItem[] {
  const before = new Map<PdfItem, PdfItem>();
  for (const d of dots) {
    const middle = (d.top + d.bottom) / 2;
    const near = items.filter((it) => it.text.trim() && middle < it.y && middle > it.y - it.size * 0.8);
    const first = near.sort((a, b) => a.x - b.x)[0];
    const gap = first && first.x - d.right;
    if (first && gap > 0 && gap < first.size * 2.5)
      before.set(first, { ...first, text: "•", x: d.left, width: d.right - d.left, bold: false, italic: false, link: undefined });
  }
  return items.flatMap((it) => (before.has(it) ? [before.get(it)!, it] : [it]));
}

/** A link usually covers part of a run of text. Cuts the run where the link starts and ends. */
export function addLinks(items: PdfItem[], links: (Box & { url: string })[]): PdfItem[] {
  return items.flatMap((it) => {
    const middle = it.y - it.size * 0.35;
    const l = links.find((k) => middle > k.top && middle < k.bottom && k.left < it.x + it.width - 1 && k.right > it.x + 1);
    if (!l || !it.width) return [it];
    const at = (x: number) => {
      const guess = Math.max(0, Math.min(it.text.length, Math.round(((x - it.x) / it.width) * it.text.length)));
      for (const d of [0, -1, 1, -2, 2]) {
        const i = guess + d;
        if (i === 0 || i === it.text.length) return i;
        if (i > 0 && i < it.text.length && /\w/.test(it.text[i - 1]) !== /\w/.test(it.text[i])) return i;
      }
      return guess;
    };
    const cut = [0, at(l.left), at(l.right), it.text.length];
    return [0, 1, 2]
      .filter((n) => cut[n + 1] > cut[n])
      .map((n) => ({
        ...it,
        text: it.text.slice(cut[n], cut[n + 1]),
        x: it.x + (it.width * cut[n]) / it.text.length,
        width: (it.width * (cut[n + 1] - cut[n])) / it.text.length,
        link: n === 1 ? l.url : undefined,
      }));
  });
}

type Styled = { type: "text"; text: string; styles: Record<string, boolean> };
type Inline = Styled | { type: "link"; href: string; content: Styled[] };
export type Block = { type: string; props?: Record<string, unknown>; content?: unknown };

type Cell = { x: number; right: number; items: PdfItem[] };
type Line = { page: number; y: number; x: number; right: number; size: number; cells: Cell[]; bold: boolean; text: string };

const BULLET = /^[•●○▪■◦‣⁃∙·\uf0b7\uf0a7]\s*|^[-–*]\s+/;
const NUMBER = /^(\d{1,3})[.)]\s+/;
const LONE_MARK = /^(?:[•●○▪■◦‣⁃∙·\uf0b7\uf0a7*–-]|\d{1,3}[.)])$/;

const textOf = (items: PdfItem[]) => inline(items, false).map((r) => ("text" in r ? r.text : r.content.map((c) => c.text).join(""))).join("");

/** Joins items into styled runs, adding the spaces a PDF leaves as gaps. */
function inline(items: PdfItem[], styled = true, plainBold = false): Inline[] {
  const runs: { text: string; key: string; item: PdfItem }[] = [];
  let prev: PdfItem | null = null;
  for (const it of items) {
    const last = runs.at(-1);
    let text = it.text;
    if (prev && last) {
      const newLine = Math.abs(it.y - prev.y) > prev.size * 0.5;
      const gap = it.x - (prev.x + prev.width);
      if (newLine && /[a-z]-$/.test(last.text) && /^[a-z]/.test(text)) last.text = last.text.slice(0, -1);
      else if ((newLine || gap > prev.size * 0.15) && !/\s$/.test(last.text) && !/^\s/.test(text)) text = ` ${text}`;
    }
    const key = styled ? `${it.bold && !plainBold}|${it.italic}|${it.link ?? ""}` : "";
    if (last && last.key === key) last.text += text;
    else runs.push({ text, key, item: it });
    prev = it;
  }
  const clean = runs.map((r) => ({ ...r, text: r.text.replace(/\s+/g, " ") })).filter((r) => r.text);
  if (clean.length) {
    clean[0].text = clean[0].text.trimStart();
    clean[clean.length - 1].text = clean[clean.length - 1].text.trimEnd();
  }
  return clean
    .filter((r) => r.text)
    .map((r) => {
      const run: Styled = {
        type: "text",
        text: r.text,
        styles: styled ? { ...(r.item.bold && !plainBold && { bold: true }), ...(r.item.italic && { italic: true }) } : {},
      };
      return styled && r.item.link ? { type: "link", href: r.item.link, content: [run] } : run;
    });
}

function toLines(page: PdfPage, index: number): Line[] {
  const groups: PdfItem[][] = [];
  for (const it of page.items) {
    if (!it.text.trim()) continue;
    const g = groups.at(-1);
    const last = g?.at(-1);
    // Text arrives in reading order; a line continues while the baseline holds
    // and the text does not jump back to the left.
    if (g && last && Math.abs(last.y - it.y) < Math.max(last.size, it.size) * 0.4 && it.x >= last.x + last.width - last.size) g.push(it);
    else groups.push([it]);
  }
  return groups.map((items) => {
    const cells: Cell[] = [];
    for (const it of items) {
      const c = cells.at(-1);
      const mark = c && LONE_MARK.test(textOf(c.items).trim());
      if (c && (mark || it.x - c.right < it.size * 1.6)) {
        c.items.push(it);
        c.right = it.x + it.width;
      } else cells.push({ x: it.x, right: it.x + it.width, items: [it] });
    }
    const chars = items.reduce((n, i) => n + i.text.length, 0);
    return {
      page: index,
      y: items[0].y,
      x: items[0].x,
      right: Math.max(...items.map((i) => i.x + i.width)),
      size: Math.max(...items.map((i) => i.size)),
      cells,
      bold: items.reduce((n, i) => n + (i.bold ? i.text.length : 0), 0) > chars * 0.8,
      text: textOf(items),
    };
  });
}

/** Running headers, footers and page numbers: the same words at the edge of most pages. */
function dropFurniture(lines: Line[], pages: PdfPage[]): Line[] {
  const edge = (l: Line) => l.y < pages[l.page].height * 0.08 || l.y > pages[l.page].height * 0.92;
  const key = (l: Line) => l.text.replace(/\d+/g, "#").trim().toLowerCase();
  const seen = new Map<string, Set<number>>();
  for (const l of lines) if (edge(l)) seen.set(key(l), (seen.get(key(l)) ?? new Set()).add(l.page));
  return lines.filter((l) => {
    if (!edge(l)) return true;
    if (/^(page\s*)?\d{1,4}(\s*(of|\/)\s*\d{1,4})?$/i.test(l.text.trim())) return false;
    return !(pages.length > 1 && seen.get(key(l))!.size >= Math.max(2, pages.length * 0.5));
  });
}

/** Reads a table starting at line i, or null if these lines are not one. */
function readTable(lines: Line[], i: number): { block: Block; next: number } | null {
  const first = lines[i];
  if (first.cells.length < 2) return null;
  const cols = first.cells.map((c) => c.x);
  const colOf = (c: Cell) => {
    let best = 0;
    cols.forEach((x, n) => Math.abs(x - c.x) < Math.abs(cols[best] - c.x) && (best = n));
    return Math.abs(cols[best] - c.x) < first.size * 1.5 ? best : -1;
  };
  const rows: PdfItem[][][] = [];
  let j = i;
  let fullRows = 0;
  for (; j < lines.length; j++) {
    const l = lines[j];
    const prev = lines[j - 1];
    if (j > i && l.page === prev.page && l.y - prev.y > l.size * 4.5) break;
    const at = l.cells.map(colOf);
    if (at.includes(-1) || new Set(at).size !== at.length) break;
    if (l.cells.length === 1 && !(j > i && l.page === prev.page && l.y - prev.y < l.size * 1.45)) break;
    const wrapped = j > i && l.cells.length < cols.length && l.page === prev.page && l.y - prev.y < l.size * 1.45;
    const row = wrapped ? rows[rows.length - 1] : cols.map(() => [] as PdfItem[]);
    if (!wrapped) rows.push(row);
    if (l.cells.length >= 2) fullRows++;
    l.cells.forEach((c, n) => row[at[n]].push(...c.items));
  }
  if (rows.length < 2 || fullRows < 2) return null;
  return {
    next: j,
    block: {
      type: "table",
      content: {
        type: "tableContent",
        headerRows: 1,
        rows: rows.map((r, n) => ({ cells: r.map((items) => inline(items, true, n === 0)) })),
      },
    },
  };
}

export function pdfToBlocks(pages: PdfPage[]): Block[] {
  const lines = dropFurniture(pages.flatMap(toLines), pages);

  // Body size is whatever most characters are set in.
  const weight = new Map<number, number>();
  for (const l of lines) {
    const s = Math.round(l.size * 2) / 2;
    weight.set(s, (weight.get(s) ?? 0) + l.text.length);
  }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;
  const big = [...new Set(lines.filter((l) => l.size > body * 1.14 && l.text.length < 200).map((l) => Math.round(l.size * 2) / 2))].sort((a, b) => b - a);
  const level = (l: Line) => {
    if (l.cells.length > 1 || l.text.length > 200) return 0;
    const at = big.indexOf(Math.round(l.size * 2) / 2);
    if (at >= 0) return Math.min(at + 1, 3);
    return l.bold && l.text.length < 90 && !/[.,;]$/.test(l.text.trim()) && !BULLET.test(l.text) && !NUMBER.test(l.text) ? 3 : 0;
  };
  const right = pages.map((_, n) => Math.max(0, ...lines.filter((l) => l.page === n && !level(l)).map((l) => l.right)));

  const blocks: Block[] = [];
  const images = pages.flatMap((p, page) => p.images.map((im) => ({ ...im, page }))).sort((a, b) => a.page - b.page || a.y - b.y);
  const placeImages = (page: number, y: number) => {
    while (images.length && (images[0].page < page || (images[0].page === page && images[0].y <= y))) {
      const im = images.shift()!;
      blocks.push({ type: "image", props: { url: im.url, previewWidth: Math.round(Math.min(720, Math.max(120, im.width * 1.33))) } });
    }
  };

  for (let i = 0; i < lines.length; ) {
    const l = lines[i];
    placeImages(l.page, l.y);
    const table = readTable(lines, i);
    if (table) {
      blocks.push(table.block);
      i = table.next;
      continue;
    }

    const heading = level(l);
    const list = heading ? null : (l.text.match(BULLET) ?? l.text.match(NUMBER));
    const taken = [l];
    for (i++; i < lines.length; i++) {
      const n = lines[i];
      const p = taken[taken.length - 1];
      if (images.length && images[0].page === n.page && images[0].y <= n.y && images[0].y > p.y) break;
      if (level(n) !== heading || Math.abs(n.size - p.size) > 1 || n.cells.length > 1) break;
      if (!heading && (BULLET.test(n.text) || NUMBER.test(n.text))) break;
      if (n.page !== p.page) {
        // A sentence that runs over the page break carries on.
        if (heading || /[.!?:]["”)]?$/.test(p.text.trim()) || !/^[a-z(]/.test(n.text)) break;
      } else {
        const gap = n.y - p.y;
        if (gap < 0 || gap > p.size * (heading ? 1.5 : 1.85)) break;
        if (heading && heading === 3 && n.size <= body * 1.14) break; // separate bold lines
        if (list && n.x < l.x + l.size * 0.3) break;
        // A short line ends its paragraph, unless the next clearly continues it.
        if (!heading && !list && p.right < right[p.page] * 0.72 && !/^[a-z]/.test(n.text)) break;
      }
      taken.push(n);
    }

    const items = taken.flatMap((t) => t.cells.flatMap((c) => c.items));
    if (heading) blocks.push({ type: "heading", props: { level: heading }, content: inline(items, true, true) });
    else if (list) {
      const content = inline(items);
      stripStart(content, list[0].length);
      const start = list[1] ? Number(list[1]) : null;
      if (start === null) blocks.push({ type: "bulletListItem", content });
      else blocks.push({ type: "numberedListItem", ...(blocks.at(-1)?.type !== "numberedListItem" && start > 1 && { props: { start } }), content });
    } else blocks.push({ type: "paragraph", content: inline(items) });
  }
  placeImages(Infinity, Infinity);
  return blocks;
}

function stripStart(content: Inline[], count: number) {
  while (count > 0 && content.length) {
    const run = content[0].type === "link" ? content[0].content[0] : content[0];
    const cut = Math.min(count, run.text.length);
    run.text = run.text.slice(cut);
    count -= cut;
    if (!run.text) content.shift();
  }
  const run = content[0]?.type === "link" ? content[0].content[0] : content[0];
  if (run) run.text = run.text.trimStart();
}
