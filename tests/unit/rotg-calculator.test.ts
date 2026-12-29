/**
 * @fileoverview Unit Test Mesin Kalkulasi ROTG & Periode Iuran (IEEE 829).
 * Menguji seluruh aturan resmi KKN: Early Check-in Rp 0, toleransi 15 menit dari actual_start_at,
 * denda +Rp 5.000 per 5 menit (15:16 -> 5k, 15:21 -> 10k), plafon Rp 20.000 (>35 menit),
 * Izin Rp 0, kustomisasi/nonaktif ROTG, Live ROTG Ticker, dan penagihan M+1 WIB.
 */

import { describe, expect, it } from 'vitest';
import {
  calculateAlphaRotg,
  calculateAttendanceRotg,
  computeLiveProjectorRotgTicker,
  deriveJakartaBillingPeriods,
  resolveRotgConfig,
  RotgDomainError,
} from '@/lib/domain/rotg-calculator';
import { DEFAULT_PSDM_ROTG_RULES } from '@/lib/domain/types';

describe('ROTG Calculator — Aturan Resmi KKN (actual_start_at = 15:00 WIB)', () => {
  const actualStart = '2026-05-10T15:00:00+07:00';

  it('TC-ROTG-01: Early Check-in selalu HADIR_TEPAT_WAKTU dengan ROTG Rp 0', () => {
    const res = calculateAttendanceRotg({
      sessionStatus: 'EARLY_CHECKIN',
      actualStartAt: null,
      checkedInAt: '2026-05-10T14:40:00+07:00',
    });
    expect(res.attendanceStatus).toBe('HADIR_TEPAT_WAKTU');
    expect(res.lateMinutes).toBe(0);
    expect(res.rotgAmount).toBe(0);
  });

  it('TC-ROTG-02: Scan tepat waktu (15:00:30 WIB) -> HADIR_TEPAT_WAKTU, Rp 0', () => {
    const res = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:00:30+07:00',
    });
    expect(res.attendanceStatus).toBe('HADIR_TEPAT_WAKTU');
    expect(res.lateMinutes).toBe(0);
    expect(res.rotgAmount).toBe(0);
  });

  it('TC-ROTG-03: Scan menit ke-15 (15:15:59 WIB) masih masa keringanan -> Rp 0', () => {
    const res = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:15:59+07:00',
    });
    expect(res.attendanceStatus).toBe('HADIR_TOLERANSI');
    expect(res.lateMinutes).toBe(15);
    expect(res.rotgAmount).toBe(0);
  });

  it('TC-ROTG-04: Scan menit ke-16 (15:16:00 WIB) -> TERLAMBAT, Rp 5.000', () => {
    const res = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:16:00+07:00',
    });
    expect(res.attendanceStatus).toBe('TERLAMBAT');
    expect(res.lateMinutes).toBe(16);
    expect(res.rotgAmount).toBe(5000);
  });

  it('TC-ROTG-05: Scan menit ke-20 (15:20:00 WIB) tetap Rp 5.000, menit ke-21 (15:21:00) naik Rp 10.000', () => {
    const at20 = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:20:00+07:00',
    });
    const at21 = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:21:00+07:00',
    });
    expect(at20.rotgAmount).toBe(5000);
    expect(at21.rotgAmount).toBe(10000);
  });

  it('TC-ROTG-06: Scan menit ke-26 -> Rp 15.000, menit ke-31 -> Rp 20.000, menit ke-55 (>35m) plafon Rp 20.000', () => {
    const at26 = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:26:00+07:00',
    });
    const at31 = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:31:00+07:00',
    });
    const at55 = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:55:00+07:00',
    });
    expect(at26.rotgAmount).toBe(15000);
    expect(at31.rotgAmount).toBe(20000);
    expect(at55.rotgAmount).toBe(20000);
  });

  it('TC-ROTG-07: Anggota berstatus IZIN selalu bebas ROTG (Rp 0)', () => {
    const res = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T16:00:00+07:00',
      isExcusedIzin: true,
    });
    expect(res.attendanceStatus).toBe('IZIN');
    expect(res.rotgAmount).toBe(0);
    expect(res.lateMinutes).toBe(0);
  });

  it('TC-ROTG-08: Sesi dengan ROTG OFF tetap mencatat TERLAMBAT tetapi denda Rp 0', () => {
    const res = calculateAttendanceRotg({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      checkedInAt: '2026-05-10T15:40:00+07:00',
      rules: { enabled: false },
    });
    expect(res.attendanceStatus).toBe('TERLAMBAT');
    expect(res.lateMinutes).toBe(40);
    expect(res.rotgAmount).toBe(0);
  });

  it('TC-ROTG-09: Menolak check-in pada sesi SCHEDULED dan CLOSED dengan RotgDomainError', () => {
    expect(() =>
      calculateAttendanceRotg({
        sessionStatus: 'SCHEDULED',
        actualStartAt: null,
        checkedInAt: '2026-05-10T14:50:00+07:00',
      })
    ).toThrow(RotgDomainError);

    expect(() =>
      calculateAttendanceRotg({
        sessionStatus: 'CLOSED',
        actualStartAt: actualStart,
        checkedInAt: '2026-05-10T16:10:00+07:00',
      })
    ).toThrow(RotgDomainError);
  });

  it('TC-ROTG-10: Fallback aturan ROTG dan validasi nilai ilegal', () => {
    const fallback = resolveRotgConfig(undefined, { graceMinutes: 10 });
    expect(fallback.graceMinutes).toBe(10);
    expect(fallback.intervalMinutes).toBe(DEFAULT_PSDM_ROTG_RULES.intervalMinutes);
    expect(calculateAlphaRotg({ enabled: true, maxPenalty: 25000 })).toBe(25000);
    expect(calculateAlphaRotg({ enabled: false, maxPenalty: 25000 })).toBe(0);

    expect(() => resolveRotgConfig({ intervalMinutes: 0 })).toThrow(RotgDomainError);
    expect(() => resolveRotgConfig({ penaltyPerInterval: 10000, maxPenalty: 5000 })).toThrow(
      RotgDomainError
    );
  });

  it('TC-ROTG-11: Live Projector ROTG Ticker menampilkan nada & label akurat', () => {
    const early = computeLiveProjectorRotgTicker({
      sessionStatus: 'EARLY_CHECKIN',
      actualStartAt: null,
      rules: DEFAULT_PSDM_ROTG_RULES,
    });
    expect(early.tone).toBe('teal');

    const grace = computeLiveProjectorRotgTicker({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      rules: DEFAULT_PSDM_ROTG_RULES,
      now: new Date('2026-05-10T15:10:00+07:00'),
    });
    expect(grace.tone).toBe('green');
    expect(grace.label).toContain('SISA 5 MENIT');

    const maxFine = computeLiveProjectorRotgTicker({
      sessionStatus: 'ACTIVE',
      actualStartAt: actualStart,
      rules: DEFAULT_PSDM_ROTG_RULES,
      now: new Date('2026-05-10T15:40:00+07:00'),
    });
    expect(maxFine.tone).toBe('rose');
    expect(maxFine.label).toContain('20.000');
  });

  it('TC-ROTG-12: Periode penagihan iuran M+1 Asia/Jakarta termasuk pergantian tahun (Des -> Jan)', () => {
    const may = deriveJakartaBillingPeriods('2026-05-31T23:30:00+07:00');
    expect(may.periodMonth).toBe('2026-05');
    expect(may.duesBillingMonth).toBe('2026-06');

    const dec = deriveJakartaBillingPeriods('2026-12-15T19:00:00+07:00');
    expect(dec.periodMonth).toBe('2026-12');
    expect(dec.duesBillingMonth).toBe('2027-01');
  });
});
