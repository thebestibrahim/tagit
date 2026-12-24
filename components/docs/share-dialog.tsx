"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { nameFromEmail, type DocFull } from "@/lib/docs/shared";
import { fail, useDocs } from "./shell";

type Act = (body: Record<string, unknown>) => Promise<{ doc: DocFull; isNew?: boolean; emailed?: boolean }>;

export function ShareDialog({
  doc,
  act,
  copy,
  link,
  onClose,
}: {
  doc: DocFull;
  act: Act;
  copy: (text: string) => void;
  link: string;
  onClose: () => void;
}) {
  const { base } = useDocs();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("edit");
  const [busy, setBusy] = useState(false);
  const owner = doc.role === "owner";
  const publicUrl = doc.share_token && `${window.location.origin}${base}/s/${doc.share_token}`;

  async function run(body: Record<string, unknown>) {
    setBusy(true);
    try {
      return await act(body);
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="td-dialog td-share">
        <DialogTitle>Share</DialogTitle>

        {owner && (
          <form
            className="td-row"
            onSubmit={async (e) => {
              e.preventDefault();
              const res = await run({ action: "invite", email, role });
              if (!res) return;
              setEmail("");
              if (res.isNew && res.emailed) toast.success("Invite sent");
              else if (res.isNew) toast.warning("They have access, but the email did not send. Copy the link to them.");
              else toast.success("Access updated");
            }}
          >
            <input
              className="td-input"
              type="email"
              required
              aria-label="Teammate’s email"
              placeholder="name@tagitlux.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <select className="td-input td-select" aria-label="Access" value={role} onChange={(e) => setRole(e.target.value)}>
              <option value="edit">Can edit</option>
              <option value="view">Can view</option>
            </select>
            <button className="td-btn td-primary" disabled={busy}>
              Invite
            </button>
          </form>
        )}

        <ul className="td-people">
          <li>
            <span className="td-ellipsis">
              {nameFromEmail(doc.owner_email)} <small>{doc.owner_email}</small>
            </span>
            <span>Owner</span>
          </li>
          {doc.members.map((m) => (
            <li key={m.email}>
              <span className="td-ellipsis">
                {nameFromEmail(m.email)} <small>{m.email}</small>
              </span>
              {owner ? (
                <select
                  className="td-input td-select"
                  aria-label={`Access for ${m.email}`}
                  disabled={busy}
                  value={m.role}
                  onChange={(e) =>
                    run(e.target.value === "none" ? { action: "uninvite", email: m.email } : { action: "invite", email: m.email, role: e.target.value })
                  }
                >
                  <option value="edit">Can edit</option>
                  <option value="view">Can view</option>
                  <option value="none">Remove</option>
                </select>
              ) : (
                <span>{m.role === "edit" ? "Can edit" : "Can view"}</span>
              )}
            </li>
          ))}
          <li>
            <span>
              Everyone at Tagit <small>Anyone who signs in with a @tagitlux.com email</small>
            </span>
            {owner ? (
              <select
                className="td-input td-select"
                aria-label="Access for everyone at Tagit"
                disabled={busy}
                value={doc.team_role ?? "none"}
                onChange={(e) => run({ action: "team", role: e.target.value === "none" ? null : e.target.value })}
              >
                <option value="none">No access</option>
                <option value="view">Can view</option>
                <option value="edit">Can edit</option>
              </select>
            ) : (
              <span>{doc.team_role ? (doc.team_role === "edit" ? "Can edit" : "Can view") : "No access"}</span>
            )}
          </li>
        </ul>

        {owner && (
          <div className="td-public-box">
            <label className="td-row td-between">
              <span>
                <strong>Public link</strong>
                <small>Anyone with the link can read this, including people outside Tagit.</small>
              </span>
              <input type="checkbox" role="switch" disabled={busy} checked={!!doc.share_token} onChange={(e) => run({ action: "link", on: e.target.checked })} />
            </label>
            {publicUrl && (
              <div className="td-row">
                <input className="td-input" readOnly aria-label="Public link" value={publicUrl} onFocus={(e) => e.target.select()} />
                <button className="td-btn" onClick={() => copy(publicUrl)}>
                  Copy
                </button>
              </div>
            )}
          </div>
        )}
        <button className="td-link" onClick={() => copy(link)}>
          Copy link for teammates
        </button>
        {!owner && <p className="td-hint">Only the owner can change who has access.</p>}
      </DialogContent>
    </Dialog>
  );
}
