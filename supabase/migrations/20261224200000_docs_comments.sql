-- Comments on Tagit Docs. Kept outside the document body, so commenting never
-- edits it and people with view access can take part. A comment remembers the
-- block and the words it was about; a page comment has neither.
CREATE TABLE IF NOT EXISTS docs_comments (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id  UUID NOT NULL REFERENCES docs_documents(id) ON DELETE CASCADE,
  parent_id    UUID REFERENCES docs_comments(id) ON DELETE CASCADE,
  block_id     TEXT,
  quote        TEXT,
  body         TEXT NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  author_email TEXT NOT NULL REFERENCES docs_users(email),
  resolved_at  TIMESTAMPTZ,
  resolved_by  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_docs_comments_doc ON docs_comments (document_id, created_at);

ALTER TABLE docs_comments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON docs_comments FROM anon, authenticated;
GRANT ALL ON docs_comments TO service_role;
