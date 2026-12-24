import { describe, expect, it } from "vitest";
import { addDots, addLinks, pdfToBlocks, type PdfItem, type PdfPage } from "@/lib/docs/pdf-layout";

const t = (text: string, x: number, y: number, o: Partial<PdfItem> = {}): PdfItem => ({ text, x, y, width: text.length * 5, size: 11, bold: false, italic: false, ...o });
const page = (...items: PdfItem[]): PdfPage => ({ width: 600, height: 800, items, images: [] });
const long = (s: string) => s.padEnd(96, " word").trim();
const plain = (c: unknown): string => (c as { text?: string; content?: unknown[] }[]).map((r) => r.text ?? plain(r.content)).join("");
const shape = (pages: PdfPage[]) => pdfToBlocks(pages).map((b) => [b.type, b.type === "table" ? "" : plain(b.content)]);

describe("pdfToBlocks", () => {
  it("finds headings by size and joins wrapped paragraphs", () => {
    expect(shape([page(t("Title", 60, 100, { size: 24 }), t(long("One"), 60, 140), t("two ends.", 60, 154), t(long("Next"), 60, 184))])).toEqual([
      ["heading", "Title"],
      ["paragraph", `${long("One")} two ends.`],
      ["paragraph", long("Next")],
    ]);
  });
  it("repairs hyphenated line breaks", () => {
    expect(shape([page(t(long("The") + " iden-", 60, 140), t("tity holds.", 60, 154))])[0][1]).toMatch(/ identity holds\.$/);
  });
  it("reads bullets, numbers and their wrapped lines", () => {
    expect(
      shape([page(t(long("Intro"), 60, 100), t("•", 60, 130), t("First point", 78, 130), t("carries on", 78, 144), t("•", 60, 158), t("Second", 78, 158), t("3. Third step", 60, 186))])
    ).toEqual([["paragraph", long("Intro")], ["bulletListItem", "First point carries on"], ["bulletListItem", "Second"], ["numberedListItem", "Third step"]]);
  });
  it("builds a table from aligned columns, with wrapped cells", () => {
    const [b] = pdfToBlocks([page(t("Name", 60, 100), t("Price", 250, 100), t("Tote", 60, 124), t("100", 250, 124), t("large", 60, 137), t("Watch", 60, 161), t("900", 250, 161))]);
    const rows = (b.content as { rows: { cells: unknown[] }[] }).rows.map((r) => r.cells.map(plain));
    expect(rows).toEqual([["Name", "Price"], ["Tote large", "100"], ["Watch", "900"]]);
  });
  it("drops running headers and page numbers, and joins text across pages", () => {
    const p = (n: number, ...items: PdfItem[]) => page(t("Tagit confidential", 60, 30), ...items, t(`Page ${n} of 2`, 280, 780));
    expect(shape([p(1, t(long("It continues"), 60, 700)), p(2, t("onto the next.", 60, 80))])).toEqual([["paragraph", `${long("It continues")} onto the next.`]]);
  });
  it("keeps bold, links and picture order", () => {
    const blocks = pdfToBlocks([
      { ...page(t("Go to", 60, 100), t("Tagit", 90, 100, { link: "https://tagitlux.com" }), t("now", 120, 100, { bold: true }), t("After.", 60, 400)), images: [{ x: 60, y: 200, width: 300, height: 100, url: "/img" }] },
    ]);
    expect(blocks.map((b) => b.type)).toEqual(["paragraph", "image", "paragraph"]);
    expect(JSON.stringify(blocks[0])).toContain('"href":"https://tagitlux.com"');
    expect(JSON.stringify(blocks[0])).toContain('"bold":true');
  });
  it("turns drawn dots into bullets, but only beside the start of a line", () => {
    const items = addDots([t("Point one", 80, 100), t("tail", 200, 100)], [{ left: 66, right: 69, top: 94, bottom: 97 }, { left: 300, right: 303, top: 94, bottom: 97 }]);
    expect(items.map((i) => i.text)).toEqual(["•", "Point one", "tail"]);
    expect(shape([page(...items)])[0][0]).toBe("bulletListItem");
  });
  it("cuts a link out of a longer run", () => {
    const items = addLinks([t("Read more at our website.", 0, 100)], [{ url: "https://a.co", left: 66, right: 121, top: 90, bottom: 102 }]);
    expect(items.map((i) => [i.text, i.link])).toEqual([["Read more at ", undefined], ["our website", "https://a.co"], [".", undefined]]);
  });
  it("copes with an empty file", () => expect(pdfToBlocks([page()])).toEqual([]));
});
