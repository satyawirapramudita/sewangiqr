/**
 * @fileoverview Mesin kalkulasi deterministik keterlambatan rapat dari Jam Rapat Dimulai
 * (`actual_start_at`), denda ROTG, Live ROTG Ticker proyektor, dan periode penagihan iuran M+1.
 */

import {
  type AttendanceStatus,
  DEFAULT_PSDM_ROTG_RULES,
  type RotgRulesConfig,
  type SessionStatus,
} from './types';

/**
 * Eksepsi domain khusus untuk kesalahan validasi parameter aturan ROTG atau timestamp.
 */
export class RotgDomainError extends Error {
  public readonly code: string;

  /**
   * Membuat instance RotgDomainError.
   * @param message - Deskripsi kesalahan validasi domain.
   * @param code - Kode kesalahan terstruktur.
   */
  constructor(message: string, code = 'ROTG_DOMAIN_ERROR') {
    super(message);
    this.name = 'RotgDomainError';
    this.code = code;
  }
}

export interface RotgCalculationInput {
  sessionStatus: SessionStatus;
  actualStartAt: Date | string | null;
  checkedInAt: Date | string;
  rules?: Partial<RotgRulesConfig>;
  isExcusedIzin?: boolean;
}

export interface RotgCalculationResult {
  attendanceStatus: AttendanceStatus;
  lateMinutes: number;
  rotgAmount: number;
  appliedRules: RotgRulesConfig;
}

/**
 * Menyelesaikan konfigurasi ROTG sesi dengan fallback berjenjang:
 * Kustomisasi Sesi -> Pengaturan Organisasi PSDM -> Konstanta Aturan Awal KKN.
 *
 * @param sessionOverride - Konfigurasi kustom per sesi (opsional).
 * @param orgDefault - Konfigurasi default PSDM dari `org_settings` (opsional).
 * @returns Objek RotgRulesConfig valid.
 * @throws {RotgDomainError} Jika nilai interval <= 0 atau nominal ilegal.
 */
export function resolveRotgConfig(
  sessionOverride?: Partial<RotgRulesConfig>,
  orgDefault?: Partial<RotgRulesConfig>
): RotgRulesConfig {
  const resolved: RotgRulesConfig = {
    enabled:
      sessionOverride?.enabled ??
      orgDefault?.enabled ??
      DEFAULT_PSDM_ROTG_RULES.enabled,
    graceMinutes:
      sessionOverride?.graceMinutes ??
      orgDefault?.graceMinutes ??
      DEFAULT_PSDM_ROTG_RULES.graceMinutes,
    intervalMinutes:
      sessionOverride?.intervalMinutes ??
      orgDefault?.intervalMinutes ??
      DEFAULT_PSDM_ROTG_RULES.intervalMinutes,
    penaltyPerInterval:
      sessionOverride?.penaltyPerInterval ??
      orgDefault?.penaltyPerInterval ??
      DEFAULT_PSDM_ROTG_RULES.penaltyPerInterval,
    maxPenalty:
      sessionOverride?.maxPenalty ??
      orgDefault?.maxPenalty ??
      DEFAULT_PSDM_ROTG_RULES.maxPenalty,
  };

  if (!Number.isInteger(resolved.graceMinutes) || resolved.graceMinutes < 0) {
    throw new RotgDomainError('Durasi keringanan harus bilangan bulat >= 0.', 'INVALID_GRACE');
  }
  if (!Number.isInteger(resolved.intervalMinutes) || resolved.intervalMinutes < 1) {
    throw new RotgDomainError('Interval menit harus >= 1 menit.', 'INVALID_INTERVAL');
  }
  if (!Number.isInteger(resolved.penaltyPerInterval) || resolved.penaltyPerInterval < 0) {
    throw new RotgDomainError('Nominal denda tidak boleh negatif.', 'INVALID_PENALTY');
  }
  if (!Number.isInteger(resolved.maxPenalty) || resolved.maxPenalty < 0) {
    throw new RotgDomainError('Plafon maksimal denda tidak boleh negatif.', 'INVALID_MAX');
  }
  if (resolved.maxPenalty > 0 && resolved.maxPenalty < resolved.penaltyPerInterval) {
    throw new RotgDomainError(
      'Maksimal denda tidak boleh lebih kecil dari denda per interval.',
      'MAX_LT_INTERVAL'
    );
  }

  return resolved;
}

/**
 * Mengonversi Date atau string ISO menjadi epoch ms yang valid.
 *
 * @param value - Input tanggal/waktu.
 * @param field - Nama field untuk pesan galat.
 * @returns Epoch timestamp dalam milidetik.
 * @throws {RotgDomainError} Jika tanggal tidak valid.
 */
function parseEpochMs(value: Date | string, field: string): number {
  const ms = value instanceof Date ? value.getTime() : new Date(value).getTime();
  if (!Number.isFinite(ms)) {
    throw new RotgDomainError(`Format waktu '${field}' tidak valid.`, 'INVALID_TIMESTAMP');
  }
  return ms;
}

/**
 * Menghitung status kehadiran, menit keterlambatan dari `actualStartAt`, dan denda ROTG.
 *
 * @param input - Parameter sesi, jam mulai aktual, waktu scan server, dan aturan ROTG.
 * @returns Hasil perhitungan kehadiran dan denda ROTG.
 * @throws {RotgDomainError} Jika sesi berstatus `SCHEDULED` atau `CLOSED`.
 */
export function calculateAttendanceRotg(input: RotgCalculationInput): RotgCalculationResult {
  const appliedRules = resolveRotgConfig(input.rules);

  if (input.isExcusedIzin === true) {
    return {
      attendanceStatus: 'IZIN',
      lateMinutes: 0,
      rotgAmount: 0,
      appliedRules,
    };
  }

  if (input.sessionStatus === 'SCHEDULED' || input.sessionStatus === 'CLOSED') {
    throw new RotgDomainError(
      `Presensi tidak diterima pada status sesi '${input.sessionStatus}'.`,
      'SESSION_NOT_ACCEPTING_CHECKIN'
    );
  }

  const checkinMs = parseEpochMs(input.checkedInAt, 'checkedInAt');

  if (input.sessionStatus === 'EARLY_CHECKIN' || input.actualStartAt === null) {
    return {
      attendanceStatus: 'HADIR_TEPAT_WAKTU',
      lateMinutes: 0,
      rotgAmount: 0,
      appliedRules,
    };
  }

  const actualStartMs = parseEpochMs(input.actualStartAt, 'actualStartAt');
  const deltaSeconds = Math.floor((checkinMs - actualStartMs) / 1000);

  if (deltaSeconds < 60) {
    return {
      attendanceStatus: 'HADIR_TEPAT_WAKTU',
      lateMinutes: 0,
      rotgAmount: 0,
      appliedRules,
    };
  }

  const lateMinutes = Math.floor(deltaSeconds / 60);

  if (lateMinutes <= appliedRules.graceMinutes) {
    return {
      attendanceStatus: 'HADIR_TOLERANSI',
      lateMinutes,
      rotgAmount: 0,
      appliedRules,
    };
  }

  if (!appliedRules.enabled || appliedRules.maxPenalty === 0 || appliedRules.penaltyPerInterval === 0) {
    return {
      attendanceStatus: 'TERLAMBAT',
      lateMinutes,
      rotgAmount: 0,
      appliedRules,
    };
  }

  const blocks = Math.ceil((lateMinutes - appliedRules.graceMinutes) / appliedRules.intervalMinutes);
  const rotgAmount = Math.min(appliedRules.maxPenalty, blocks * appliedRules.penaltyPerInterval);

  return {
    attendanceStatus: 'TERLAMBAT',
    lateMinutes,
    rotgAmount,
    appliedRules,
  };
}

/**
 * Menghitung status Live ROTG Ticker untuk ditampilkan di layar Proyektor Room Publik.
 *
 * @param params - Status sesi, jam mulai aktual, aturan ROTG, dan waktu server saat ini.
 * @returns Ringkasan label ticker untuk tampilan proyektor.
 */
export function computeLiveProjectorRotgTicker(params: {
  sessionStatus: SessionStatus;
  actualStartAt: string | null;
  rules: RotgRulesConfig;
  now?: Date;
}): {
  tone: 'teal' | 'green' | 'amber' | 'rose' | 'slate';
  label: string;
} {
  if (params.sessionStatus === 'SCHEDULED') {
    return { tone: 'slate', label: 'Menunggu Jadwal / Early Check-in' };
  }
  if (params.sessionStatus === 'CLOSED') {
    return { tone: 'rose', label: 'Sesi Presensi Ditutup' };
  }
  if (params.sessionStatus === 'EARLY_CHECKIN' || !params.actualStartAt) {
    return { tone: 'teal', label: 'EARLY CHECK-IN AKTIF • DENDA Rp 0' };
  }
  if (!params.rules.enabled) {
    return { tone: 'green', label: 'ROTG NONAKTIF • DENDA Rp 0' };
  }

  const res = calculateAttendanceRotg({
    sessionStatus: 'ACTIVE',
    actualStartAt: params.actualStartAt,
    checkedInAt: params.now ?? new Date(),
    rules: params.rules,
  });

  if (res.rotgAmount === 0) {
    const remainingGrace = Math.max(0, params.rules.graceMinutes - res.lateMinutes);
    return {
      tone: 'green',
      label: `MASA KERINGANAN • SISA ${remainingGrace} MENIT (Rp 0)`,
    };
  }

  return {
    tone: res.rotgAmount >= params.rules.maxPenalty ? 'rose' : 'amber',
    label: `TERLAMBAT ${res.lateMinutes} MENIT • DENDA SAAT INI Rp ${res.rotgAmount.toLocaleString('id-ID')}`,
  };
}

/**
 * Menghitung denda untuk anggota berstatus `ALPHA`.
 *
 * @param rules - Aturan ROTG sesi rapat.
 * @returns Nominal denda Alpha.
 */
export function calculateAlphaRotg(rules?: Partial<RotgRulesConfig>): number {
  const applied = resolveRotgConfig(rules);
  return applied.enabled ? applied.maxPenalty : 0;
}

/**
 * Memetakan tanggal rapat ke Periode Bulan (`YYYY-MM`) dan Periode Tagihan Iuran (`M+1`)
 * dalam zona waktu `Asia/Jakarta` (WIB).
 *
 * @param referenceDate - Waktu rapat.
 * @returns `{ periodMonth, duesBillingMonth, jakartaDate }`.
 */
export function deriveJakartaBillingPeriods(referenceDate: Date | string): {
  periodMonth: string;
  duesBillingMonth: string;
  jakartaDate: string;
} {
  const ms = parseEpochMs(referenceDate, 'referenceDate');
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date(ms));

  const yearStr = parts.find((p) => p.type === 'year')?.value;
  const monthStr = parts.find((p) => p.type === 'month')?.value;
  const dayStr = parts.find((p) => p.type === 'day')?.value;

  if (!yearStr || !monthStr || !dayStr) {
    throw new RotgDomainError('Gagal mengekstrak tanggal Asia/Jakarta.', 'TZ_ERROR');
  }

  const year = Number.parseInt(yearStr, 10);
  const month = Number.parseInt(monthStr, 10);
  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  return {
    periodMonth: `${yearStr}-${monthStr}`,
    duesBillingMonth: `${String(nextYear).padStart(4, '0')}-${String(nextMonth).padStart(2, '0')}`,
    jakartaDate: `${yearStr}-${monthStr}-${dayStr}`,
  };
}

/**
 * Memformat waktu ke string `YYYY-MM-DD HH:mm:ss WIB` (atau `HH:mm:ss WIB`).
 *
 * @param value - Waktu Date/ISO atau null.
 * @param timeOnly - Jika true hanya menampilkan jam WIB.
 * @returns String terformat WIB.
 */
export function formatJakartaTimestamp(
  value: Date | string | null | undefined,
  timeOnly = false
): string {
  if (!value) return '-';
  const ms = parseEpochMs(value, 'timestamp');
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(new Date(ms));

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  const timePart = `${get('hour')}:${get('minute')}:${get('second')} WIB`;
  return timeOnly ? timePart : `${get('year')}-${get('month')}-${get('day')} ${timePart}`;
}
