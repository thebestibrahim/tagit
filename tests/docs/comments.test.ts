import { describe, expect, it } from "vitest";
import { mentions, recipients } from "@/lib/docs/comments";

const people = ["daniel@tagitlux.com", "daniel.ade@tagitlux.com", "info@tagitlux.com"];

describe("mentions", () => {
  it("matches whole names, with punctuation or a full address", () => {
    expect(mentions("ask @daniel.", people)).toEqual(["daniel@tagitlux.com"]);
    expect(mentions("@daniel.ade and (@INFO)", people)).toEqual(["daniel.ade@tagitlux.com", "info@tagitlux.com"]);
    expect(mentions("@daniel@tagitlux.com", people)).toEqual(["daniel@tagitlux.com"]);
  });
  it("ignores ordinary email addresses and strangers", () => {
    expect(mentions("write to x@info or @nobody or @dan", people)).toEqual([]);
  });
});

it("emails the owner, the thread and mentions once each, never the author", () => {
  expect(recipients({ author: "a", owner: "o", thread: ["a", "b", "o"], mentioned: ["b", "c"] })).toEqual(["o", "b", "c"]);
  expect(recipients({ author: "o", owner: "o", thread: [], mentioned: ["o"] })).toEqual([]);
});
