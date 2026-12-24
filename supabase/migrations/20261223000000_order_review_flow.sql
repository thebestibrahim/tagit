-- One order flow: review, payment, production, shipping.
-- MUST be applied to staging and production BEFORE the code that goes with it.

-- Replace whatever status check exists. Older databases only allow
-- pending/generated/written/shipped, which silently rejects the billing statuses.
DO $$
DECLARE c RECORD;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'public.tag_batches'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE public.tag_batches DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;

ALTER TABLE public.tag_batches
  ADD CONSTRAINT tag_batches_status_check CHECK (status IN (
    'pending', 'awaiting_payment', 'processing', 'generated',
    'written', 'shipped', 'declined', 'cancelled'
  ));

ALTER TABLE public.tag_batches
  ADD COLUMN IF NOT EXISTS reviewed_at  TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS closed_at    TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS close_reason TEXT;

-- Orders are created by the server only. This older policy let a signed-in
-- brand insert its own row directly, with any status, including a paid one.
DROP POLICY IF EXISTS "company_insert_batch_request" ON public.tag_batches;
