import { describe, expect, it } from "vitest";
import { collapseAll, collapseAt, expandAll, splitDetails, type Block } from "@/lib/docs/collapse";

const h = (level: number, text: string): Block => ({ type: "heading", props: { level }, content: text });
const p = (text: string): Block => ({ type: "paragraph", content: text });
const shape = (blocks: Block[]): unknown[] => blocks.map((b) => (b.children?.length ? [b.content, shape(b.children)] : b.content));

describe("collapsible sections", () => {
  const page = [h(1, "Title"), p("intro"), h(2, "A"), p("a1"), h(3, "A.1"), p("a2"), h(2, "B"), p("b1")];

  it("takes everything up to the next heading of the same level", () => {
    expect(shape([collapseAt(page, 2)])).toEqual([["A", ["a1", "A.1", "a2"]]]);
    expect(shape([collapseAt(page, 4)])).toEqual([["A.1", ["a2"]]]);
  });

  it("folds a whole page but leaves its title alone, and can be undone", () => {
    const folded = collapseAll(page);
    expect(shape(folded)).toEqual(["Title", "intro", ["A", ["a1", ["A.1", ["a2"]]]], ["B", ["b1"]]]);
    expect(shape(collapseAll(folded))).toEqual(shape(folded));
    expect(shape(expandAll(folded))).toEqual(shape(page));
  });

  it("leaves empty sections as headings", () => {
    expect(collapseAll([h(2, "A"), h(2, "B")]).every((b) => !b.props?.isToggleable)).toBe(true);
  });
});

describe("splitDetails", () => {
  it("finds nested sections and keeps the text around them", () => {
    const parts = splitDetails("Before\n\n<details><summary>One</summary>\n\nin\n\n<details>\n<summary>Two</summary>\ndeep\n</details>\n\n</details>\n\nAfter");
    expect(parts).toEqual(["Before\n\n", { summary: "One", inside: ["\n\nin\n\n", { summary: "Two", inside: ["\ndeep\n"] }] }, "\n\nAfter"]);
  });
  it("ignores tags shown in code, and survives missing ends", () => {
    const code = "```html\n<details><summary>x</summary></details>\n```";
    expect(splitDetails(code)).toEqual([code]);
    expect(splitDetails("<details>\nno summary")).toEqual([{ summary: "Details", inside: ["no summary"] }]);
    expect(splitDetails("a </details> b")).toEqual(["a ", " b"]);
  });
});
