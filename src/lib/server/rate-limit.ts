/**
 * @fileoverview Sliding-window rate limiter & SHA-256 IP hashing untuk proteksi brute-force.
 */

import { createHash } from 'node:crypto';
import type { NextRequest } from 'next/server';

const buckets = new Map<string, number[]>();
const MAX_BUCKETS = 5000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Menghasilkan hash SHA-256 anonim dari IP request.
 * @param request - Objek NextRequest.
 * @returns Hash 16 karakter hex.
 */
export function getClientIpHash(request: NextRequest): string {
  const rawIp =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    request.headers.get('x-real-ip')?.trim() ||
    '127.0.0.1';
  const salt = process.env.APP_QR_MASTER_PEPPER?.slice(0, 8) || 'qrwanci';
  return createHash('sha256').update(`${salt}:${rawIp}`).digest('hex').slice(0, 16);
}

/**
 * Memeriksa batas laju permintaan dalam jendela waktu `windowMs`.
 * @param scope - Nama lingkup endpoint.
 * @param identifier - Hash IP atau ID pengguna.
 * @param maxRequests - Kuota maksimum request.
 * @param windowMs - Durasi jendela dalam milidetik.
 * @returns Hasil izin dan waktu retry.
 */
export function checkRateLimit(
  scope: string,
  identifier: string,
  maxRequests: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const key = `${scope}:${identifier}`;

  if (buckets.size > MAX_BUCKETS) {
    for (const [k, list] of buckets.entries()) {
      const fresh = list.filter((t) => now - t < windowMs);
      if (fresh.length === 0) buckets.delete(k);
    }
  }

  const valid = (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
  if (valid.length >= maxRequests) {
    const retryAfterSeconds = Math.max(1, Math.ceil(((valid[0] ?? now) + windowMs - now) / 1000));
    buckets.set(key, valid);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  valid.push(now);
  buckets.set(key, valid);
  return { allowed: true, remaining: Math.max(0, maxRequests - valid.length), retryAfterSeconds: 0 };
}
