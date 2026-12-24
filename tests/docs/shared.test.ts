import { describe, expect, it } from "vitest";
import { cleanContent, contentText, greetingName, isDocsHost, nameFromEmail, remapFiles, teamEmail, withShareToken } from "@/lib/docs/shared";
import { TEMPLATES } from "@/lib/docs/templates";

describe("teamEmail", () => {
  it("accepts and normalises real team addresses", () => {
    expect(teamEmail(" Daniel@TagitLux.com ")).toBe("daniel@tagitlux.com");
    expect(teamEmail("daniel.ade@tagitlux.com")).toBe("daniel.ade@tagitlux.com");
  });
  it.each([
    "daniel@gmail.com",
    "daniel@tagitlux.com.evil.com",
    "daniel@eviltagitlux.com",
    "daniel@staging.tagitlux.com",
    "a@evil.com,b@tagitlux.com",
    "a@evil.com\n@tagitlux.com",
    "x <a@evil.com>@tagitlux.com",
    "@tagitlux.com",
    "",
    null,
    { email: "daniel@tagitlux.com" },
  ])("rejects %j", (v) => expect(teamEmail(v)).toBeNull());
});

describe("cleanContent", () => {
  it("drops executable URLs and keeps ordinary ones", () => {
    const out = cleanContent([
      { type: "paragraph", content: [{ type: "link", href: "javascript:alert(1)" }, { type: "link", href: "https://a.co" }] },
      { type: "image", props: { url: " data:text/html,x" } },
      { type: "image", props: { url: "/api/docs/files/1" } },
      { type: "file", props: { url: "//evil.com/x" } },
    ]) as never as { content: { href: string }[]; props: { url: string } }[];
    expect(out[0].content.map((c) => c.href)).toEqual(["", "https://a.co"]);
    expect(out.slice(1).map((b) => b.props.url)).toEqual(["", "/api/docs/files/1", ""]);
  });
});

describe("contentText", () => {
  it("finds text in nested blocks, tables and file names", () => {
    const text = contentText([
      { id: "1", type: "paragraph", content: [{ type: "text", text: "Hello" }], children: [{ id: "2", type: "paragraph", content: [{ type: "text", text: "nested" }] }] },
      { id: "3", type: "table", content: { type: "tableContent", rows: [{ cells: [{ type: "tableCell", content: [{ type: "text", text: "cell" }] }] }] } },
      { id: "4", type: "file", props: { name: "report.pdf" } },
    ]);
    for (const word of ["Hello", "nested", "cell", "report.pdf"]) expect(text).toContain(word);
  });
});

it("indexes every template, so a new page is searchable at once", () => {
  for (const t of TEMPLATES) expect(contentText(t.content).length).toBeGreaterThan(60);
  expect(contentText(TEMPLATES[0].content)).toContain("How much we trust it");
});

describe("file links", () => {
  const id = "11111111-1111-4111-8111-111111111111";
  const doc = [{ type: "image", props: { url: `/api/docs/files/${id}` } }];
  it("remaps on duplicate", () => expect(JSON.stringify(remapFiles(doc, new Map([[id, "new"]])))).toContain("/files/new"));
  it("carries the share token", () => expect(JSON.stringify(withShareToken(doc, "tok"))).toContain(`${id}?s=tok`));
});

it("names people and recognises the docs host", () => {
  expect(nameFromEmail("daniel.ade@tagitlux.com")).toBe("Daniel Ade");
  expect(isDocsHost("docs.tagitlux.com")).toBe(true);
  expect(isDocsHost("docs.tagitlux.com.evil.com")).toBe(false);
});

it("templates have unique ids and no em or en dashes", () => {
  expect(new Set(TEMPLATES.map((t) => t.id)).size).toBe(TEMPLATES.length);
  expect(JSON.stringify(TEMPLATES)).not.toMatch(/[–—]/);
});

it("greets people by name but not shared inboxes", () => {
  expect(greetingName({ email: "daniel@tagitlux.com", name: "Daniel Ade" })).toBe("Daniel");
  expect(greetingName({ email: "info@tagitlux.com", name: "Info" })).toBe("");
  expect(greetingName({ email: "info@tagitlux.com", name: "Fawaz Ibrahim" })).toBe("Fawaz");
});
