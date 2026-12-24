import type { DocUser } from "./shared";

export type DocComment = {
  id: string;
  parent_id: string | null;
  block_id: string | null;
  quote: string | null;
  body: string;
  author: DocUser;
  resolved_at: string | null;
  created_at: string;
};

/** Addresses named with @ in a comment: "@daniel" or "@daniel@tagitlux.com". */
export function mentions(body: string, people: string[]): string[] {
  const names = new Set(
    [...body.matchAll(/(?:^|[\s(])@([a-z0-9][a-z0-9._-]*)/gi)].map((m) => m[1].toLowerCase().replace(/[.\-_]+$/, ""))
  );
  return people.filter((email) => names.has(email.split("@")[0]));
}

/** Who gets an email: the owner, everyone in the thread, anyone mentioned. Never the author. */
export function recipients(input: { author: string; owner: string; thread: string[]; mentioned: string[] }): string[] {
  const all = new Set([input.owner, ...input.thread, ...input.mentioned]);
  all.delete(input.author);
  return [...all];
}
