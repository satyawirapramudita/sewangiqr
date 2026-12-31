/**
 * @fileoverview PUT `/api/attendance/manual-status` — Penetapan status `IZIN` (Rp 0) atau `ALPHA`.
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import { calculateAlphaRotg } from '@/lib/domain/rotg-calculator';
import type { ApiResponse, AttendanceRecordRow, AttendanceSessionRow } from '@/lib/domain/types';
import {
  assertSessionManagerOrPsdm,
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
} from '@/lib/server/auth-guard';
import { syncAttendanceRecordToSheets } from '@/lib/server/google-sheets-sync';
import { notifyManualAlphaFine } from '@/lib/server/push-notifications';
import { getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { manualAttendanceStatusSchema } from '@/lib/validation/schemas';

/**
 * Menetapkan status `IZIN` (bebas ROTG = Rp 0) atau `ALPHA` untuk anggota pada suatu sesi.
 * @param request - NextRequest payload `manualAttendanceStatusSchema`.
 * @returns Respons JSON catatan presensi terbaru.
 */
export async function PUT(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ record: AttendanceRecordRow; sheetsSynced: boolean }>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const parsed = manualAttendanceStatusSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    const { data: session } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('id', parsed.sessionId)
      .maybeSingle<AttendanceSessionRow>();
    if (!session) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
    assertSessionManagerOrPsdm(session.created_by, actor);

    const { data: existing } = await admin
      .from('attendance_records')
      .select('id')
      .eq('session_id', session.id)
      .eq('user_id', parsed.userId)
      .maybeSingle<{ id: string }>();

    const isIzin = parsed.attendanceStatus === 'IZIN';
    const rotgAmount = isIzin
      ? 0
      : calculateAlphaRotg({
          enabled: session.rotg_enabled,
          graceMinutes: session.grace_minutes,
          intervalMinutes: session.interval_minutes,
          penaltyPerInterval: session.penalty_per_interval,
          maxPenalty: session.max_penalty,
        });

    const payload = {
      attendance_status: parsed.attendanceStatus,
      izin_type: isIzin ? (parsed.izinType ?? 'IZIN_JAUH_HARI') : null,
      notes: parsed.notes ?? null,
      checked_in_at: null,
      late_minutes: 0,
      rotg_amount: rotgAmount,
      checkin_source: isIzin ? 'MANUAL_IZIN' : 'MANUAL_ALPHA',
      sync_status: 'PENDING',
      recorded_by: actor.userId,
    };

    const { data: saved, error } = existing
      ? await admin.from('attendance_records').update(payload).eq('id', existing.id).select('*').single<AttendanceRecordRow>()
      : await admin
          .from('attendance_records')
          .insert({ session_id: session.id, user_id: parsed.userId, ...payload })
          .select('*')
          .single<AttendanceRecordRow>();
    if (error || !saved) throw new Error(error?.message ?? 'Gagal menyimpan status.');

    const syncRes = await syncAttendanceRecordToSheets(saved.id);
    await recordAuditLog({
      actorId: actor.userId,
      action: `ATTENDANCE_SET_${parsed.attendanceStatus}`,
      targetType: 'ATTENDANCE_RECORD',
      targetId: saved.id,
      metadata: { targetUserId: parsed.userId, rotgAmount },
      ipHash: getClientIpHash(request),
    });
    metric('attendance.manual_status', 1, { status: parsed.attendanceStatus });

    if (parsed.attendanceStatus === 'ALPHA') {
      await notifyManualAlphaFine({
        userId: parsed.userId,
        sessionId: session.id,
        sessionTitle: session.title,
        rotgAmount,
      });
    }

    return NextResponse.json({ success: true, data: { record: saved, sheetsSynced: syncRes.synced } });
  } catch (err) {
    return handleApiRouteError(err, 'PUT /api/attendance/manual-status');
  }
}
