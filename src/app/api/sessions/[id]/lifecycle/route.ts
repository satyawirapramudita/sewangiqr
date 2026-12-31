/**
 * @fileoverview POST `/api/sessions/[id]/lifecycle` — Kontrol manual siklus sesi:
 * `OPEN_EARLY_CHECKIN`, `START_MEETING`, `RESET_ACTUAL_START` (+ rekalkulasi), `CLOSE_SESSION`.
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import {
  calculateAlphaRotg,
  calculateAttendanceRotg,
  deriveJakartaBillingPeriods,
} from '@/lib/domain/rotg-calculator';
import type { ApiResponse, AttendanceRecordRow, AttendanceSessionRow } from '@/lib/domain/types';
import {
  assertSessionManagerOrPsdm,
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
} from '@/lib/server/auth-guard';
import { syncAttendanceRecordToSheets } from '@/lib/server/google-sheets-sync';
import {
  notifySessionClosedWithAlphas,
  notifySessionStarted,
} from '@/lib/server/push-notifications';
import { getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { sessionLifecycleSchema } from '@/lib/validation/schemas';

/**
 * Mengubah status siklus hidup sesi presensi secara manual.
 * @param request - NextRequest berisi `{ action }`.
 * @param context - Parameter UUID sesi `{ id }`.
 * @returns Respons JSON sesi terbaru.
 */
export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<AttendanceSessionRow>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const { id } = await context.params;
    const { action } = sessionLifecycleSchema.parse(await request.json());

    const admin = createSupabaseAdminClient();
    const { data: session } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle<AttendanceSessionRow>();
    if (!session) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');

    assertSessionManagerOrPsdm(session.created_by, actor);
    if (session.status === 'CLOSED') {
      throw new HttpApiError(400, 'SESSION_CLOSED', 'Sesi sudah ditutup secara permanen.');
    }

    const nowIso = new Date().toISOString();
    let patch: Partial<AttendanceSessionRow> = {};

    if (action === 'OPEN_EARLY_CHECKIN') {
      if (session.status !== 'SCHEDULED') {
        throw new HttpApiError(400, 'INVALID_TRANSITION', 'Early Check-in hanya dibuka dari status SCHEDULED.');
      }
      patch = { status: 'EARLY_CHECKIN', early_checkin_opened_at: nowIso, actual_start_at: null };
    } else if (action === 'START_MEETING') {
      if (session.status === 'ACTIVE') {
        throw new HttpApiError(400, 'ALREADY_ACTIVE', 'Rapat sudah berstatus Aktif.');
      }
      const p = deriveJakartaBillingPeriods(nowIso);
      patch = { status: 'ACTIVE', actual_start_at: nowIso, period_month: p.periodMonth, dues_billing_month: p.duesBillingMonth };
    } else if (action === 'RESET_ACTUAL_START') {
      if (session.status !== 'ACTIVE') {
        throw new HttpApiError(400, 'NOT_ACTIVE', 'Geser jam mulai hanya berlaku pada sesi Aktif.');
      }
      const p = deriveJakartaBillingPeriods(nowIso);
      patch = { actual_start_at: nowIso, period_month: p.periodMonth, dues_billing_month: p.duesBillingMonth };
    } else if (action === 'CLOSE_SESSION') {
      patch = { status: 'CLOSED', closed_at: nowIso, closed_by: actor.userId };
    }

    const { data: updated, error } = await admin
      .from('attendance_sessions')
      .update(patch)
      .eq('id', session.id)
      .select('*')
      .single<AttendanceSessionRow>();
    if (error || !updated) throw new Error(error?.message ?? 'Gagal perbarui sesi.');

    if (action === 'RESET_ACTUAL_START') {
      const { data: scans } = await admin
        .from('attendance_records')
        .select('*')
        .eq('session_id', session.id)
        .eq('checkin_source', 'QR_SCAN');
      for (const r of (scans ?? []) as AttendanceRecordRow[]) {
        if (!r.checked_in_at) continue;
        const recalc = calculateAttendanceRotg({
          sessionStatus: 'ACTIVE',
          actualStartAt: nowIso,
          checkedInAt: r.checked_in_at,
          rules: {
            enabled: updated.rotg_enabled,
            graceMinutes: updated.grace_minutes,
            intervalMinutes: updated.interval_minutes,
            penaltyPerInterval: updated.penalty_per_interval,
            maxPenalty: updated.max_penalty,
          },
        });
        await admin
          .from('attendance_records')
          .update({
            attendance_status: recalc.attendanceStatus,
            late_minutes: recalc.lateMinutes,
            rotg_amount: recalc.rotgAmount,
            sync_status: 'PENDING',
          })
          .eq('id', r.id);
        await syncAttendanceRecordToSheets(r.id);
      }
    }

    if (action === 'CLOSE_SESSION') {
      const [{ data: activeProfiles }, { data: existingRecords }] = await Promise.all([
        admin.from('profiles').select('id').eq('is_active', true),
        admin
          .from('attendance_records')
          .select('user_id, attendance_status')
          .eq('session_id', session.id),
      ]);

      const existingRows = (existingRecords ?? []) as Array<{
        user_id: string;
        attendance_status: string;
      }>;
      const recordedIds = new Set(existingRows.map((r) => r.user_id));
      const missingUserIds = ((activeProfiles ?? []) as { id: string }[])
        .map((p) => p.id)
        .filter((uid) => !recordedIds.has(uid));

      const alphaRotg = calculateAlphaRotg({
        enabled: updated.rotg_enabled,
        graceMinutes: updated.grace_minutes,
        intervalMinutes: updated.interval_minutes,
        penaltyPerInterval: updated.penalty_per_interval,
        maxPenalty: updated.max_penalty,
      });

      if (missingUserIds.length > 0) {
        const rowsToInsert = missingUserIds.map((uid) => ({
          session_id: session.id,
          user_id: uid,
          attendance_status: 'ALPHA' as const,
          izin_type: null,
          notes: 'Tidak melakukan presensi sebelum sesi ditutup',
          checked_in_at: null,
          late_minutes: 0,
          rotg_amount: alphaRotg,
          checkin_source: 'MANUAL_ALPHA' as const,
          sync_status: 'PENDING' as const,
          recorded_by: actor.userId,
        }));

        const { data: insertedAlphas } = await admin
          .from('attendance_records')
          .upsert(rowsToInsert, { onConflict: 'session_id,user_id', ignoreDuplicates: true })
          .select('id');

        await Promise.all(
          ((insertedAlphas ?? []) as { id: string }[]).map((row) =>
            syncAttendanceRecordToSheets(row.id)
          )
        );
      }

      const presentOrIzinUserIds = existingRows
        .filter((r) => r.attendance_status !== 'ALPHA')
        .map((r) => r.user_id);
      const existingAlphaUserIds = existingRows
        .filter((r) => r.attendance_status === 'ALPHA')
        .map((r) => r.user_id);
      const allAlphaUserIds = Array.from(new Set([...missingUserIds, ...existingAlphaUserIds]));

      await notifySessionClosedWithAlphas({
        sessionId: updated.id,
        sessionTitle: updated.title,
        presentOrIzinUserIds,
        alphaUserIds: allAlphaUserIds,
        alphaRotgAmount: alphaRotg,
      });
    }

    if (action === 'START_MEETING') {
      await notifySessionStarted({ id: updated.id, title: updated.title });
    }

    await recordAuditLog({
      actorId: actor.userId,
      action: `SESSION_${action}`,
      targetType: 'SESSION',
      targetId: session.id,
      ipHash: getClientIpHash(request),
    });
    metric('sessions.lifecycle', 1, { action });

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/sessions/[id]/lifecycle');
  }
}
