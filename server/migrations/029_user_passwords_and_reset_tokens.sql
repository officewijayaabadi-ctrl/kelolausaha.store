ALTER TABLE users
  ADD COLUMN IF NOT EXISTS password_hash TEXT;

UPDATE users
SET permissions = permissions || '["userManage"]'::jsonb
WHERE role = 'ADMIN'
  AND NOT permissions @> '["userManage"]'::jsonb;

CREATE TABLE IF NOT EXISTS password_reset_challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_reset_challenges_email_created_idx
  ON password_reset_challenges (email, created_at DESC);
