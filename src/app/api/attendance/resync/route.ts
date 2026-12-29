/**
 * @fileoverview POST `/api/attendance/resync` — Retry antrean Outbox Google Sheets.
 */

import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, AttendanceSessionRow } from '@/lib/domain/types';
import {
  assertSessionManagerOrPsdm,
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
  requirePsdmAdmin,
} from '@/lib/server/auth-guard';
import {
  retryPendingOutboxRecords,
  type BatchOutboxSyncSummary,
} from '@/lib/server/google-sheets-sync';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { resyncOutboxSchema } from '@/lib/validation/schemas';

/**
 * Mengirim ulang baris Outbox yang tertunda ke Google Spreadsheet.
 * @param request - NextRequest opsional `{ sessionId }`.
 * @returns Ringkasan jumlah baris yang tersinkron.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<BatchOutboxSyncSummary>>> {
  try {
    const { sessionId } = resyncOutboxSchema.parse(await request.json().catch(() => ({})));
    let actorId: string;

    if (sessionId) {
      const actor = await requireAuthenticatedMember();
      actorId = actor.userId;
      const admin = createSupabaseAdminClient();
      const { data: sess } = await admin
        .from('attendance_sessions')
        .select('id, created_by')
        .eq('id', sessionId)
        .maybeSingle<Pick<AttendanceSessionRow, 'id' | 'created_by'>>();
      if (!sess) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
      assertSessionManagerOrPsdm(sess.created_by, actor);
    } else {
      actorId = (await requirePsdmAdmin()).userId;
    }

    const summary = await retryPendingOutboxRecords(sessionId);
    await recordAuditLog({
      actorId,
      action: 'SHEETS_OUTBOX_RESYNC',
      targetType: 'OUTBOX',
      targetId: sessionId ?? 'ALL',
      metadata: { ...summary },
    });

    return NextResponse.json({ success: true, data: summary });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/attendance/resync');
  }
}
