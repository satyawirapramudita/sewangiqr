/**
 * @fileoverview GET `/api/rooms/[code]/qr-token` — Menerbitkan gambar QR Code Dinamis (~20s)
 * serta Live ROTG Ticker selama status sesi `EARLY_CHECKIN` atau `ACTIVE`.
 */

import { NextResponse, type NextRequest } from 'next/server';
import QRCode from 'qrcode';
import { createRotatingQrToken } from '@/lib/domain/qr-token';
import { computeLiveProjectorRotgTicker } from '@/lib/domain/rotg-calculator';
import type { ApiResponse, AttendanceStatus, SessionStatus } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import { getServerSecretsEnv } from '@/lib/server/env';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { roomCodeParamSchema } from '@/lib/validation/schemas';
import { resolvePublicRoomSession } from '../route';

export interface PublicRoomAttendeeItem {
  id: string;
  fullName: string;
  division: string;
  attendanceStatus: AttendanceStatus;
  checkedInAt: string | null;
  lateMinutes: number;
}

export interface PublicQrTokenResponse {
  qrActive: boolean;
  status: SessionStatus;
  actualStartAt: string | null;
  attendeeCount: number;
  izinCount: number;
  attendees: PublicRoomAttendeeItem[];
  qrDataUrl: string | null;
  expiresAtIso: string | null;
  remainingSeconds: number | null;
  rotationSeconds: number;
  liveRotgTicker: { tone: 'teal' | 'green' | 'amber' | 'rose' | 'slate'; label: string };
}

/**
 * Mengembalikan gambar QR Dinamis terbaru dan daftar hadir live untuk layar Proyektor Room Publik.
 * @param request - NextRequest masuk.
 * @param context - Parameter `{ code }`.
 * @returns Respons JSON DataURL QR, sisa detik rotasi, dan daftar anggota yang sudah presensi.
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
    const { data: recRows } = await admin
      .from('attendance_records')
      .select('id, user_id, attendance_status, checked_in_at, late_minutes, created_at')
      .eq('session_id', session.id)
      .in('attendance_status', ['HADIR_TEPAT_WAKTU', 'HADIR_TOLERANSI', 'TERLAMBAT', 'IZIN'])
      .order('created_at', { ascending: false });

    const records = (recRows ?? []) as {
      id: string;
      user_id: string;
      attendance_status: AttendanceStatus;
      checked_in_at: string | null;
      late_minutes: number;
      created_at: string;
    }[];

    const userIds = Array.from(new Set(records.map((r) => r.user_id)));
    const profileMap = new Map<string, { full_name: string; division: string }>();
    if (userIds.length > 0) {
      const { data: profs } = await admin
        .from('profiles')
        .select('id, full_name, division')
        .in('id', userIds);
      for (const p of (profs ?? []) as { id: string; full_name: string; division: string }[]) {
        profileMap.set(p.id, { full_name: p.full_name, division: p.division });
      }
    }

    const attendees: PublicRoomAttendeeItem[] = records.map((r) => {
      const prof = profileMap.get(r.user_id);
      return {
        id: r.id,
        fullName: prof?.full_name ?? 'Anggota KKN',
        division: prof?.division ?? '-',
        attendanceStatus: r.attendance_status,
        checkedInAt: r.checked_in_at,
        lateMinutes: r.late_minutes,
      };
    });

    const attendeeCount = records.filter((r) => r.attendance_status !== 'IZIN').length;
    const izinCount = records.filter((r) => r.attendance_status === 'IZIN').length;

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
          attendeeCount,
          izinCount,
          attendees,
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
        attendeeCount,
        izinCount,
        attendees,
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
