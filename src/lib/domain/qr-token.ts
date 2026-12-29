/**
 * @fileoverview Modul kriptografi QR Code Dinamis (~20 detik) berbasis HMAC-SHA256
 * dan perbandingan constant-time (`crypto.timingSafeEqual`).
 */

import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

export interface CreateQrTokenInput {
  sessionId: string;
  sessionSecret: string;
  masterPepper: string;
  appBaseUrl: string;
  nowMs?: number;
  rotationSeconds?: number;
}

export interface RotatingQrTokenPayload {
  sessionId: string;
  slot: number;
  signature: string;
  checkinUrl: string;
  expiresAtIso: string;
  remainingSeconds: number;
  rotationSeconds: number;
}

export interface VerifyQrTokenInput {
  sessionId: string;
  slot: number;
  signature: string;
  sessionSecret: string;
  masterPepper: string;
  nowMs?: number;
  rotationSeconds?: number;
  allowedPastSlots?: number;
}

export interface VerifyQrTokenResult {
  valid: boolean;
  reason?: 'INVALID_PARAMETERS' | 'TOKEN_EXPIRED' | 'FUTURE_SLOT' | 'SIGNATURE_MISMATCH';
}

/**
 * Menghasilkan kunci rahasia HMAC 256-bit (64 karakter hex) per sesi menggunakan CSPRNG.
 * @returns String hex acak 64 karakter.
 */
export function generateSessionHmacSecret(): string {
  return randomBytes(32).toString('hex');
}

/**
 * Menghasilkan Kode Presensi Room sepanjang 4 digit numerik acak menggunakan CSPRNG.
 *
 * @param length - Panjang digit kode (default 4, mendukung 4–6 untuk kompatibilitas).
 * @returns String kode numerik.
 * @throws {Error} Jika panjang di luar rentang 4–6.
 */
export function generateRoomCode(length = 4): string {
  if (!Number.isInteger(length) || length < 4 || length > 6) {
    throw new Error('Panjang Kode Presensi Room wajib antara 4 hingga 6 digit.');
  }
  let result = '';
  for (let i = 0; i < length; i += 1) {
    result += String(randomInt(0, 10));
  }
  return result;
}

/**
 * Menghasilkan slug URL unik untuk Generated Link Room Publik.
 *
 * @param title - Judul sesi rapat.
 * @returns Slug URL aman lowercase dengan akhiran hex acak.
 */
export function generateRoomSlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 42);
  return `${base || 'rapat-kkn'}-${randomBytes(3).toString('hex')}`;
}

/**
 * Menurunkan kunci penandatanganan gabungan dari pepper `.env` dan secret sesi DB.
 *
 * @param masterPepper - Kunci pepper dari `process.env`.
 * @param sessionSecret - Kunci rahasia dari `session_secrets`.
 * @returns Buffer kunci HMAC 32-byte.
 */
function deriveSigningKey(masterPepper: string, sessionSecret: string): Buffer {
  if (!masterPepper || masterPepper.length < 16 || !sessionSecret || sessionSecret.length < 32) {
    throw new Error('Konfigurasi kunci kriptografi QR tidak memenuhi panjang minimum.');
  }
  return createHmac('sha256', masterPepper).update(sessionSecret).digest();
}

/**
 * Menghitung signature HMAC-SHA256 hex untuk `(sessionId, slot)`.
 *
 * @param derivedKey - Kunci turunan 32-byte.
 * @param sessionId - UUID sesi rapat.
 * @param slot - Slot waktu 20 detik.
 * @returns Signature hex 64 karakter.
 */
function computeSlotSignature(derivedKey: Buffer, sessionId: string, slot: number): string {
  return createHmac('sha256', derivedKey).update(`${sessionId}:${slot}`).digest('hex');
}

/**
 * Menerbitkan payload QR Code Dinamis (~20 detik) beserta tautan check-in.
 *
 * @param input - Parameter sesi, secret, pepper, dan base URL.
 * @returns Payload token QR dinamis.
 */
export function createRotatingQrToken(input: CreateQrTokenInput): RotatingQrTokenPayload {
  const rotationSeconds = input.rotationSeconds ?? 20;
  if (rotationSeconds < 10 || rotationSeconds > 60) {
    throw new Error('Durasi rotasi QR wajib antara 10 hingga 60 detik.');
  }
  const nowMs = input.nowMs ?? Date.now();
  const windowMs = rotationSeconds * 1000;
  const slot = Math.floor(nowMs / windowMs);
  const expiresAtMs = (slot + 1) * windowMs;
  const remainingSeconds = Math.max(1, Math.ceil((expiresAtMs - nowMs) / 1000));

  const derivedKey = deriveSigningKey(input.masterPepper, input.sessionSecret);
  const signature = computeSlotSignature(derivedKey, input.sessionId, slot);

  const url = new URL(`${input.appBaseUrl.replace(/\/+$/, '')}/checkin`);
  url.searchParams.set('s', input.sessionId);
  url.searchParams.set('t', String(slot));
  url.searchParams.set('sig', signature);

  return {
    sessionId: input.sessionId,
    slot,
    signature,
    checkinUrl: url.toString(),
    expiresAtIso: new Date(expiresAtMs).toISOString(),
    remainingSeconds,
    rotationSeconds,
  };
}

/**
 * Memverifikasi keaslian dan masa berlaku token QR Dinamis secara constant-time.
 *
 * @param input - Data token hasil pemindaian kamera HP dan kunci sesi.
 * @returns Status validitas token beserta kode alasan jika ditolak.
 */
export function verifyRotatingQrToken(input: VerifyQrTokenInput): VerifyQrTokenResult {
  try {
    const rotationSeconds = input.rotationSeconds ?? 20;
    const allowedPastSlots = input.allowedPastSlots ?? 1;
    const nowMs = input.nowMs ?? Date.now();

    if (
      !input.sessionId ||
      !Number.isInteger(input.slot) ||
      input.slot <= 0 ||
      !/^[a-f0-9]{64}$/i.test(input.signature)
    ) {
      return { valid: false, reason: 'INVALID_PARAMETERS' };
    }

    const currentSlot = Math.floor(nowMs / (rotationSeconds * 1000));
    if (input.slot > currentSlot) return { valid: false, reason: 'FUTURE_SLOT' };
    if (currentSlot - input.slot > allowedPastSlots) return { valid: false, reason: 'TOKEN_EXPIRED' };

    const derivedKey = deriveSigningKey(input.masterPepper, input.sessionSecret);
    const expectedHex = computeSlotSignature(derivedKey, input.sessionId, input.slot);

    const actualBuf = Buffer.from(input.signature.toLowerCase(), 'hex');
    const expectedBuf = Buffer.from(expectedHex, 'hex');

    if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
      return { valid: false, reason: 'SIGNATURE_MISMATCH' };
    }
    return { valid: true };
  } catch {
    return { valid: false, reason: 'INVALID_PARAMETERS' };
  }
}
