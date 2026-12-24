-- The docs home page shows the opening lines of recent documents, so docs_list
-- now returns them when there is no search term. Signature is unchanged, and
-- CREATE OR REPLACE keeps the existing service_role-only grants.
CREATE OR REPLACE FUNCTION docs_list(p_email TEXT, p_query TEXT DEFAULT NULL, p_trashed BOOLEAN DEFAULT false)
RETURNS TABLE (id UUID, title TEXT, icon TEXT, owner_email TEXT, team_role TEXT, folder_id UUID,
               role TEXT, updated_at TIMESTAMPTZ, updated_by TEXT, trashed_at TIMESTAMPTZ, snippet TEXT)
LANGUAGE sql STABLE SET search_path = public AS $$
  SELECT d.id, d.title, d.icon, d.owner_email, d.team_role, d.folder_id,
         docs_role(d.id, p_email), d.updated_at, d.updated_by, d.trashed_at,
         CASE WHEN p_query IS NULL THEN left(d.content_text, 160)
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
