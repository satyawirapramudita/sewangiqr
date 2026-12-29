/**
 * @fileoverview GET `/api/rooms/[code]/qr-token` — Menerbitkan gambar QR Code Dinamis (~20s)
 * serta Live ROTG Ticker selama status sesi `EARLY_CHECKIN` atau `ACTIVE`.
 */

import { NextResponse, type NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { createRotatingQrToken } from '@/lib/domain/qr-token';
import { computeLiveProjectorRotgTicker } from '@/lib/domain/rotg-calculator';
import type { ApiResponse, SessionStatus } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import { getServerSecretsEnv } from '@/lib/server/env';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { roomCodeParamSchema } from '@/lib/validation/schemas';
import { resolvePublicRoomSession } from '../route';

export interface PublicQrTokenResponse {
  qrActive: boolean;
  status: SessionStatus;
  actualStartAt: string | null;
  attendeeCount: number;
  izinCount: number;
  qrDataUrl: string | null;
  expiresAtIso: string | null;
  remainingSeconds: number | null;
  rotationSeconds: number;
  liveRotgTicker: { tone: 'teal' | 'green' | 'amber' | 'rose' | 'slate'; label: string };
}

/**
 * Mengembalikan gambar QR Dinamis terbaru untuk layar Proyektor Room Publik.
 * @param request - NextRequest masuk.
 * @param context - Parameter `{ code }`.
 * @returns Respons JSON DataURL QR dan sisa detik rotasi.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse<ApiResponse<PublicQrTokenResponse>>> {
  const limit = checkRateLimit('room-qr-poll', getClientIpHash(request), 60, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: 'Terlalu cepat.' } },
      { status: 429 }
    );
  }

  try {
    const { code } = await context.params;
    const session = await resolvePublicRoomSession(roomCodeParamSchema.parse(code));
    if (!session) throw new HttpApiError(404, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.');

    const admin = createSupabaseAdminClient();
    const [{ count: attendeeCount }, { count: izinCount }] = await Promise.all([
      admin
        .from('attendance_records')
        .select('id', { count: 'exact', head: true })
        .eq('session_id', session.id)
        .in('attendance_status', ['HADIR_TEPAT_WAKTU', 'HADIR_TOLERANSI', 'TERLAMBAT']),
      admin
        .from('attendance_records')
        .select('id', { count: 'exact', head: true })
        .eq('session_id', session.id)
        .eq('attendance_status', 'IZIN'),
    ]);

    const liveRotgTicker = computeLiveProjectorRotgTicker({
      sessionStatus: session.status,
      actualStartAt: session.actual_start_at,
      rules: {
        enabled: session.rotg_enabled,
        graceMinutes: session.grace_minutes,
        intervalMinutes: session.interval_minutes,
        penaltyPerInterval: session.penalty_per_interval,
        maxPenalty: session.max_penalty,
      },
    });

    if (session.status === 'SCHEDULED' || session.status === 'CLOSED') {
      return NextResponse.json({
        success: true,
        data: {
          qrActive: false,
          status: session.status,
          actualStartAt: session.actual_start_at,
          attendeeCount: attendeeCount ?? 0,
          izinCount: izinCount ?? 0,
          qrDataUrl: null,
          expiresAtIso: null,
          remainingSeconds: null,
          rotationSeconds: 20,
          liveRotgTicker,
        },
      });
    }

    const { data: secretRow } = await admin
      .from('session_secrets')
      .select('hmac_secret, rotation_seconds')
      .eq('session_id', session.id)
      .single<{ hmac_secret: string; rotation_seconds: number }>();
    if (!secretRow) throw new Error('Kunci QR sesi tidak ditemukan.');

    const secrets = getServerSecretsEnv();
    const token = createRotatingQrToken({
      sessionId: session.id,
      sessionSecret: secretRow.hmac_secret,
      masterPepper: secrets.qrMasterPepper,
      appBaseUrl: request.nextUrl.origin || secrets.appBaseUrl,
      rotationSeconds: secretRow.rotation_seconds,
    });

    const qrDataUrl = await QRCode.toDataURL(token.checkinUrl, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 380,
      color: { dark: '#0f172a', light: '#ffffff' },
    });

    return NextResponse.json({
      success: true,
      data: {
        qrActive: true,
        status: session.status,
        actualStartAt: session.actual_start_at,
        attendeeCount: attendeeCount ?? 0,
        izinCount: izinCount ?? 0,
        qrDataUrl,
        expiresAtIso: token.expiresAtIso,
        remainingSeconds: token.remainingSeconds,
        rotationSeconds: token.rotationSeconds,
        liveRotgTicker,
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/rooms/[code]/qr-token');
  }
}
