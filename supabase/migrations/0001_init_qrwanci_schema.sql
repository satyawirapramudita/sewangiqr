-- ============================================================================
-- MIGRATION: 0001_init_qrwanci_schema.sql
-- PROJECT  : QR-Wanci v2.0 (4-Role Mobile-First + Bendahara Lunas Toggle)
-- STANDARD : IEEE 1016 SDD v2.0 & Supabase PostgreSQL Best Practices
-- ============================================================================

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. Profil Anggota Tim KKN (3 Role Terautentikasi: ADMIN_PSDM, BENDAHARA, MEMBER)
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_.-]{3,32}$'),
  email text NOT NULL UNIQUE,
  full_name text NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 2 AND 120),
  division text NOT NULL DEFAULT 'Anggota' CHECK (char_length(trim(division)) BETWEEN 2 AND 60),
  role text NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('ADMIN_PSDM', 'BENDAHARA', 'MEMBER')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_profiles_updated_at
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. Pengaturan Organisasi & Default Fallback ROTG PSDM (Singleton id = 1)
CREATE TABLE IF NOT EXISTS public.org_settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  team_name text NOT NULL DEFAULT 'Tim KKN QR-Wanci',
  invite_code_hash text NULL,
  invite_enabled boolean NOT NULL DEFAULT true,
  default_rotg_enabled boolean NOT NULL DEFAULT true,
  default_grace_minutes integer NOT NULL DEFAULT 15 CHECK (default_grace_minutes BETWEEN 0 AND 120),
  default_interval_minutes integer NOT NULL DEFAULT 5 CHECK (default_interval_minutes BETWEEN 1 AND 60),
  default_penalty_per_interval integer NOT NULL DEFAULT 5000 CHECK (default_penalty_per_interval BETWEEN 0 AND 500000),
  default_max_penalty integer NOT NULL DEFAULT 20000 CHECK (default_max_penalty BETWEEN 0 AND 1000000),
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_org_settings_updated_at
BEFORE UPDATE ON public.org_settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.org_settings (
  id, team_name, invite_enabled, default_rotg_enabled,
  default_grace_minutes, default_interval_minutes,
  default_penalty_per_interval, default_max_penalty
) VALUES (1, 'Tim KKN QR-Wanci', true, true, 15, 5, 5000, 20000)
ON CONFLICT (id) DO NOTHING;

-- 3. Sesi Presensi Rapat (4-Tahap Manual Lifecycle)
CREATE TABLE IF NOT EXISTS public.attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  description text NULL,
  division_scope text NOT NULL DEFAULT 'UMUM' CHECK (char_length(trim(division_scope)) BETWEEN 2 AND 80),
  room_code varchar(6) NOT NULL CHECK (room_code ~ '^[A-Z0-9]{4,6}$'),
  room_slug text NOT NULL UNIQUE CHECK (room_slug ~ '^[a-z0-9-]{6,80}$'),
  status text NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED', 'EARLY_CHECKIN', 'ACTIVE', 'CLOSED')),
  scheduled_start_at timestamptz NOT NULL,
  early_checkin_opened_at timestamptz NULL,
  actual_start_at timestamptz NULL,
  closed_at timestamptz NULL,
  period_month char(7) NOT NULL CHECK (period_month ~ '^[0-9]{4}-[0-9]{2}$'),
  dues_billing_month char(7) NOT NULL CHECK (dues_billing_month ~ '^[0-9]{4}-[0-9]{2}$'),
  rotg_enabled boolean NOT NULL DEFAULT true,
  grace_minutes integer NOT NULL DEFAULT 15 CHECK (grace_minutes BETWEEN 0 AND 120),
  interval_minutes integer NOT NULL DEFAULT 5 CHECK (interval_minutes BETWEEN 1 AND 60),
  penalty_per_interval integer NOT NULL DEFAULT 5000 CHECK (penalty_per_interval BETWEEN 0 AND 500000),
  max_penalty integer NOT NULL DEFAULT 20000 CHECK (max_penalty BETWEEN 0 AND 1000000),
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  closed_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_sessions_updated_at
BEFORE UPDATE ON public.attendance_sessions
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Vault Kunci HMAC QR Dinamis (Terisolasi — Nol Akses Klien)
CREATE TABLE IF NOT EXISTS public.session_secrets (
  session_id uuid PRIMARY KEY REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  hmac_secret text NOT NULL CHECK (char_length(hmac_secret) >= 64),
  rotation_seconds smallint NOT NULL DEFAULT 20 CHECK (rotation_seconds BETWEEN 10 AND 60),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 5. Catatan Kehadiran, Izin (Rp 0), Alpha, & Outbox Google Sheets
CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.attendance_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  attendance_status text NOT NULL CHECK (
    attendance_status IN ('HADIR_TEPAT_WAKTU', 'HADIR_TOLERANSI', 'TERLAMBAT', 'IZIN', 'ALPHA')
  ),
  izin_type text NULL CHECK (izin_type IS NULL OR izin_type IN ('IZIN_JAUH_HARI', 'IZIN_MENDADAK')),
  notes text NULL CHECK (notes IS NULL OR char_length(notes) <= 400),
  checked_in_at timestamptz NULL,
  late_minutes integer NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  rotg_amount integer NOT NULL DEFAULT 0 CHECK (rotg_amount >= 0),
  checkin_source text NOT NULL DEFAULT 'QR_SCAN' CHECK (
    checkin_source IN ('QR_SCAN', 'MANUAL_IZIN', 'MANUAL_ALPHA', 'ADMIN_ADJUSTMENT')
  ),
  sync_status text NOT NULL DEFAULT 'PENDING' CHECK (sync_status IN ('PENDING', 'SYNCED', 'FAILED')),
  sheet_row_number integer NULL CHECK (sheet_row_number IS NULL OR sheet_row_number >= 2),
  sync_attempts smallint NOT NULL DEFAULT 0 CHECK (sync_attempts >= 0),
  last_sync_error text NULL,
  synced_at timestamptz NULL,
  recorded_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_session_user UNIQUE (session_id, user_id)
);

CREATE TRIGGER trg_records_updated_at
BEFORE UPDATE ON public.attendance_records
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. Status Pelunasan Iuran ROTG Bulanan (Toggle LUNAS / BELUM LUNAS Bendahara di Web)
CREATE TABLE IF NOT EXISTS public.monthly_dues_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  period_month char(7) NOT NULL CHECK (period_month ~ '^[0-9]{4}-[0-9]{2}$'),
  is_paid boolean NOT NULL DEFAULT false,
  paid_at timestamptz NULL,
  updated_by uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_dues_user_period UNIQUE (user_id, period_month)
);

CREATE TRIGGER trg_dues_payments_updated_at
BEFORE UPDATE ON public.monthly_dues_payments
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 7. Audit Log Keamanan
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor_id uuid NULL REFERENCES public.profiles(id) ON DELETE SET NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text NOT NULL,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ip_hash text NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indeks Performa & Partial Unique Constraint
CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_open_room_code
  ON public.attendance_sessions (UPPER(room_code))
  WHERE status <> 'CLOSED';

CREATE INDEX IF NOT EXISTS idx_sessions_period_month ON public.attendance_sessions (period_month);
CREATE INDEX IF NOT EXISTS idx_sessions_created_by ON public.attendance_sessions (created_by);
CREATE INDEX IF NOT EXISTS idx_records_session_id ON public.attendance_records (session_id);
CREATE INDEX IF NOT EXISTS idx_records_user_id ON public.attendance_records (user_id);
CREATE INDEX IF NOT EXISTS idx_records_outbox_pending ON public.attendance_records (sync_status, created_at) WHERE sync_status <> 'SYNCED';
CREATE INDEX IF NOT EXISTS idx_dues_period_month ON public.monthly_dues_payments (period_month);
CREATE INDEX IF NOT EXISTS idx_dues_updated_by ON public.monthly_dues_payments (updated_by);
CREATE INDEX IF NOT EXISTS idx_audit_actor_id ON public.audit_logs (actor_id, created_at DESC);

-- Row-Level Security (RLS) pada 100% Tabel Publik
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.org_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.session_secrets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.monthly_dues_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.session_secrets FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_admin_psdm()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND role = 'ADMIN_PSDM' AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.is_bendahara_or_psdm()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = (SELECT auth.uid()) AND role IN ('BENDAHARA', 'ADMIN_PSDM') AND is_active = true
  );
$$;

CREATE POLICY "profiles_select_auth" ON public.profiles FOR SELECT TO authenticated
  USING (is_active = true OR id = (SELECT auth.uid()) OR public.is_admin_psdm());
CREATE POLICY "profiles_update_admin" ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_admin_psdm()) WITH CHECK (public.is_admin_psdm());

CREATE POLICY "org_settings_select_auth" ON public.org_settings FOR SELECT TO authenticated USING (true);
CREATE POLICY "org_settings_update_admin" ON public.org_settings FOR UPDATE TO authenticated
  USING (public.is_admin_psdm()) WITH CHECK (public.is_admin_psdm());

CREATE POLICY "sessions_select_auth" ON public.attendance_sessions FOR SELECT TO authenticated USING (true);
CREATE POLICY "sessions_insert_auth" ON public.attendance_sessions FOR INSERT TO authenticated
  WITH CHECK (created_by = (SELECT auth.uid()) OR public.is_admin_psdm());
CREATE POLICY "sessions_update_owner_or_admin" ON public.attendance_sessions FOR UPDATE TO authenticated
  USING (created_by = (SELECT auth.uid()) OR public.is_admin_psdm())
  WITH CHECK (created_by = (SELECT auth.uid()) OR public.is_admin_psdm());

CREATE POLICY "records_select_auth" ON public.attendance_records FOR SELECT TO authenticated USING (true);

CREATE POLICY "dues_payments_select_auth" ON public.monthly_dues_payments FOR SELECT TO authenticated USING (true);
CREATE POLICY "dues_payments_insert_bendahara" ON public.monthly_dues_payments FOR INSERT TO authenticated
  WITH CHECK (public.is_bendahara_or_psdm());
CREATE POLICY "dues_payments_update_bendahara" ON public.monthly_dues_payments FOR UPDATE TO authenticated
  USING (public.is_bendahara_or_psdm()) WITH CHECK (public.is_bendahara_or_psdm());

CREATE POLICY "audit_logs_select_admin" ON public.audit_logs FOR SELECT TO authenticated
  USING (public.is_admin_psdm());
