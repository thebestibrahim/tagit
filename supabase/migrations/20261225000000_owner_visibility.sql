-- Owners choose whether the public scan page shows their name.
--
-- name_public = TRUE  -> scan page shows owner_name
-- name_public = FALSE -> scan page says "Private owner"
-- Certificates always carry the legal name, whatever this says.
--
-- People already on the record were shown publicly, so they stay that way.
-- Everyone new is private unless they choose otherwise.
-- Safe to re-run, and safe to apply before the app that uses it is deployed.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'ownership_records' AND column_name = 'name_public') THEN
    ALTER TABLE ownership_records ADD COLUMN name_public BOOLEAN NOT NULL DEFAULT TRUE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'ownership_claims' AND column_name = 'name_public') THEN
    ALTER TABLE ownership_claims ADD COLUMN name_public BOOLEAN NOT NULL DEFAULT TRUE;
  END IF;
END $$;

ALTER TABLE ownership_records ALTER COLUMN name_public SET DEFAULT FALSE;
ALTER TABLE ownership_claims  ALTER COLUMN name_public SET DEFAULT FALSE;

-- ── confirm_claim: carries the claimant's choice onto the record ────────────
CREATE OR REPLACE FUNCTION confirm_claim(p_claim_id UUID, p_reviewed_by UUID DEFAULT NULL)
RETURNS TABLE (ownership_record_id UUID, tag_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_claim    ownership_claims%ROWTYPE;
  v_owner_id UUID;
  v_pid      UUID;
BEGIN
  SELECT * INTO v_claim FROM ownership_claims WHERE id = p_claim_id FOR UPDATE;
  IF NOT FOUND OR v_claim.status <> 'pending' THEN
    RETURN;  -- idempotent: already reviewed / does not exist
  END IF;

  INSERT INTO ownership_records (tag_id, owner_name, owner_email, acquisition_type, acquired_at, is_current, name_public)
  VALUES (v_claim.tag_id, v_claim.claimant_name, v_claim.claimant_email, 'origin', NOW(), TRUE, v_claim.name_public)
  RETURNING id INTO v_owner_id;

  -- Propagate `owned` across the whole product group (all sibling tags).
  SELECT product_id INTO v_pid FROM tags WHERE id = v_claim.tag_id;
  IF v_pid IS NOT NULL THEN
    UPDATE tags SET status = 'owned', activated_at = NOW() WHERE product_id = v_pid;
  ELSE
    UPDATE tags SET status = 'owned', activated_at = NOW() WHERE id = v_claim.tag_id;
  END IF;

  UPDATE ownership_claims
     SET status = 'approved', reviewed_at = NOW(), reviewed_by = p_reviewed_by
   WHERE id = p_claim_id;

  RETURN QUERY SELECT v_owner_id, v_claim.tag_id;
END;
$$;

-- ── complete_transfer: the recipient confirms their name and their choice ───
-- Dropped first: adding arguments would otherwise create a second overload and
-- make the one-argument call ambiguous. That call still works, via defaults.
DROP FUNCTION IF EXISTS complete_transfer(UUID);

CREATE OR REPLACE FUNCTION complete_transfer(
  p_transfer_id UUID,
  p_to_name     TEXT DEFAULT NULL,
  p_name_public BOOLEAN DEFAULT FALSE
)
RETURNS TABLE (new_owner_id UUID, old_owner_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_t    transfer_requests%ROWTYPE;
  v_new  UUID;
  v_pid  UUID;
  v_name TEXT;
BEGIN
  SELECT * INTO v_t FROM transfer_requests WHERE id = p_transfer_id FOR UPDATE;
  IF NOT FOUND OR v_t.status <> 'awaiting_acceptance' THEN
    RETURN;  -- idempotent
  END IF;

  v_name := COALESCE(NULLIF(BTRIM(p_to_name), ''), v_t.to_name);

  UPDATE ownership_records
     SET is_current = FALSE, ended_at = NOW()
   WHERE id = v_t.from_owner_id;

  INSERT INTO ownership_records
    (tag_id, owner_name, owner_email, acquisition_type, acquired_from_id, sale_price, currency, acquired_at, is_current, name_public)
  VALUES
    (v_t.tag_id, v_name, v_t.to_email, 'transfer', v_t.from_owner_id,
     v_t.sale_price, COALESCE(v_t.currency, 'NGN'), NOW(), TRUE, COALESCE(p_name_public, FALSE))
  RETURNING id INTO v_new;

  -- Propagate `transferred` across the whole product group.
  SELECT product_id INTO v_pid FROM tags WHERE id = v_t.tag_id;
  IF v_pid IS NOT NULL THEN
    UPDATE tags SET status = 'transferred' WHERE product_id = v_pid;
  ELSE
    UPDATE tags SET status = 'transferred' WHERE id = v_t.tag_id;
  END IF;

  UPDATE transfer_requests
     SET status = 'completed', completed_at = NOW(), to_name = v_name
   WHERE id = p_transfer_id;

  RETURN QUERY SELECT v_new, v_t.from_owner_id;
END;
$$;

-- Both run as the definer and were callable with the public anon key. The
-- server only ever calls them with the service role.
REVOKE ALL ON FUNCTION confirm_claim(UUID, UUID) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION complete_transfer(UUID, TEXT, BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION confirm_claim(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION complete_transfer(UUID, TEXT, BOOLEAN) TO service_role;

NOTIFY pgrst, 'reload schema';
