/**
 * @fileoverview Unit Test Kriptografi OTP 4-Digit Login & Penyamaran Email (IEEE 829).
 */

import { describe, expect, it } from 'vitest';
import {
  generateFourDigitOtp,
  hashOtpCode,
  maskEmailAddress,
  verifyOtpHash,
} from '@/lib/server/email-otp';

describe('Email 4-Digit OTP 2FA Security Helpers', () => {
  const pepper = 'test-master-pepper-minimum-32-characters-long';
  const challengeId = '550e8400-e29b-41d4-a716-446655440099';

  it('TC-OTP-01: generateFourDigitOtp selalu menghasilkan 4 digit numerik (0000-9999)', () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateFourDigitOtp()).toMatch(/^[0-9]{4}$/);
    }
  });

  it('TC-OTP-02: hashOtpCode & verifyOtpHash lolos untuk kode benar dan menolak kode salah/replay', () => {
    const code = '0482';
    const hash = hashOtpCode(challengeId, code, pepper);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(verifyOtpHash(challengeId, '0482', hash, pepper)).toBe(true);
    expect(verifyOtpHash(challengeId, '0483', hash, pepper)).toBe(false);
    expect(verifyOtpHash('550e8400-e29b-41d4-a716-446655440000', '0482', hash, pepper)).toBe(false);
    expect(verifyOtpHash(challengeId, 'abcd', hash, pepper)).toBe(false);
  });

  it('TC-OTP-03: maskEmailAddress menyamarkan bagian lokal email dengan aman', () => {
    expect(maskEmailAddress('satyawirapramudita@gmail.com')).toBe('sa***@gmail.com');
    expect(maskEmailAddress('a@kkn.id')).toBe('a***@kkn.id');
  });
});
