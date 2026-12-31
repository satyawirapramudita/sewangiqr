/**
 * @fileoverview `/api/notifications/subscribe` (POST & DELETE) — Mendaftarkan atau
 * menghapus langganan Web Push (Desktop Browser & Mobile PWA) milik pengguna terautentikasi.
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse } from '@/lib/domain/types';
import { handleApiRouteError, requireAuthenticatedMember } from '@/lib/server/auth-guard';
import { logger } from '@/lib/server/logger';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { pushSubscriptionSchema, pushUnsubscribeSchema } from '@/lib/validation/schemas';

/**
 * Menyimpan atau memperbarui Web Push subscription milik pengguna aktif.
 * @param request - NextRequest berisi `{ endpoint, keys: { p256dh, auth } }`.
 * @returns Respons JSON status penyimpanan.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ subscribed: true }>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const parsed = pushSubscriptionSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    const userAgent = request.headers.get('user-agent')?.slice(0, 240) ?? null;

    const { error } = await admin.from('push_subscriptions').upsert(
      {
        user_id: actor.userId,
        endpoint: parsed.endpoint,
        p256dh: parsed.keys.p256dh,
        auth: parsed.keys.auth,
        user_agent: userAgent,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'endpoint' }
    );

    if (error) {
      throw new Error(`Gagal menyimpan langganan notifikasi: ${error.message}`);
    }

    metric('push.subscription.updated', 1, { action: 'subscribe', outcome: 'success' });
    logger.info('PUSH_SUBSCRIPTION_SAVED', { userId: actor.userId });

    return NextResponse.json({ success: true, data: { subscribed: true } });
  } catch (err) {
    metric('push.subscription.updated', 1, { action: 'subscribe', outcome: 'error' });
    return handleApiRouteError(err, 'POST /api/notifications/subscribe');
  }
}

/**
 * Menghapus Web Push subscription milik pengguna aktif pada perangkat ini.
 * @param request - NextRequest berisi `{ endpoint }`.
 * @returns Respons JSON status penghapusan.
 */
export async function DELETE(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ subscribed: false }>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const parsed = pushUnsubscribeSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    const { error } = await admin
      .from('push_subscriptions')
      .delete()
      .eq('user_id', actor.userId)
      .eq('endpoint', parsed.endpoint);

    if (error) {
      throw new Error(`Gagal menghapus langganan notifikasi: ${error.message}`);
    }

    metric('push.subscription.updated', 1, { action: 'unsubscribe', outcome: 'success' });
    logger.info('PUSH_SUBSCRIPTION_REMOVED', { userId: actor.userId });

    return NextResponse.json({ success: true, data: { subscribed: false } });
  } catch (err) {
    metric('push.subscription.updated', 1, { action: 'unsubscribe', outcome: 'error' });
    return handleApiRouteError(err, 'DELETE /api/notifications/subscribe');
  }
}
