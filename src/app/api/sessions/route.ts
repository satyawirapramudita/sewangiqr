/**
 * @fileoverview `/api/sessions` (GET & POST) — Daftar jadwal rapat & pembuatan jadwal baru
 * oleh anggota mana pun, Bendahara, maupun Admin PSDM (+ fallback aturan awal ROTG).
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import {
  generateRoomCode,
  generateRoomSlug,
  generateSessionHmacSecret,
} from '@/lib/domain/qr-token';
import { deriveJakartaBillingPeriods, resolveRotgConfig } from '@/lib/domain/rotg-calculator';
import {
  DEFAULT_PSDM_ROTG_RULES,
  type ApiResponse,
  type AttendanceRecordRow,
  type AttendanceSessionRow,
  type OrgSettingsRow,
  type RotgRulesConfig,
} from '@/lib/domain/types';
import {
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
  requirePsdmAdmin,
} from '@/lib/server/auth-guard';
import { notifySessionCreated, notifySessionStarted } from '@/lib/server/push-notifications';
import { getClientIpHash } from '@/lib/server/rate-limit';
import { syncManySessionsAutoStartIfDue } from '@/lib/server/session-auto-start';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { createSessionSchema } from '@/lib/validation/schemas';

export interface SessionListItem extends AttendanceSessionRow {
  creatorName: string;
  myAttendance: Pick<
    AttendanceRecordRow,
    'attendance_status' | 'late_minutes' | 'rotg_amount' | 'checked_in_at'
  > | null;
}

export interface SessionsListPayload {
  sessions: SessionListItem[];
  orgDefaultRotg: RotgRulesConfig;
  canCreateSession: boolean;
}

/**
 * Mengambil seluruh daftar sesi rapat beserta status presensi pengguna yang sedang login.
 * @returns Respons JSON daftar sesi dan aturan default ROTG.
 */
export async function GET(): Promise<NextResponse<ApiResponse<SessionsListPayload>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const admin = createSupabaseAdminClient();

    const [{ data: sessions, error }, { data: orgRow }, { data: myRecords }] = await Promise.all([
      admin
        .from('attendance_sessions')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(60),
      admin.from('org_settings').select('*').eq('id', 1).maybeSingle<OrgSettingsRow>(),
      admin
        .from('attendance_records')
        .select('session_id, attendance_status, late_minutes, rotg_amount, checked_in_at')
        .eq('user_id', actor.userId),
    ]);
    if (error) throw new Error(error.message);

    const list = await syncManySessionsAutoStartIfDue((sessions ?? []) as AttendanceSessionRow[]);
    const creatorIds = Array.from(new Set(list.map((s) => s.created_by)));
    const creatorMap = new Map<string, string>();
    if (creatorIds.length > 0) {
      const { data: creators } = await admin
        .from('profiles')
        .select('id, full_name')
        .in('id', creatorIds);
      for (const c of creators ?? []) creatorMap.set(c.id as string, c.full_name as string);
    }

    const recMap = new Map<
      string,
      Pick<AttendanceRecordRow, 'attendance_status' | 'late_minutes' | 'rotg_amount' | 'checked_in_at'>
    >();
    for (const r of myRecords ?? []) {
      recMap.set(r.session_id as string, {
        attendance_status: r.attendance_status as AttendanceRecordRow['attendance_status'],
        late_minutes: r.late_minutes as number,
        rotg_amount: r.rotg_amount as number,
        checked_in_at: (r.checked_in_at as string | null) ?? null,
      });
    }

    const orgDefaultRotg: RotgRulesConfig = orgRow
      ? {
          enabled: orgRow.default_rotg_enabled,
          graceMinutes: orgRow.default_grace_minutes,
          intervalMinutes: orgRow.default_interval_minutes,
          penaltyPerInterval: orgRow.default_penalty_per_interval,
          maxPenalty: orgRow.default_max_penalty,
        }
      : { ...DEFAULT_PSDM_ROTG_RULES };

    return NextResponse.json({
      success: true,
      data: {
        sessions: list.map((s) => ({
          ...s,
          creatorName: creatorMap.get(s.created_by) ?? 'Anggota KKN',
          myAttendance: recMap.get(s.id) ?? null,
        })),
        orgDefaultRotg,
        canCreateSession: actor.profile.role === 'ADMIN_PSDM',
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/sessions');
  }
}

/**
 * Membuat jadwal sesi presensi baru lengkap dengan Kode 4 digit, Link Room, dan kunci QR
 * (eksklusif untuk peran `ADMIN_PSDM`).
 * @param request - NextRequest payload `createSessionSchema`.
 * @returns Respons JSON sesi baru.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<AttendanceSessionRow>>> {
  try {
    const actor = await requirePsdmAdmin();
    const parsed = createSessionSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    const { data: orgRow } = await admin
      .from('org_settings')
      .select('*')
      .eq('id', 1)
      .maybeSingle<OrgSettingsRow>();

    const orgDefaults: Partial<RotgRulesConfig> | undefined = orgRow
      ? {
          enabled: orgRow.default_rotg_enabled,
          graceMinutes: orgRow.default_grace_minutes,
          intervalMinutes: orgRow.default_interval_minutes,
          penaltyPerInterval: orgRow.default_penalty_per_interval,
          maxPenalty: orgRow.default_max_penalty,
        }
      : undefined;

    const finalRotg = parsed.useDefaultRotg
      ? resolveRotgConfig(undefined, orgDefaults)
      : resolveRotgConfig(parsed.rotgConfig, orgDefaults);

    let roomCode = parsed.customRoomCode ? parsed.customRoomCode.toUpperCase() : '';
    if (roomCode) {
      const { data: conflict } = await admin
        .from('attendance_sessions')
        .select('id')
        .eq('room_code', roomCode)
        .neq('status', 'CLOSED')
        .maybeSingle<{ id: string }>();
      if (conflict) {
        throw new HttpApiError(409, 'ROOM_CODE_IN_USE', `Kode '${roomCode}' sedang digunakan.`);
      }
    } else {
      for (let i = 0; i < 6; i += 1) {
        const candidate = generateRoomCode(parsed.codeLength);
        const { data: conflict } = await admin
          .from('attendance_sessions')
          .select('id')
          .eq('room_code', candidate)
          .neq('status', 'CLOSED')
          .maybeSingle<{ id: string }>();
        if (!conflict) {
          roomCode = candidate;
          break;
        }
      }
      if (!roomCode) throw new Error('Gagal menghasilkan kode room unik.');
    }

    const scheduledIso = new Date(parsed.scheduledStartAt).toISOString();
    const isAlreadyDue = Date.now() >= new Date(scheduledIso).getTime();
    const periods = deriveJakartaBillingPeriods(scheduledIso);

    const { data: created, error: insErr } = await admin
      .from('attendance_sessions')
      .insert({
        title: parsed.title,
        description: parsed.description ?? null,
        division_scope: parsed.divisionScope,
        room_code: roomCode,
        room_slug: generateRoomSlug(parsed.title),
        status: isAlreadyDue ? 'ACTIVE' : 'SCHEDULED',
        scheduled_start_at: scheduledIso,
        actual_start_at: isAlreadyDue ? scheduledIso : null,
        period_month: periods.periodMonth,
        dues_billing_month: periods.duesBillingMonth,
        rotg_enabled: finalRotg.enabled,
        grace_minutes: finalRotg.graceMinutes,
        interval_minutes: finalRotg.intervalMinutes,
        penalty_per_interval: finalRotg.penaltyPerInterval,
        max_penalty: finalRotg.maxPenalty,
        created_by: actor.userId,
      })
      .select('*')
      .single<AttendanceSessionRow>();
    if (insErr || !created) throw new Error(insErr?.message ?? 'Gagal menyimpan sesi.');

    const { error: secErr } = await admin.from('session_secrets').insert({
      session_id: created.id,
      hmac_secret: generateSessionHmacSecret(),
      rotation_seconds: 20,
    });
    if (secErr) {
      await admin.from('attendance_sessions').delete().eq('id', created.id);
      throw new Error(secErr.message);
    }

    await recordAuditLog({
      actorId: actor.userId,
      action: 'SESSION_CREATED',
      targetType: 'SESSION',
      targetId: created.id,
      metadata: { roomCode: created.room_code },
      ipHash: getClientIpHash(request),
    });
    metric('sessions.created', 1, { outcome: 'success' });

    if (isAlreadyDue) {
      await notifySessionStarted({ id: created.id, title: created.title });
    } else {
      await notifySessionCreated({
        id: created.id,
        title: created.title,
        scheduled_start_at: created.scheduled_start_at,
      });
    }

    return NextResponse.json({ success: true, data: created }, { status: 201 });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/sessions');
  }
}
