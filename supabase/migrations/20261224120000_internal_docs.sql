-- Tagit Docs: the internal documents tool (docs.tagitlux.com).
--
-- Isolation: these tables hold company-private writing in the same database as
-- brand data, so no browser session may ever reach them. RLS is on with NO
-- policies and table/function privileges are revoked from anon + authenticated.
-- Only the server (service_role) reads or writes, after checking the docs
-- session. Docs sign-in is its own session table, not Supabase Auth, so a brand
-- account can never become a docs account.

CREATE TABLE IF NOT EXISTS docs_users (
  email        TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS docs_login_codes (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email      TEXT NOT NULL,
  code_hash  TEXT NOT NULL,
  attempts   INT NOT NULL DEFAULT 0,
  used_at    TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_docs_login_codes_email ON docs_login_codes (email, created_at DESC);

CREATE TABLE IF NOT EXISTS docs_sessions (
  token_hash TEXT PRIMARY KEY,
  email      TEXT NOT NULL REFERENCES docs_users(email) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS docs_folders (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name        TEXT NOT NULL,
  scope       TEXT NOT NULL CHECK (scope IN ('private', 'team')),
  owner_email TEXT NOT NULL REFERENCES docs_users(email),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS docs_documents (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title        TEXT NOT NULL DEFAULT '',
  icon         TEXT,
  content      JSONB NOT NULL DEFAULT '[]'::jsonb,
  content_text TEXT NOT NULL DEFAULT '',
  owner_email  TEXT NOT NULL REFERENCES docs_users(email),
  team_role    TEXT CHECK (team_role IN ('view', 'edit')), -- NULL = not shared with the team
  folder_id    UUID REFERENCES docs_folders(id) ON DELETE SET NULL,
  share_token  TEXT UNIQUE,                                -- NULL = no public link
  version      INT NOT NULL DEFAULT 1,
  trashed_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_docs_documents_owner ON docs_documents (owner_email);

CREATE TABLE IF NOT EXISTS docs_members (
  document_id UUID NOT NULL REFERENCES docs_documents(id) ON DELETE CASCADE,
  email       TEXT NOT NULL,
  role        TEXT NOT NULL CHECK (role IN ('view', 'edit')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (document_id, email)
);
CREATE INDEX IF NOT EXISTS idx_docs_members_email ON docs_members (email);

CREATE TABLE IF NOT EXISTS docs_versions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES docs_documents(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  content     JSONB NOT NULL,
  saved_by    TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_docs_versions_doc ON docs_versions (document_id, created_at DESC);

CREATE TABLE IF NOT EXISTS docs_files (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES docs_documents(id) ON DELETE CASCADE,
  path        TEXT NOT NULL,
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_docs_files_doc ON docs_files (document_id);
CREATE INDEX IF NOT EXISTS idx_docs_files_path ON docs_files (path);

-- ── The one access rule ─────────────────────────────────────────────────────
-- 'owner' | 'edit' | 'view' | NULL. Everything else asks this function.
CREATE OR REPLACE FUNCTION docs_role(p_doc UUID, p_email TEXT) RETURNS TEXT
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT CASE
    WHEN d.owner_email = p_email THEN 'owner'
    WHEN d.trashed_at IS NOT NULL THEN NULL
    WHEN d.team_role = 'edit' OR m.role = 'edit' THEN 'edit'
    WHEN d.team_role = 'view' OR m.role = 'view' THEN 'view'
  END
  FROM docs_documents d
  LEFT JOIN docs_members m ON m.document_id = d.id AND m.email = p_email
  WHERE d.id = p_doc
$$;

-- Everything a person can see, without bodies. p_query searches title + text.
CREATE OR REPLACE FUNCTION docs_list(p_email TEXT, p_query TEXT DEFAULT NULL, p_trashed BOOLEAN DEFAULT false)
RETURNS TABLE (id UUID, title TEXT, icon TEXT, owner_email TEXT, team_role TEXT, folder_id UUID,
               role TEXT, updated_at TIMESTAMPTZ, updated_by TEXT, trashed_at TIMESTAMPTZ, snippet TEXT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT d.id, d.title, d.icon, d.owner_email, d.team_role, d.folder_id,
         docs_role(d.id, p_email), d.updated_at, d.updated_by, d.trashed_at,
         CASE WHEN p_query IS NULL THEN NULL
              ELSE substr(d.content_text, greatest(1, strpos(lower(d.content_text), lower(p_query)) - 40), 140) END
  FROM docs_documents d
  WHERE (CASE WHEN p_trashed THEN d.trashed_at IS NOT NULL AND d.owner_email = p_email
              ELSE d.trashed_at IS NULL END)
    AND docs_role(d.id, p_email) IS NOT NULL
    AND (p_query IS NULL
         OR strpos(lower(d.title), lower(p_query)) > 0
         OR strpos(lower(d.content_text), lower(p_query)) > 0)
  ORDER BY d.updated_at DESC
  LIMIT CASE WHEN p_query IS NULL THEN 1000 ELSE 40 END
$$;

-- Save with a version check, so nobody silently overwrites someone else.
-- Keeps a snapshot of the outgoing text at most every 10 minutes, and always
-- when p_force replaces another person's version. Last 50 snapshots are kept.
CREATE OR REPLACE FUNCTION docs_save(p_doc UUID, p_email TEXT, p_base INT, p_title TEXT, p_icon TEXT,
                                     p_content JSONB, p_text TEXT, p_force BOOLEAN DEFAULT false)
RETURNS JSONB LANGUAGE plpgsql SET search_path = public AS $$
DECLARE d docs_documents; r TEXT;
BEGIN
  SELECT * INTO d FROM docs_documents WHERE id = p_doc FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  r := docs_role(p_doc, p_email);
  IF r IS NULL THEN RETURN jsonb_build_object('status', 'not_found'); END IF;
  IF r = 'view' OR d.trashed_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'forbidden'); END IF;
  IF d.version <> p_base AND NOT p_force THEN
    RETURN jsonb_build_object('status', 'conflict', 'version', d.version, 'updated_by', d.updated_by);
  END IF;

  IF d.content <> '[]'::jsonb AND d.content IS DISTINCT FROM p_content AND (
       p_force OR d.updated_by <> p_email OR NOT EXISTS (
         SELECT 1 FROM docs_versions v
         WHERE v.document_id = p_doc AND v.created_at > now() - interval '10 minutes')) THEN
    INSERT INTO docs_versions (document_id, title, content, saved_by)
      VALUES (p_doc, d.title, d.content, d.updated_by);
    DELETE FROM docs_versions WHERE id IN (
      SELECT v.id FROM docs_versions v WHERE v.document_id = p_doc
      ORDER BY v.created_at DESC OFFSET 50);
  END IF;

  UPDATE docs_documents SET title = p_title, icon = p_icon, content = p_content, content_text = p_text,
    version = d.version + 1, updated_at = now(), updated_by = p_email WHERE id = p_doc;
  RETURN jsonb_build_object('status', 'ok', 'version', d.version + 1);
END $$;

-- Checks a sign-in code. Row-locked so parallel guesses cannot dodge the
-- five-attempt cap; a code works once.
CREATE OR REPLACE FUNCTION docs_verify_code(p_email TEXT, p_hash TEXT) RETURNS BOOLEAN
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE c docs_login_codes;
BEGIN
  SELECT * INTO c FROM docs_login_codes
    WHERE email = p_email AND used_at IS NULL AND expires_at > now()
    ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR c.attempts >= 5 THEN RETURN false; END IF;
  IF c.code_hash = p_hash THEN
    UPDATE docs_login_codes SET used_at = now() WHERE email = p_email AND used_at IS NULL;
    RETURN true;
  END IF;
  UPDATE docs_login_codes SET attempts = attempts + 1 WHERE id = c.id;
  RETURN false;
END $$;

-- ── Lock it down ────────────────────────────────────────────────────────────
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['docs_users','docs_login_codes','docs_sessions','docs_folders',
                           'docs_documents','docs_members','docs_versions','docs_files'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon, authenticated', t);
    EXECUTE format('GRANT ALL ON %I TO service_role', t);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION docs_role(UUID, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION docs_list(TEXT, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION docs_save(UUID, TEXT, INT, TEXT, TEXT, JSONB, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION docs_verify_code(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION docs_role(UUID, TEXT), docs_list(TEXT, TEXT, BOOLEAN),
  docs_save(UUID, TEXT, INT, TEXT, TEXT, JSONB, TEXT, BOOLEAN), docs_verify_code(TEXT, TEXT) TO service_role;

-- Private bucket: files are only reachable through /api/docs/files/[id].
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('docs-files', 'docs-files', false, 26214400)
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 26214400;
