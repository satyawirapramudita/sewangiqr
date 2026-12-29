/**
 * @fileoverview Unit Test Kriptografi QR Code Dinamis (~20 detik HMAC-SHA256) (IEEE 829).
 */

import { describe, expect, it } from 'vitest';
import {
  createRotatingQrToken,
  generateRoomCode,
  generateRoomSlug,
  generateSessionHmacSecret,
  verifyRotatingQrToken,
} from '@/lib/domain/qr-token';

describe('Dynamic QR Token (HMAC-SHA256 + Constant-Time Verify)', () => {
  const sessionId = '550e8400-e29b-41d4-a716-446655440000';
  const masterPepper = 'test-pepper-minimum-32-characters-long-secret';
  const sessionSecret = generateSessionHmacSecret();
  const baseMs = 1_780_000_000_000;

  it('TC-QR-01: Token pada slot aktif lolos verifikasi', () => {
    const token = createRotatingQrToken({
      sessionId,
      sessionSecret,
      masterPepper,
      appBaseUrl: 'https://qrwanci.vercel.app',
      nowMs: baseMs,
      rotationSeconds: 20,
    });

    expect(token.checkinUrl).toContain('/checkin?');
    expect(token.signature).toMatch(/^[a-f0-9]{64}$/);

    const verified = verifyRotatingQrToken({
      sessionId,
      slot: token.slot,
      signature: token.signature,
      sessionSecret,
      masterPepper,
      nowMs: baseMs + 5_000,
      rotationSeconds: 20,
      allowedPastSlots: 1,
    });
    expect(verified.valid).toBe(true);
  });

  it('TC-QR-02: Grace 1 slot sebelumnya (latency jaringan) masih diterima, >=2 slot ditolak TOKEN_EXPIRED', () => {
    const token = createRotatingQrToken({
      sessionId,
      sessionSecret,
      masterPepper,
      appBaseUrl: 'https://qrwanci.vercel.app',
      nowMs: baseMs,
      rotationSeconds: 20,
    });

    const grace1Slot = verifyRotatingQrToken({
      sessionId,
      slot: token.slot,
      signature: token.signature,
      sessionSecret,
      masterPepper,
      nowMs: baseMs + 25_000,
      rotationSeconds: 20,
      allowedPastSlots: 1,
    });
    expect(grace1Slot.valid).toBe(true);

    const expired2Slots = verifyRotatingQrToken({
      sessionId,
      slot: token.slot,
      signature: token.signature,
      sessionSecret,
      masterPepper,
      nowMs: baseMs + 45_000,
      rotationSeconds: 20,
      allowedPastSlots: 1,
    });
    expect(expired2Slots.valid).toBe(false);
    expect(expired2Slots.reason).toBe('TOKEN_EXPIRED');
  });

  it('TC-QR-03: Signature yang dimanipulasi ditolak SIGNATURE_MISMATCH (anti-forging)', () => {
    const token = createRotatingQrToken({
      sessionId,
      sessionSecret,
      masterPepper,
      appBaseUrl: 'https://qrwanci.vercel.app',
      nowMs: baseMs,
    });

    const tamperedSig = (token.signature[0] === 'a' ? 'b' : 'a') + token.signature.slice(1);
    const verified = verifyRotatingQrToken({
      sessionId,
      slot: token.slot,
      signature: tamperedSig,
      sessionSecret,
      masterPepper,
      nowMs: baseMs,
    });
    expect(verified.valid).toBe(false);
    expect(verified.reason).toBe('SIGNATURE_MISMATCH');
  });

  it('TC-QR-04: Slot masa depan (clock manipulation) ditolak FUTURE_SLOT', () => {
    const futureToken = createRotatingQrToken({
      sessionId,
      sessionSecret,
      masterPepper,
      appBaseUrl: 'https://qrwanci.vercel.app',
      nowMs: baseMs + 60_000,
    });

    const verified = verifyRotatingQrToken({
      sessionId,
      slot: futureToken.slot,
      signature: futureToken.signature,
      sessionSecret,
      masterPepper,
      nowMs: baseMs,
    });
    expect(verified.valid).toBe(false);
    expect(verified.reason).toBe('FUTURE_SLOT');
  });

  it('TC-QR-05: Generator Kode Room 4-6 digit & slug aman untuk Generated Link', () => {
    expect(generateRoomCode(4)).toMatch(/^[0-9]{4}$/);
    expect(generateRoomCode(6)).toMatch(/^[0-9]{6}$/);
    expect(() => generateRoomCode(3)).toThrow();
    expect(() => generateRoomCode(7)).toThrow();

    const slug = generateRoomSlug('Rapat Pleno <KKN> #1!');
    expect(slug).toMatch(/^rapat-pleno-kkn-1-[a-f0-9]{6}$/);
  });
});
