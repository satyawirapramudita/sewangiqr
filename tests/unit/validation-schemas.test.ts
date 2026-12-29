/**
 * @fileoverview Unit Test Validasi Input & Sanitasi OWASP Top 10 (Zod v4) untuk 4 Peran.
 */

import { describe, expect, it } from 'vitest';
import {
  adminUpdateMemberSchema,
  createSessionSchema,
  duesPaymentToggleSchema,
  manualAttendanceStatusSchema,
  qrCheckinSchema,
  roomCodeParamSchema,
  sanitizePlainText,
  sessionLifecycleSchema,
} from '@/lib/validation/schemas';

describe('Validation & OWASP Input Sanitization Schemas', () => {
  it('TC-SEC-01: sanitizePlainText menghapus tag HTML (<, >) dan karakter kontrol ASCII', () => {
    const dirty = '  Rapat <script>alert(1)</script> KKN\u0000\u0007  ';
    const clean = sanitizePlainText(dirty);
    expect(clean).not.toContain('<');
    expect(clean).not.toContain('>');
    expect(clean).toBe('Rapat scriptalert(1)/script KKN');
  });

  it('TC-SEC-02: roomCodeParamSchema menolak karakter path traversal / SQLi', () => {
    expect(roomCodeParamSchema.safeParse('482910').success).toBe(true);
    expect(roomCodeParamSchema.safeParse('rapat-pleno-a1b2c3').success).toBe(true);
    expect(roomCodeParamSchema.safeParse('../admin').success).toBe(false);
    expect(roomCodeParamSchema.safeParse("1234' OR 1=1--").success).toBe(false);
  });

  it('TC-SEC-03: duesPaymentToggleSchema memvalidasi UUID, format YYYY-MM, dan boolean isPaid', () => {
    const valid = duesPaymentToggleSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440000',
      periodMonth: '2026-05',
      isPaid: true,
    });
    expect(valid.success).toBe(true);

    const invalidMonth = duesPaymentToggleSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440000',
      periodMonth: '2026-13',
      isPaid: true,
    });
    expect(invalidMonth.success).toBe(false);
  });

  it('TC-SEC-04: adminUpdateMemberSchema mendukung 3 peran (MEMBER, BENDAHARA, ADMIN_PSDM)', () => {
    const bendahara = adminUpdateMemberSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440000',
      role: 'BENDAHARA',
    });
    expect(bendahara.success).toBe(true);

    const rogueRole = adminUpdateMemberSchema.safeParse({
      userId: '550e8400-e29b-41d4-a716-446655440000',
      role: 'SUPER_ROOT',
    });
    expect(rogueRole.success).toBe(false);
  });

  it('TC-SEC-05: createSessionSchema, sessionLifecycleSchema, manualAttendanceStatusSchema, & qrCheckinSchema', () => {
    expect(
      createSessionSchema.safeParse({
        title: 'Rapat Evaluasi Mingguan',
        divisionScope: 'Divisi PDD',
        scheduledStartAt: '2026-05-15T15:00:00+07:00',
        useDefaultRotg: true,
      }).success
    ).toBe(true);

    expect(sessionLifecycleSchema.safeParse({ action: 'OPEN_EARLY_CHECKIN' }).success).toBe(true);
    expect(sessionLifecycleSchema.safeParse({ action: 'CLOSE_SESSION' }).success).toBe(true);
    expect(sessionLifecycleSchema.safeParse({ action: 'DELETE_ALL' }).success).toBe(false);

    expect(
      manualAttendanceStatusSchema.safeParse({
        sessionId: '550e8400-e29b-41d4-a716-446655440000',
        userId: '550e8400-e29b-41d4-a716-446655440001',
        attendanceStatus: 'IZIN',
        izinType: 'IZIN_MENDADAK',
        notes: 'Sakit (bukti sudah di grup WA)',
      }).success
    ).toBe(true);

    expect(
      qrCheckinSchema.safeParse({
        sessionId: '550e8400-e29b-41d4-a716-446655440000',
        slot: 889911,
        signature: 'a'.repeat(64),
      }).success
    ).toBe(true);
  });
});
