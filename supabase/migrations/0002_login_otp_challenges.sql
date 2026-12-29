-- ============================================================================
-- MIGRATION: 0002_login_otp_challenges.sql
-- PROJECT  : Sewangi QR (QR-Wanci v2.0) — 2FA Email OTP 4-Digit Login Layer
-- SECURITY : Server-only table (RLS enabled, REVOKE ALL from anon/authenticated)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.login_otp_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL CHECK (char_length(code_hash) = 64),
  attempt_count smallint NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
  max_attempts smallint NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 10),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_login_otp_user_created
  ON public.login_otp_challenges (user_id, created_at DESC);

ALTER TABLE public.login_otp_challenges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.login_otp_challenges FROM anon, authenticated;
