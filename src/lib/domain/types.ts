/**
 * @fileoverview Definisi tipe domain inti QR-Wanci v2.0 (4 Peran: Publik, Anggota, Bendahara, Admin PSDM).
 * Mengacu pada SRS v2.0 (IEEE 830) dan SDD v2.0 (IEEE 1016).
 */

export type UserRole = 'ADMIN_PSDM' | 'BENDAHARA' | 'MEMBER';

/**
 * Daftar resmi divisi tim KKN untuk dropdown pendaftaran & pembuatan akun.
 */
export const KKN_DIVISIONS = [
  'Kormanit',
  'SHE',
  'Sekretaris',
  'Bendahara',
  'DDD',
  'Humpub',
  'PSDM',
  'Lokotrans',
  'Sponsorship',
] as const;

export type SessionStatus = 'SCHEDULED' | 'EARLY_CHECKIN' | 'ACTIVE' | 'CLOSED';

export type AttendanceStatus =
  | 'HADIR_TEPAT_WAKTU'
  | 'HADIR_TOLERANSI'
  | 'TERLAMBAT'
  | 'IZIN'
  | 'ALPHA';

export type IzinType = 'IZIN_JAUH_HARI' | 'IZIN_MENDADAK';

export type SyncStatus = 'PENDING' | 'SYNCED' | 'FAILED';

export type CheckinSource =
  | 'QR_SCAN'
  | 'MANUAL_IZIN'
  | 'MANUAL_ALPHA'
  | 'ADMIN_ADJUSTMENT';

export interface RotgRulesConfig {
  enabled: boolean;
  graceMinutes: number;
  intervalMinutes: number;
  penaltyPerInterval: number;
  maxPenalty: number;
}

/**
 * Konstanta fallback aturan awal ROTG resmi tim KKN (domain business rule, bukan secret):
 * Keringanan 15 menit pertama -> +Rp 5.000 tiap 5 menit -> maksimal Rp 20.000 (>35 menit).
 */
export const DEFAULT_PSDM_ROTG_RULES: Readonly<RotgRulesConfig> = Object.freeze({
  enabled: true,
  graceMinutes: 15,
  intervalMinutes: 5,
  penaltyPerInterval: 5000,
  maxPenalty: 20000,
});

export interface ProfileRow {
  id: string;
  username: string;
  email: string;
  full_name: string;
  division: string;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface OrgSettingsRow {
  id: number;
  team_name: string;
  invite_code_hash: string | null;
  invite_enabled: boolean;
  default_rotg_enabled: boolean;
  default_grace_minutes: number;
  default_interval_minutes: number;
  default_penalty_per_interval: number;
  default_max_penalty: number;
  updated_by: string | null;
  updated_at: string;
}

export interface AttendanceSessionRow {
  id: string;
  title: string;
  description: string | null;
  division_scope: string;
  room_code: string;
  room_slug: string;
  status: SessionStatus;
  scheduled_start_at: string;
  early_checkin_opened_at: string | null;
  actual_start_at: string | null;
  closed_at: string | null;
  period_month: string;
  dues_billing_month: string;
  rotg_enabled: boolean;
  grace_minutes: number;
  interval_minutes: number;
  penalty_per_interval: number;
  max_penalty: number;
  created_by: string;
  closed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface AttendanceRecordRow {
  id: string;
  session_id: string;
  user_id: string;
  attendance_status: AttendanceStatus;
  izin_type: IzinType | null;
  notes: string | null;
  checked_in_at: string | null;
  late_minutes: number;
  rotg_amount: number;
  checkin_source: CheckinSource;
  sync_status: SyncStatus;
  sheet_row_number: number | null;
  sync_attempts: number;
  last_sync_error: string | null;
  synced_at: string | null;
  recorded_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyDuesPaymentRow {
  id: string;
  user_id: string;
  period_month: string;
  is_paid: boolean;
  paid_at: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface MonthlyMemberRotgItem {
  userId: string;
  fullName: string;
  username: string;
  division: string;
  periodMonth: string;
  duesBillingMonth: string;
  totalHadir: number;
  totalTerlambat: number;
  totalIzin: number;
  totalAlpha: number;
  totalRotgAmount: number;
  isPaid: boolean;
  paidAt: string | null;
}

export interface ApiSuccessResponse<T> {
  success: true;
  data: T;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
  };
}

export type ApiResponse<T> = ApiSuccessResponse<T> | ApiErrorResponse;
