/**
 * @fileoverview POST `/api/attendance/checkin` — Verifikasi scan QR kamera HP anggota,
 * kalkulasi ROTG dari Jam Rapat Dimulai (`actual_start_at`), simpan DB + Outbox Google Sheets.
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyRotatingQrToken } from '@/lib/domain/qr-token';
import { calculateAttendanceRotg } from '@/lib/domain/rotg-calculator';
import type { ApiResponse, AttendanceRecordRow, AttendanceSessionRow } from '@/lib/domain/types';
import {
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
} from '@/lib/server/auth-guard';
import { getServerSecretsEnv } from '@/lib/server/env';
import { syncAttendanceRecordToSheets } from '@/lib/server/google-sheets-sync';
import { logger } from '@/lib/server/logger';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { qrCheckinSchema } from '@/lib/validation/schemas';

export interface CheckinReceiptData {
  recordId: string;
  sessionTitle: string;
  attendanceStatus: AttendanceRecordRow['attendance_status'];
  checkedInAt: string;
  actualStartAt: string | null;
  lateMinutes: number;
  rotgAmount: number;
  duesBillingMonth: string;
  sheetsSynced: boolean;
}

/**
 * Memproses check-in hasil scan QR kamera HP secara atomik dan fault-tolerant.
 * @param request - NextRequest berisi `{ sessionId, slot, signature }`.
 * @returns Respons JSON bukti presensi.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<CheckinReceiptData>>> {
  const startedAt = performance.now();
  const ipHash = getClientIpHash(request);

  try {
    const actor = await requireAuthenticatedMember();
    const limit = checkRateLimit('checkin', actor.userId, 20, 60_000);
    if (!limit.allowed) {
      throw new HttpApiError(429, 'RATE_LIMITED', 'Permintaan terlalu cepat, tunggu sejenak.');
    }

    const parsed = qrCheckinSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    let { data: session } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('id', parsed.sessionId)
      .maybeSingle<AttendanceSessionRow>();
    if (!session) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi rapat tidak ditemukan.');

    if (session.status === 'SCHEDULED' && Date.now() >= new Date(session.scheduled_start_at).getTime()) {
      const { data: activated } = await admin
        .from('attendance_sessions')
        .update({ status: 'ACTIVE', actual_start_at: session.scheduled_start_at })
        .eq('id', session.id)
        .eq('status', 'SCHEDULED')
        .select('*')
        .maybeSingle<AttendanceSessionRow>();
      if (activated) session = activated;
    }

    if (session.status === 'SCHEDULED') {
      throw new HttpApiError(403, 'SESSION_NOT_STARTED', 'Presensi belum dibuka.');
    }
    if (session.status === 'CLOSED') {
      throw new HttpApiError(403, 'SESSION_CLOSED', 'Presensi rapat ini telah ditutup.');
    }

    const { data: secretRow } = await admin
      .from('session_secrets')
      .select('hmac_secret, rotation_seconds')
      .eq('session_id', session.id)
      .single<{ hmac_secret: string; rotation_seconds: number }>();
    if (!secretRow) throw new Error('Kunci QR sesi tidak ditemukan.');

    const secrets = getServerSecretsEnv();
    const check = verifyRotatingQrToken({
      sessionId: session.id,
      slot: parsed.slot,
      signature: parsed.signature,
      sessionSecret: secretRow.hmac_secret,
      masterPepper: secrets.qrMasterPepper,
      rotationSeconds: secretRow.rotation_seconds,
      allowedPastSlots: 1,
    });

    if (!check.valid) {
      metric('attendance.checkin', 1, { outcome: 'invalid_qr' });
      logger.security('QR_VERIFY_FAILED', { userId: actor.userId, reason: check.reason, ipHash });
      throw new HttpApiError(
        400,
        check.reason ?? 'INVALID_QR',
        check.reason === 'TOKEN_EXPIRED'
          ? 'QR sudah berganti (~20 detik). Silakan arahkan kamera HP ke QR terbaru di layar Room.'
          : 'Kode QR tidak valid.'
      );
    }

    const { data: dup } = await admin
      .from('attendance_records')
      .select('id, attendance_status')
      .eq('session_id', session.id)
      .eq('user_id', actor.userId)
      .maybeSingle<{ id: string; attendance_status: string }>();
    if (dup) {
      throw new HttpApiError(409, 'ALREADY_CHECKED_IN', `Anda sudah tercatat (${dup.attendance_status}).`);
    }

    const nowIso = new Date().toISOString();
    const calc = calculateAttendanceRotg({
      sessionStatus: session.status,
      actualStartAt: session.actual_start_at,
      checkedInAt: nowIso,
      rules: {
        enabled: session.rotg_enabled,
        graceMinutes: session.grace_minutes,
        intervalMinutes: session.interval_minutes,
        penaltyPerInterval: session.penalty_per_interval,
        maxPenalty: session.max_penalty,
      },
    });

    const { data: inserted, error: insErr } = await admin
      .from('attendance_records')
      .insert({
        session_id: session.id,
        user_id: actor.userId,
        attendance_status: calc.attendanceStatus,
        checked_in_at: nowIso,
        late_minutes: calc.lateMinutes,
        rotg_amount: calc.rotgAmount,
        checkin_source: 'QR_SCAN',
        sync_status: 'PENDING',
      })
      .select('*')
      .single<AttendanceRecordRow>();
    if (insErr || !inserted) {
      if (insErr?.code === '23505') {
        throw new HttpApiError(409, 'ALREADY_CHECKED_IN', 'Kehadiran Anda sudah tercatat.');
      }
      throw new Error(insErr?.message ?? 'Gagal menyimpan presensi.');
    }

    const syncRes = await syncAttendanceRecordToSheets(inserted.id);
    await recordAuditLog({
      actorId: actor.userId,
      action: 'ATTENDANCE_QR_CHECKIN',
      targetType: 'ATTENDANCE_RECORD',
      targetId: inserted.id,
      metadata: { sessionId: session.id, rotgAmount: calc.rotgAmount },
      ipHash,
    });
    metric('attendance.checkin', 1, { outcome: 'success', status: calc.attendanceStatus });

    return NextResponse.json(
      {
        success: true,
        data: {
          recordId: inserted.id,
          sessionTitle: session.title,
          attendanceStatus: inserted.attendance_status,
          checkedInAt: nowIso,
          actualStartAt: session.actual_start_at,
          lateMinutes: inserted.late_minutes,
          rotgAmount: inserted.rotg_amount,
          duesBillingMonth: session.dues_billing_month,
          sheetsSynced: syncRes.synced,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/attendance/checkin');
  } finally {
    metric('attendance.checkin_duration_ms', Math.round(performance.now() - startedAt));
  }
}
