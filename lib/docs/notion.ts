// Reads the block data Notion puts on the clipboard next to its HTML. The HTML
// drops what most blocks are (a toggle becomes a bullet, a callout becomes
// text), so this is the version worth keeping. The format is Notion's own and
// undocumented: every field is checked, and null means "use the HTML instead".

type Obj = Record<string, unknown>;
type Styles = Record<string, string | boolean>;
type Text = { type: "text"; text: string; styles: Styles };
type Inline = Text | { type: "link"; href: string; content: Text[] };
export type PastedBlock = { type: string; props?: Obj; content?: unknown; children?: PastedBlock[] };
type Rec = { id: string; type: string; props: Obj; format: Obj; content: string[] };

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown) => (typeof v === "string" ? v : "");
/** The text of a Notion property, without formatting. */
const plain = (v: unknown) => list(v).map((seg) => str(list(seg)[0])).join("");
const pageUrl = (id: string) => `https://www.notion.so/${id.replace(/-/g, "")}`;

const COLORS = new Set(["gray", "brown", "red", "orange", "yellow", "green", "blue", "purple", "pink"]);
function color(v: unknown): Obj {
  const [, name, bg] = /^([a-z]+)(_background)?$/.exec(str(v)) ?? [];
  const known = name === "teal" ? "green" : name;
  return COLORS.has(known) ? { [bg ? "backgroundColor" : "textColor"]: known } : {};
}

const MARKS: Record<string, string> = { b: "bold", i: "italic", _: "underline", s: "strike", c: "code" };

function richText(v: unknown): Inline[] {
  return list(v).flatMap((seg): Inline[] => {
    const [raw, marks] = list(seg);
    let text = str(raw);
    let href = "";
    const styles: Styles = {};
    for (const mark of list(marks)) {
      const [code, value] = list(mark);
      if (MARKS[str(code)]) styles[MARKS[str(code)]] = true;
      else if (code === "h") Object.assign(styles, color(value));
      else if (code === "a") href = str(value).startsWith("/") ? `https://www.notion.so${value}` : str(value);
      else if (code === "e" && str(value)) {
        text = str(value);
        styles.code = true;
      } else if (code === "d") text = [obj(value).start_date, obj(value).end_date].filter(Boolean).map(str).join(" to ") || text;
      // "‣" stands for a name Notion does not include in the copy.
      else if (code === "p" && text === "‣") {
        text = "Notion page";
        href = pageUrl(str(value));
      } else if (code === "u" && text === "‣") text = "@someone";
    }
    if (!text) return [];
    const part: Text = { type: "text", text, styles };
    return /^(https?:|mailto:|tel:)/i.test(href) ? [{ type: "link", href, content: [part] }] : [part];
  });
}

const link = (href: string, label: string): PastedBlock => ({
  type: "paragraph",
  content: [{ type: "link", href, content: [{ type: "text", text: label || href, styles: {} }] }],
});

const HEADINGS: Record<string, number> = { header: 1, sub_header: 2, sub_sub_header: 3, header_4: 4 };
const TEXTS: Record<string, string> = { text: "paragraph", bulleted_list: "bulletListItem", toggle: "toggleListItem", quote: "quote" };
const EMPTY = new Set(["table_of_contents", "breadcrumb"]);

export function notionToBlocks(json: string): PastedBlock[] | null {
  let data: Obj;
  try {
    data = obj(JSON.parse(json));
  } catch {
    return null;
  }
  // A selection dragged across text keeps the same records one level down.
  const roots = list(data.blocks ?? obj(data.blockSelection).blocks).map(obj);
  const records = new Map<string, Rec>();
  for (const root of roots) {
    for (const [id, entry] of Object.entries(obj(obj(root.blockSubtree).block))) {
      const v = obj(obj(entry).value);
      if (!str(v.type) || v.alive === false) continue;
      records.set(id, { id, type: str(v.type), props: obj(v.properties), format: obj(v.format), content: list(v.content).filter((c) => typeof c === "string") as string[] });
    }
  }
  if (!records.size) return null;

  const seen = new Set<string>();
  const many = (ids: string[], depth: number) => ids.flatMap((id) => one(id, depth));

  function one(id: string, depth: number): PastedBlock[] {
    if (seen.has(id) || depth > 60) return [];
    seen.add(id);
    const rec = records.get(id);
    if (!rec) return id ? [link(pageUrl(id), "Notion page or database")] : [];
    const { type, props, format } = rec;
    const content = richText(props.title);
    const tint = color(format.block_color);
    const kids = () => many(rec.content, depth + 1);

    if (HEADINGS[type])
      return [{ type: "heading", props: { ...tint, level: HEADINGS[type], ...(format.toggleable === true && { isToggleable: true }) }, content, children: kids() }];
    if (TEXTS[type]) return [{ type: TEXTS[type], props: tint, content, children: kids() }];

    switch (type) {
      case "numbered_list": {
        const start = Number(format.list_start_index);
        return [{ type: "numberedListItem", props: { ...tint, ...(start > 1 && { start }) }, content, children: kids() }];
      }
      case "to_do":
        return [{ type: "checkListItem", props: { ...tint, checked: plain(props.checked) === "Yes" }, content, children: kids() }];
      case "callout": {
        const children = kids();
        // Newer callouts keep their words in the first child.
        const promote = !content.length && children[0]?.type === "paragraph";
        const first = promote ? children.shift() : undefined;
        const words = first ? (first.content as Inline[]) : content;
        if (first?.children?.length) children.unshift(...first.children);
        const icon = str(format.page_icon);
        const lead: Inline[] = icon && !/[/:.]/.test(icon) ? [{ type: "text", text: `${icon} `, styles: {} }] : [];
        return [{ type: "quote", props: tint, content: [...lead, ...words], children }];
      }
      case "code": {
        const language = plain(props.language).toLowerCase();
        return [{ type: "codeBlock", props: { language: language === "plain text" ? "text" : language || "text" }, content: plain(props.title) }];
      }
      case "equation":
        return [{ type: "codeBlock", props: { language: "latex" }, content: plain(props.title) }];
      case "divider":
        return [{ type: "divider" }];
      case "table": {
        const columns = list(format.table_block_column_order).map(str);
        const rows = rec.content.flatMap((r) => (records.has(r) ? [{ cells: columns.map((c) => richText(records.get(r)!.props[c])) }] : []));
        if (!columns.length || !rows.length) return [];
        const headerRows = format.table_block_column_header === true ? 1 : undefined;
        const headerCols = format.table_block_row_header === true ? 1 : undefined;
        return [{ type: "table", content: { type: "tableContent", headerRows, headerCols, rows } }];
      }
      case "image":
      case "file":
      case "pdf": {
        const source = plain(props.source) || str(format.display_source);
        const name = plain(props.title) || (type === "image" ? "Picture" : "File");
        // Files kept in Notion need a Notion sign-in, so leave a place to add them, and say which.
        const url = /^https?:/i.test(source) && !/notion|amazonaws/i.test(source) ? source : "";
        if (type !== "image" && url) return [link(url, name)];
        const block: PastedBlock = { type: type === "image" ? "image" : "file", props: { name, url, caption: plain(props.caption) } };
        return url ? [block] : [block, { type: "paragraph", props: { textColor: "gray" }, content: [{ type: "text", text: `Still in Notion: ${name}`, styles: { italic: true } }] }];
      }
      case "page":
      case "collection_view_page":
      case "collection_view":
        return [link(pageUrl(id), [str(format.page_icon).replace(/^(https?:|\/|attachment:).*/, ""), plain(props.title) || "Notion page"].filter(Boolean).join(" "))];
      case "alias":
        return [link(pageUrl(str(obj(format.alias_pointer).id) || id), "Notion page")];
    }
    if (EMPTY.has(type)) return [];
    // Bookmarks, videos and embeds keep an address: a link is what survives anywhere.
    const address = [plain(props.link), plain(props.source)].find((u) => /^https?:/i.test(u));
    if (address) return [link(address, (props.link ? plain(props.title) : "") || str(format.link_title)), ...kids()];
    // Columns, tabs, synced blocks and anything new: keep the words and what is inside.
    return [...(content.length ? [{ type: "paragraph", content }] : []), ...kids()];
  }

  const blocks = many(roots.map((r) => str(r.blockId)), 0);
  return blocks.length ? blocks : null;
}
