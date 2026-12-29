/**
 * @fileoverview Unit Test Sliding-Window Rate Limiter (Mitigasi Brute-Force & Spam).
 */

import { describe, expect, it } from 'vitest';
import { checkRateLimit } from '@/lib/server/rate-limit';

describe('Sliding-Window Rate Limiter', () => {
  it('TC-RL-01: Mengizinkan permintaan hingga batas maksimum lalu memblokir dengan retryAfterSeconds', () => {
    const scope = `test-scope-${Date.now()}`;
    const key = 'client-hash-1';

    expect(checkRateLimit(scope, key, 2, 10_000).allowed).toBe(true);
    expect(checkRateLimit(scope, key, 2, 10_000).allowed).toBe(true);

    const third = checkRateLimit(scope, key, 2, 10_000);
    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
