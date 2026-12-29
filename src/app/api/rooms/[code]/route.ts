/**
 * @fileoverview GET `/api/rooms/[code]` — Lookup publik Room Presensi berdasarkan
 * Kode 4–6 Digit atau Generated Link Slug, lengkap dengan Live ROTG Ticker Proyektor.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { computeLiveProjectorRotgTicker } from '@/lib/domain/rotg-calculator';
import type { ApiResponse, AttendanceSessionRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { roomCodeParamSchema } from '@/lib/validation/schemas';

export interface PublicRoomMetadata {
  id: string;
  title: string;
  description: string | null;
  divisionScope: string;
  creatorName: string;
  roomCode: string;
  roomSlug: string;
  status: AttendanceSessionRow['status'];
  scheduledStartAt: string;
  actualStartAt: string | null;
  closedAt: string | null;
  rotgEnabled: boolean;
  graceMinutes: number;
  intervalMinutes: number;
  penaltyPerInterval: number;
  maxPenalty: number;
  attendeeCount: number;
  izinCount: number;
  liveRotgTicker: { tone: 'teal' | 'green' | 'amber' | 'rose' | 'slate'; label: string };
}

/**
 * Mencari sesi rapat via Kode 4–6 digit atau slug serta mengaktifkan otomatis bila jadwal tiba.
 * @param codeOrSlug - Kode 4–6 digit atau slug URL.
 * @returns Baris AttendanceSessionRow atau `null`.
 */
export async function resolvePublicRoomSession(
  codeOrSlug: string
): Promise<AttendanceSessionRow | null> {
  const admin = createSupabaseAdminClient();
  const trimmed = codeOrSlug.trim();
  let session: AttendanceSessionRow | null = null;

  if (/^[a-zA-Z0-9]{4,6}$/.test(trimmed)) {
    const { data: openMatch } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('room_code', trimmed.toUpperCase())
      .neq('status', 'CLOSED')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<AttendanceSessionRow>();
    session = openMatch;
    if (!session) {
      const { data: anyMatch } = await admin
        .from('attendance_sessions')
        .select('*')
        .eq('room_code', trimmed.toUpperCase())
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle<AttendanceSessionRow>();
      session = anyMatch;
    }
  }

  if (!session) {
    const { data: slugMatch } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('room_slug', trimmed.toLowerCase())
      .maybeSingle<AttendanceSessionRow>();
    session = slugMatch;
  }

  if (
    session &&
    session.status === 'SCHEDULED' &&
    Date.now() >= new Date(session.scheduled_start_at).getTime()
  ) {
    const { data: activated } = await admin
      .from('attendance_sessions')
      .update({ status: 'ACTIVE', actual_start_at: session.scheduled_start_at })
      .eq('id', session.id)
      .eq('status', 'SCHEDULED')
      .select('*')
      .maybeSingle<AttendanceSessionRow>();
    if (activated) session = activated;
  }

  return session;
}

/**
 * Mengembalikan metadata publik Room Presensi dan status Live ROTG Ticker.
 * @param request - NextRequest masuk.
 * @param context - Parameter rute `{ code }`.
 * @returns Respons JSON metadata Room Publik.
 */
export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> }
): Promise<NextResponse<ApiResponse<PublicRoomMetadata>>> {
  const limit = checkRateLimit('room-lookup', getClientIpHash(request), 30, 60_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: `Tunggu ${limit.retryAfterSeconds} detik.` } },
      { status: 429 }
    );
  }

  try {
    const { code } = await context.params;
    const session = await resolvePublicRoomSession(roomCodeParamSchema.parse(code));
    if (!session) {
      throw new HttpApiError(404, 'ROOM_NOT_FOUND', 'Room presensi tidak ditemukan.');
    }

    const admin = createSupabaseAdminClient();
    const [{ count: attendeeCount }, { count: izinCount }, { data: creator }] = await Promise.all([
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
      admin
        .from('profiles')
        .select('full_name')
        .eq('id', session.created_by)
        .maybeSingle<{ full_name: string }>(),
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

    return NextResponse.json({
      success: true,
      data: {
        id: session.id,
        title: session.title,
        description: session.description,
        divisionScope: session.division_scope,
        creatorName: creator?.full_name ?? 'Host Rapat',
        roomCode: session.room_code,
        roomSlug: session.room_slug,
        status: session.status,
        scheduledStartAt: session.scheduled_start_at,
        actualStartAt: session.actual_start_at,
        closedAt: session.closed_at,
        rotgEnabled: session.rotg_enabled,
        graceMinutes: session.grace_minutes,
        intervalMinutes: session.interval_minutes,
        penaltyPerInterval: session.penalty_per_interval,
        maxPenalty: session.max_penalty,
        attendeeCount: attendeeCount ?? 0,
        izinCount: izinCount ?? 0,
        liveRotgTicker,
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/rooms/[code]');
  }
}
