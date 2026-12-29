-- Taking product photos on a phone while filling in the form on a laptop.
-- The laptop opens a handoff and shows its link as a QR code. The phone sends
-- photos to a private bucket, the laptop collects them, and they are deleted.
-- Only the server touches these tables: the link itself is the phone's key, and
-- just its hash is stored.
CREATE TABLE IF NOT EXISTS photo_handoffs (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id     UUID NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  token_hash     TEXT NOT NULL UNIQUE,
  wanted         JSONB NOT NULL,
  laptop_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  phone_seen_at  TIMESTAMPTZ,
  expires_at     TIMESTAMPTZ NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_photo_handoffs_expires ON photo_handoffs (expires_at);

CREATE TABLE IF NOT EXISTS photo_handoff_items (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  handoff_id UUID NOT NULL REFERENCES photo_handoffs(id) ON DELETE CASCADE,
  target     TEXT NOT NULL,
  path       TEXT NOT NULL,
  status     TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent', 'placed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_photo_handoff_items_handoff ON photo_handoff_items (handoff_id, created_at);

ALTER TABLE photo_handoffs ENABLE ROW LEVEL SECURITY;
ALTER TABLE photo_handoff_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON photo_handoffs, photo_handoff_items FROM anon, authenticated;
GRANT ALL ON photo_handoffs, photo_handoff_items TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('photo-handoff', 'photo-handoff', false, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET public = false, file_size_limit = 5242880, allowed_mime_types = EXCLUDED.allowed_mime_types;
