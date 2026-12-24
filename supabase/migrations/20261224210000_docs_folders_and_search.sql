-- Folders get a colour and an icon, and search gets better at finding things:
-- words match in any order, title matches come first, and a search can be kept
-- to one folder.
ALTER TABLE docs_folders ADD COLUMN IF NOT EXISTS icon TEXT;
ALTER TABLE docs_folders ADD COLUMN IF NOT EXISTS color TEXT;

-- Replaced rather than overloaded, so there is only ever one docs_list. The new
-- argument has a default, so code calling it the old way keeps working.
DROP FUNCTION IF EXISTS docs_list(TEXT, TEXT, BOOLEAN);
CREATE OR REPLACE FUNCTION docs_list(p_email TEXT, p_query TEXT DEFAULT NULL, p_trashed BOOLEAN DEFAULT false, p_folder UUID DEFAULT NULL)
RETURNS TABLE (id UUID, title TEXT, icon TEXT, owner_email TEXT, team_role TEXT, folder_id UUID,
               role TEXT, updated_at TIMESTAMPTZ, updated_by TEXT, trashed_at TIMESTAMPTZ, snippet TEXT)
LANGUAGE sql STABLE SET search_path = public AS $$
  WITH q AS (
    SELECT lower(btrim(p_query)) AS phrase,
           regexp_split_to_array(lower(btrim(p_query)), '\s+') AS words
  )
  SELECT d.id, d.title, d.icon, d.owner_email, d.team_role, d.folder_id,
         docs_role(d.id, p_email), d.updated_at, d.updated_by, d.trashed_at,
         CASE WHEN p_query IS NULL THEN left(d.content_text, 160)
              ELSE substr(d.content_text, greatest(1, coalesce(
                nullif(strpos(lower(d.content_text), q.phrase), 0),
                (SELECT min(nullif(strpos(lower(d.content_text), w), 0)) FROM unnest(q.words) w), 1) - 40), 140) END
  FROM docs_documents d CROSS JOIN q
  WHERE (CASE WHEN p_trashed THEN d.trashed_at IS NOT NULL AND d.owner_email = p_email
              ELSE d.trashed_at IS NULL END)
    AND (p_folder IS NULL OR d.folder_id = p_folder)
    AND docs_role(d.id, p_email) IS NOT NULL
    AND (p_query IS NULL OR NOT EXISTS (
      SELECT 1 FROM unnest(q.words) w
      WHERE strpos(lower(d.title), w) = 0 AND strpos(lower(d.content_text), w) = 0))
  ORDER BY CASE WHEN p_query IS NULL THEN 0
                WHEN strpos(lower(d.title), q.phrase) = 1 THEN 0
                WHEN strpos(lower(d.title), q.phrase) > 0 THEN 1
                WHEN NOT EXISTS (SELECT 1 FROM unnest(q.words) w WHERE strpos(lower(d.title), w) = 0) THEN 2
                WHEN strpos(lower(d.content_text), q.phrase) > 0 THEN 3
                ELSE 4 END,
           d.updated_at DESC
  LIMIT CASE WHEN p_query IS NULL THEN 1000 ELSE 40 END
$$;
REVOKE ALL ON FUNCTION docs_list(TEXT, TEXT, BOOLEAN, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION docs_list(TEXT, TEXT, BOOLEAN, UUID) TO service_role;
