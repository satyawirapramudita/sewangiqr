/**
 * @fileoverview GET `/api/sessions/[id]/export-csv` — Unduh cadangan CSV sesi rapat.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { formatJakartaTimestamp } from '@/lib/domain/rotg-calculator';
import type { AttendanceRecordRow, AttendanceSessionRow, ProfileRow } from '@/lib/domain/types';
import {
  assertSessionManagerOrPsdm,
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
} from '@/lib/server/auth-guard';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';

function escapeCsv(val: string | number | null | undefined): string {
  const s = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

/**
 * Menghasilkan unduhan CSV untuk satu sesi rapat.
 * @param _request - NextRequest.
 * @param context - Parameter UUID sesi `{ id }`.
 * @returns Respons CSV.
 */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  try {
    const actor = await requireAuthenticatedMember();
    const { id } = await context.params;
    const admin = createSupabaseAdminClient();

    const { data: session } = await admin
      .from('attendance_sessions')
      .select('*')
      .eq('id', id)
      .maybeSingle<AttendanceSessionRow>();
    if (!session) throw new HttpApiError(404, 'SESSION_NOT_FOUND', 'Sesi tidak ditemukan.');
    assertSessionManagerOrPsdm(session.created_by, actor);

    const [{ data: records }, { data: members }] = await Promise.all([
      admin.from('attendance_records').select('*').eq('session_id', session.id).order('created_at', { ascending: true }),
      admin.from('profiles').select('id, full_name, username, division'),
    ]);

    const map = new Map(
      ((members ?? []) as Pick<ProfileRow, 'id' | 'full_name' | 'username' | 'division'>[]).map((m) => [m.id, m])
    );

    const headers = [
      'ID Presensi', 'Periode Bulan', 'Tagihan Iuran', 'Nama Sesi', 'Jadwal', 'Mulai Aktual',
      'Waktu Scan', 'Nama Anggota', 'Username', 'Divisi', 'Status', 'Terlambat (m)', 'ROTG (Rp)', 'Catatan',
    ];
    const lines = [headers.map(escapeCsv).join(',')];

    for (const r of (records ?? []) as AttendanceRecordRow[]) {
      const m = map.get(r.user_id);
      lines.push(
        [
          r.id, session.period_month, session.dues_billing_month, session.title,
          formatJakartaTimestamp(session.scheduled_start_at), formatJakartaTimestamp(session.actual_start_at),
          formatJakartaTimestamp(r.checked_in_at), m?.full_name ?? '-', m?.username ?? '-', m?.division ?? '-',
          r.attendance_status, r.late_minutes, r.rotg_amount, [r.izin_type, r.notes].filter(Boolean).join(' - ') || '-',
        ].map(escapeCsv).join(',')
      );
    }

    return new NextResponse(`\uFEFF${lines.join('\r\n')}`, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="rekap-${session.room_code.toLowerCase()}.csv"`,
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/sessions/[id]/export-csv');
  }
}
