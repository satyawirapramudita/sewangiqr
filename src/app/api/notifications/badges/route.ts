/**
 * @fileoverview GET `/api/notifications/badges` — Mengambil status Red Dot in-app
 * untuk ikon `Rapat` dan `Denda` serta VAPID public key untuk pendaftaran Web Push.
 */

import { NextResponse } from 'next/server';
import type { ApiResponse } from '@/lib/domain/types';
import { handleApiRouteError, requireAuthenticatedMember } from '@/lib/server/auth-guard';
import { getVapidEnvOrNull } from '@/lib/server/env';
import { logger } from '@/lib/server/logger';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';

export interface NotificationBadgesPayload {
  hasSessionsDot: boolean;
  hasDuesDot: boolean;
  vapidPublicKey: string | null;
}

/**
 * Menghitung apakah Red Dot pada ikon `Rapat` dan `Denda` harus ditampilkan bagi pengguna aktif.
 * - `hasSessionsDot`: true jika ada rapat baru dibuat atau rapat dimulai setelah `last_seen_sessions_at`.
 * - `hasDuesDot`: true jika ada periode bulan dengan total denda ROTG > 0 yang belum ditandai lunas.
 *
 * @returns Respons JSON status Red Dot dan kunci publik VAPID.
 */
export async function GET(): Promise<NextResponse<ApiResponse<NotificationBadgesPayload>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const admin = createSupabaseAdminClient();

    const [profileSeenRes, latestSessionsRes, fineRecordsRes, paymentsRes] = await Promise.all([
      admin
        .from('profiles')
        .select('last_seen_sessions_at')
        .eq('id', actor.userId)
        .maybeSingle<{ last_seen_sessions_at?: string | null }>(),
      admin
        .from('attendance_sessions')
        .select('created_at, actual_start_at, status')
        .neq('status', 'CLOSED')
        .order('created_at', { ascending: false })
        .limit(15),
      admin
        .from('attendance_records')
        .select('rotg_amount, session:attendance_sessions!inner(period_month)')
        .eq('user_id', actor.userId)
        .gt('rotg_amount', 0),
      admin
        .from('monthly_dues_payments')
        .select('period_month, is_paid')
        .eq('user_id', actor.userId)
        .eq('is_paid', true),
    ]);

    // 1. Hitung Red Dot Rapat (baru dibuat atau baru mulai)
    let hasSessionsDot = false;
    if (profileSeenRes.error) {
      logger.warn('BADGES_LAST_SEEN_QUERY_WARN', { message: profileSeenRes.error.message });
    } else {
      const lastSeenIso = profileSeenRes.data?.last_seen_sessions_at ?? null;
      const lastSeenMs = lastSeenIso ? new Date(lastSeenIso).getTime() : 0;
      const sessions = (latestSessionsRes.data ?? []) as Array<{
        created_at: string;
        actual_start_at: string | null;
        status: string;
      }>;

      for (const s of sessions) {
        const createdMs = new Date(s.created_at).getTime();
        const startedMs = s.actual_start_at ? new Date(s.actual_start_at).getTime() : 0;
        const latestEventMs = Math.max(
          Number.isFinite(createdMs) ? createdMs : 0,
          Number.isFinite(startedMs) ? startedMs : 0
        );
        if (latestEventMs > lastSeenMs) {
          hasSessionsDot = true;
          break;
        }
      }
    }

    // 2. Hitung Red Dot Denda (ada denda > 0 di periode mana pun yang belum lunas)
    const paidMonths = new Set(
      ((paymentsRes.data ?? []) as Array<{ period_month: string; is_paid: boolean }>)
        .filter((p) => p.is_paid)
        .map((p) => p.period_month)
    );

    const unpaidFineMonths = new Set<string>();
    for (const row of (fineRecordsRes.data ?? []) as Array<{
      rotg_amount: number;
      session: { period_month: string } | Array<{ period_month: string }>;
    }>) {
      const sessionObj = Array.isArray(row.session) ? row.session[0] : row.session;
      const periodMonth = sessionObj?.period_month;
      if (row.rotg_amount > 0 && periodMonth && !paidMonths.has(periodMonth)) {
        unpaidFineMonths.add(periodMonth);
      }
    }

    const hasDuesDot = unpaidFineMonths.size > 0;
    const vapid = getVapidEnvOrNull();

    return NextResponse.json({
      success: true,
      data: {
        hasSessionsDot,
        hasDuesDot,
        vapidPublicKey: vapid?.publicKey ?? null,
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/notifications/badges');
  }
}
