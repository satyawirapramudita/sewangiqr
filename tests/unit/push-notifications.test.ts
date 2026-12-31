/**
 * @fileoverview Unit tests untuk payload Web Push Notification (5 trigger & deep-link)
 * serta skema validasi Zod `pushSubscriptionSchema`.
 */

import { describe, expect, it } from 'vitest';
import { buildPushPayload } from '@/lib/server/push-notifications';
import { pushSubscriptionSchema, pushUnsubscribeSchema } from '@/lib/validation/schemas';

describe('Web Push Notification Payloads (5 Triggers)', () => {
  it('1. SESSION_CREATED mengarah ke /dashboard/sessions', () => {
    const payload = buildPushPayload('SESSION_CREATED', {
      sessionId: 'sess-1',
      sessionTitle: 'Rapat Koordinasi Mingguan',
      scheduledStartAt: '2027-01-07T00:00:00.000Z',
    });
    expect(payload.url).toBe('/dashboard/sessions');
    expect(payload.title).toContain('Rapat Baru');
    expect(payload.body).toContain('Rapat Koordinasi Mingguan');
  });

  it('2. SESSION_STARTED mengarah ke /dashboard/sessions', () => {
    const payload = buildPushPayload('SESSION_STARTED', {
      sessionId: 'sess-2',
      sessionTitle: 'Rapat Pleno KKN',
    });
    expect(payload.url).toBe('/dashboard/sessions');
    expect(payload.title).toContain('Rapat Dimulai');
    expect(payload.body).toContain('Rapat Pleno KKN');
  });

  it('3. SESSION_CLOSED mengarah ke /dashboard/sessions', () => {
    const payload = buildPushPayload('SESSION_CLOSED', {
      sessionId: 'sess-3',
      sessionTitle: 'Rapat Evaluasi',
    });
    expect(payload.url).toBe('/dashboard/sessions');
    expect(payload.title).toContain('Rapat Selesai');
    expect(payload.body).toContain('Rapat Evaluasi');
  });

  it('4. SESSION_ALPHA_FINE mengarah ke /dashboard/dues dan menampilkan nominal denda', () => {
    const payload = buildPushPayload('SESSION_ALPHA_FINE', {
      sessionId: 'sess-4',
      sessionTitle: 'Rapat Evaluasi',
      rotgAmount: 20000,
    });
    expect(payload.url).toBe('/dashboard/dues');
    expect(payload.title).toContain('ALPHA');
    expect(payload.body).toContain('Rp 20.000');
  });

  it('5. DUES_MARKED_PAID mengarah ke /dashboard/dues dan menampilkan periode bulan', () => {
    const payload = buildPushPayload('DUES_MARKED_PAID', {
      periodMonth: '2027-01',
    });
    expect(payload.url).toBe('/dashboard/dues');
    expect(payload.title).toContain('Lunas');
    expect(payload.body).toContain('Januari 2027');
  });
});

describe('Push Subscription Zod Validation', () => {
  it('menerima subscription HTTPS yang valid', () => {
    const parsed = pushSubscriptionSchema.parse({
      endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-123456',
      keys: {
        p256dh: 'BJTmwQgvyaDDZlTg0G5cO9f8LlsQs9cwpToE8s-x0CLQP8v7jGHJaFaK_sZVGZkENnyzgf',
        auth: 'sampleAuthKey1234',
      },
    });
    expect(parsed.endpoint).toContain('https://');
  });

  it('menolak endpoint non-HTTPS', () => {
    const res = pushSubscriptionSchema.safeParse({
      endpoint: 'http://insecure.example.com/push',
      keys: {
        p256dh: 'BJTmwQgvyaDDZlTg0G5cO9f8LlsQs9cwpToE8s-x0CLQP8v7jGHJaFaK_sZVGZkENnyzgf',
        auth: 'sampleAuthKey1234',
      },
    });
    expect(res.success).toBe(false);
  });

  it('memvalidasi payload unsubscribe', () => {
    expect(
      pushUnsubscribeSchema.safeParse({
        endpoint: 'https://fcm.googleapis.com/fcm/send/sample-token-123456',
      }).success
    ).toBe(true);
    expect(pushUnsubscribeSchema.safeParse({ endpoint: 'not-a-url' }).success).toBe(false);
  });
});
