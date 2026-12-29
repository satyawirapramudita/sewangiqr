/**
 * @fileoverview GET `/api/sessions/[id]` — Detail sesi rapat, daftar kehadiran, & anggota aktif.
 */

import { NextResponse, type NextRequest } from 'next/server';
import type {
  ApiResponse,
  AttendanceRecordRow,
  AttendanceSessionRow,
  ProfileRow,
} from '@/lib/domain/types';
import {
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
  requirePsdmAdmin,
} from '@/lib/server/auth-guard';
import { getClientIpHash } from '@/lib/server/rate-limit';
import { syncSessionAutoStartIfDue } from '@/lib/server/session-auto-start';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';

export interface EnrichedAttendanceRecord extends AttendanceRecordRow {
  memberFullName: string;
  memberUsername: string;
  memberDivision: string;
}

export interface SessionDetailPayload {
  session: AttendanceSessionRow;
  creatorName: string;
  canManage: boolean;
  canDelete: boolean;
  records: EnrichedAttendanceRecord[];
  activeMembers: Pick<ProfileRow, 'id' | 'full_name' | 'username' | 'division'>[];
}

/**
 * Mengambil rincian satu sesi rapat beserta daftar peserta hadir/izin.
 * @param _request - NextRequest.
 * @param context - Parameter UUID sesi `{ id }`.
 * @returns Respons JSON detail sesi.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<SessionDetailPayload>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const { id } = await context.params;
    const admin = createSupabaseAdminClient();

    let { data: session } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle<AttendanceSessionRow>();
    if (!session) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');

    session = await syncSessionAutoStartIfDue(session);

    const canManage = actor.profile.role === 'ADMIN_PSDM' || actor.userId === session.created_by;
    const [{ data: creator }, { data: records }, { data: members }] = await Promise.all([
      admin.from('profiles').select('full_name').eq('id', session.created_by).maybeSingle<{ full_name: string }>(),
      admin.from('attendance_records').select('*').eq('session_id', session.id).order('created_at', { ascending: true }),
      admin.from('profiles').select('id, full_name, username, division').eq('is_active', true).order('full_name', { ascending: true }),
    ]);

    const memberList = (members ?? []) as Pick<ProfileRow, 'id' | 'full_name' | 'username' | 'division'>[];
    const map = new Map(memberList.map((m) => [m.id, m]));

    return NextResponse.json({
      success: true,
      data: {
        session,
        creatorName: creator?.full_name ?? 'Host Rapat',
        canManage,
        canDelete: actor.profile.role === 'ADMIN_PSDM',
        records: ((records ?? []) as AttendanceRecordRow[]).map((r) => ({
          ...r,
          memberFullName: map.get(r.user_id)?.full_name ?? 'Anggota',
          memberUsername: map.get(r.user_id)?.username ?? '-',
          memberDivision: map.get(r.user_id)?.division ?? '-',
        })),
        activeMembers: canManage ? memberList : [],
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/sessions/[id]');
  }
}

/**
 * Menghapus sesi rapat secara permanen khusus `ADMIN_PSDM`.
 * Seluruh `attendance_records` (termasuk denda ROTG dari rapat ini) dan `session_secrets`
 * ikut terhapus otomatis melalui `ON DELETE CASCADE`.
 * @param request - NextRequest.
 * @param context - Parameter UUID sesi `{ id }`.
 * @returns Respons JSON ID sesi yang dihapus.
 */
export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse<ApiResponse<{ deletedSessionId: string }>>> {
  try {
    const actor = await requirePsdmAdmin();
    const { id } = await context.params;
    const admin = createSupabaseAdminClient();

    const { data: session } = await admin
      .from('attendance_sessions')
      .select('id, title, room_code, period_month')
      .eq('id', id)
      .maybeSingle<Pick<AttendanceSessionRow, 'id' | 'title' | 'room_code' | 'period_month'>>();
    if (!session) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi rapat tidak ditemukan.');

    const { error: delErr } = await admin.from('attendance_sessions').delete().eq('id', session.id);
    if (delErr) throw new Error(`Gagal menghapus sesi rapat: ${delErr.message}`);

    await recordAuditLog({
      actorId: actor.userId,
      action: 'SESSION_DELETED',
      targetType: 'SESSION',
      targetId: session.id,
      metadata: {
        title: session.title,
        roomCode: session.room_code,
        periodMonth: session.period_month,
      },
      ipHash: getClientIpHash(request),
    });

    return NextResponse.json({ success: true, data: { deletedSessionId: session.id } });
  } catch (err) {
    return handleApiRouteError(err, 'DELETE /api/sessions/[id]');
  }
}
