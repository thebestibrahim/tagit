// Turns plain headings into collapsible ones, and back. A section is everything
// after a heading until the next heading of the same or a higher level.

export type Block = { id?: string; type: string; props?: Record<string, unknown>; content?: unknown; children?: Block[] };

const level = (b: Block) => (b.type === "heading" ? Number(b.props?.level ?? 1) : Infinity);
export const isCollapsible = (b: Block) => b.type === "heading" && b.props?.isToggleable === true;

/** How many blocks after `at` belong to that heading. */
export function sectionLength(blocks: Block[], at: number): number {
  let end = at + 1;
  while (end < blocks.length && level(blocks[end]) > level(blocks[at])) end++;
  return end - at - 1;
}

const fold = (heading: Block, inside: Block[]): Block => ({
  ...heading,
  props: { ...heading.props, isToggleable: true },
  children: [...(heading.children ?? []), ...inside],
});

export function collapseAt(blocks: Block[], at: number): Block {
  return fold(blocks[at], blocks.slice(at + 1, at + 1 + sectionLength(blocks, at)));
}

/** A collapsible heading as a plain one, followed by what was inside it. */
export const openUp = (b: Block): Block[] => [{ ...b, props: { ...b.props, isToggleable: false }, children: [] }, ...(b.children ?? [])];

/** Every section, at every level. A lone heading above the whole page is its title and stays as it is. */
export function collapseAll(blocks: Block[], top = true): Block[] {
  const out: Block[] = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const inside = b.type === "heading" ? sectionLength(blocks, i) : 0;
    const isTitle = top && !out.length && inside === blocks.length - 1 && blocks.some((x, j) => j > i && x.type === "heading");
    if (!inside || isTitle) {
      out.push(isCollapsible(b) ? { ...b, children: collapseAll(b.children ?? [], false) } : b);
      continue;
    }
    out.push(fold(b, collapseAll(blocks.slice(i + 1, i + 1 + inside), false)));
    i += inside;
  }
  return out;
}

export const expandAll = (blocks: Block[]): Block[] =>
  blocks.flatMap((b) => (isCollapsible(b) ? openUp({ ...b, children: expandAll(b.children ?? []) }) : [b]));

type Part = string | { summary: string; inside: Part[] };

/** Cuts Markdown at its <details> sections, which Markdown readers otherwise throw away. */
export function splitDetails(markdown: string): Part[] {
  const root: Part[] = [];
  const open: Part[][] = [root];
  const add = (text: string) => void (text.trim() && open[open.length - 1].push(text));
  // Code blocks come first in the pattern so that tags shown inside them are left alone.
  const mark = /^ {0,3}(```|~~~)[\s\S]*?\n {0,3}\1.*$|<details[^>]*>\s*(?:<summary[^>]*>([\s\S]*?)<\/summary>)?|<\/details>/gim;
  let from = 0;
  let text = "";
  for (const m of markdown.matchAll(mark)) {
    if (m[1]) continue;
    text = markdown.slice(from, m.index);
    from = m.index + m[0].length;
    add(text);
    if (m[0].startsWith("</")) {
      if (open.length > 1) open.pop();
    } else {
      const part = { summary: (m[2] ?? "Details").trim(), inside: [] as Part[] };
      open[open.length - 1].push(part);
      open.push(part.inside);
    }
  }
  add(markdown.slice(from));
  return root;
}
