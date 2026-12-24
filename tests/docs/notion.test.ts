import { describe, expect, it } from "vitest";
import { notionToBlocks } from "@/lib/docs/notion";

type Fake = { type: string; properties?: object; format?: object; kids?: Fake[] };
/** The shape Notion writes to "text/_notion-blocks-v3-production". */
function copied(...roots: Fake[]) {
  let n = 0;
  const entry = (root: Fake) => {
    const block: Record<string, unknown> = {};
    const add = ({ kids = [], ...b }: Fake): string => {
      const id = `id-${++n}`;
      block[id] = { value: { id, alive: true, ...b, content: kids.map(add) } };
      return id;
    };
    return { blockId: add(root), blockSubtree: { __version__: 3, block } };
  };
  return { action: "copy", blocks: roots.map(entry) };
}
const read = (...roots: Fake[]) => notionToBlocks(JSON.stringify(copied(...roots)))!;
const title = (...segs: unknown[]) => ({ title: segs });

describe("notionToBlocks", () => {
  it("keeps toggles, toggle headings and what is inside them", () => {
    const [toggle, heading] = read(
      { type: "toggle", properties: title(["Open me"]), kids: [{ type: "text", properties: title(["Inside"]) }] },
      { type: "sub_header", properties: title(["Section"]), format: { toggleable: true }, kids: [{ type: "bulleted_list", properties: title(["Point"]) }] }
    );
    expect(toggle).toMatchObject({ type: "toggleListItem", children: [{ type: "paragraph" }] });
    expect(heading).toMatchObject({ type: "heading", props: { level: 2, isToggleable: true }, children: [{ type: "bulletListItem" }] });
  });

  it("keeps ticks, links and formatting", () => {
    const [done, open, text] = read(
      { type: "to_do", properties: { ...title(["a"]), checked: [["Yes"]] } },
      { type: "to_do", properties: title(["b"]) },
      { type: "text", properties: title(["bold", [["b"], ["h", "red_background"]]], ["site", [["a", "https://a.com"]]], ["bad", [["a", "javascript:alert(1)"]]]) }
    );
    expect([done.props, open.props]).toEqual([{ checked: true }, { checked: false }]);
    expect(text.content).toEqual([
      { type: "text", text: "bold", styles: { bold: true, backgroundColor: "red" } },
      { type: "link", href: "https://a.com", content: [{ type: "text", text: "site", styles: {} }] },
      { type: "text", text: "bad", styles: {} },
    ]);
  });

  it("keeps table columns in order, with empty cells", () => {
    const [table] = read({
      type: "table",
      format: { table_block_column_order: ["y", "x"], table_block_column_header: true },
      kids: [{ type: "table_row", properties: { x: [["2"]], y: [["1"]] } }, { type: "table_row", properties: { x: [["4"]] } }],
    });
    const content = table.content as { headerRows: number; rows: { cells: { text: string }[][] }[] };
    expect(content.headerRows).toBe(1);
    expect(content.rows.map((r) => r.cells.map((c) => c[0]?.text ?? ""))).toEqual([["1", "2"], ["", "4"]]);
  });

  it("turns callouts into quotes, flattens columns and keeps embeds as links", () => {
    const blocks = read(
      { type: "callout", format: { page_icon: "💡" }, kids: [{ type: "text", properties: title(["Note"]) }] },
      { type: "column_list", kids: [{ type: "column", kids: [{ type: "text", properties: title(["L"]) }] }, { type: "column", kids: [{ type: "text", properties: title(["R"]) }] }] },
      { type: "video", properties: { source: [["https://youtu.be/x"]] } }
    );
    expect(blocks.map((b) => b.type)).toEqual(["quote", "paragraph", "paragraph", "paragraph"]);
    expect(JSON.stringify(blocks[0].content)).toContain("Note");
    expect(JSON.stringify(blocks[3].content)).toContain("https://youtu.be/x");
  });

  it("leaves a named place for files Notion keeps to itself", () => {
    const [image, note] = read({ type: "image", properties: { title: [["logo.png"]], source: [["attachment:1:logo.png"]] } });
    expect(image).toMatchObject({ type: "image", props: { name: "logo.png", url: "" } });
    expect(JSON.stringify(note)).toContain("Still in Notion: logo.png");
  });

  it("reads a dragged selection, survives loops, and gives up on anything else", () => {
    const { blocks } = copied({ type: "text", properties: title(["x"]) });
    expect(notionToBlocks(JSON.stringify({ blockSelection: { blocks } }))).toHaveLength(1);
    const loop = { blocks: [{ blockId: "a", blockSubtree: { block: { a: { value: { type: "toggle", content: ["a"] } } } } }] };
    expect(notionToBlocks(JSON.stringify(loop))).toHaveLength(1);
    for (const bad of ["", "nope", "[]", "{}", '{"blocks":[{"blockId":"a"}]}']) expect(notionToBlocks(bad)).toBeNull();
  });
});
