/**
 * @fileoverview POST `/api/notifications/mark-sessions-seen` — Mencatat waktu terakhir
 * pengguna membuka halaman `/dashboard/sessions` agar Red Dot pada ikon Rapat langsung hilang.
 */

import { NextResponse } from 'next/server';
import type { ApiResponse } from '@/lib/domain/types';
import { handleApiRouteError, requireAuthenticatedMember } from '@/lib/server/auth-guard';
import { logger } from '@/lib/server/logger';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';

/**
 * Memperbarui kolom `profiles.last_seen_sessions_at` ke waktu server saat ini.
 * @returns Respons JSON berisi timestamp `seenAt`.
 */
export async function POST(): Promise<NextResponse<ApiResponse<{ seenAt: string }>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const admin = createSupabaseAdminClient();
    const seenAt = new Date().toISOString();

    const { error } = await admin
      .from('profiles')
      .update({ last_seen_sessions_at: seenAt })
      .eq('id', actor.userId);

    if (error) {
      logger.warn('MARK_SESSIONS_SEEN_WARN', { userId: actor.userId, message: error.message });
    }

    return NextResponse.json({ success: true, data: { seenAt } });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/notifications/mark-sessions-seen');
  }
}
