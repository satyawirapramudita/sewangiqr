/**
 * @fileoverview GET `/api/reports/monthly-rotg` — Rekapitulasi **Denda Bulan Ini**
 * untuk setiap anggota tim KKN, periode pembayaran iuran bulan berikutnya (`M+1`),
 * serta status pelunasan (`isPaid`: `LUNAS / BELUM LUNAS`) dari Bendahara.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { deriveJakartaBillingPeriods } from '@/lib/domain/rotg-calculator';
import type {
  ApiResponse,
  AttendanceRecordRow,
  AttendanceSessionRow,
  MonthlyDuesPaymentRow,
  MonthlyMemberRotgItem,
  ProfileRow,
} from '@/lib/domain/types';
import { handleApiRouteError, requireAuthenticatedMember } from '@/lib/server/auth-guard';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { monthlyReportQuerySchema } from '@/lib/validation/schemas';

export interface PersonalMonthlySessionItem {
  sessionId: string;
  sessionTitle: string;
  scheduledStartAt: string;
  actualStartAt: string | null;
  attendanceStatus: AttendanceRecordRow['attendance_status'];
  lateMinutes: number;
  rotgAmount: number;
}

export interface MonthlyRotgReportPayload {
  currentJakartaMonth: string;
  previousJakartaMonth: string;
  selectedPeriodMonth: string;
  duesBillingMonth: string;
  totalSessionsInMonth: number;
  teamTotalRotgAmount: number;
  totalPaidAmount: number;
  totalUnpaidAmount: number;
  canTogglePayment: boolean;
  mySummary: MonthlyMemberRotgItem;
  mySessionBreakdown: PersonalMonthlySessionItem[];
  membersSummary: MonthlyMemberRotgItem[];
}

function getAdjacentMonths(ym: string): { prev: string; next: string } {
  const [yStr, mStr] = ym.split('-');
  const y = Number.parseInt(yStr ?? '2026', 10);
  const m = Number.parseInt(mStr ?? '1', 10);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const nextY = m === 12 ? y + 1 : y;
  const nextM = m === 12 ? 1 : m + 1;
  return {
    prev: `${String(prevY).padStart(4, '0')}-${String(prevM).padStart(2, '0')}`,
    next: `${String(nextY).padStart(4, '0')}-${String(nextM).padStart(2, '0')}`,
  };
}

/**
 * Mengambil rekap denda ROTG bulanan pribadi & seluruh anggota beserta status pelunasan Bendahara.
 * @param request - NextRequest dengan query opsional `?month=YYYY-MM`.
 * @returns Respons JSON laporan bulanan.
 */
export async function GET(
  request: NextRequest
): Promise<NextResponse<ApiResponse<MonthlyRotgReportPayload>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const { month } = monthlyReportQuerySchema.parse({
      month: request.nextUrl.searchParams.get('month') ?? undefined,
    });

    const currentJakartaMonth = deriveJakartaBillingPeriods(new Date()).periodMonth;
    const previousJakartaMonth = getAdjacentMonths(currentJakartaMonth).prev;
    const selectedPeriodMonth = month ?? currentJakartaMonth;
    const duesBillingMonth = getAdjacentMonths(selectedPeriodMonth).next;

    const admin = createSupabaseAdminClient();
    const [{ data: profiles }, { data: sessions }, { data: payments }] = await Promise.all([
      admin.from('profiles').select('id, full_name, username, division').eq('is_active', true).order('full_name', { ascending: true }),
      admin.from('attendance_sessions').select('*').eq('period_month', selectedPeriodMonth).order('scheduled_start_at', { ascending: false }),
      admin.from('monthly_dues_payments').select('*').eq('period_month', selectedPeriodMonth),
    ]);

    const profileList = (profiles ?? []) as Pick<ProfileRow, 'id' | 'full_name' | 'username' | 'division'>[];
    const sessionList = (sessions ?? []) as AttendanceSessionRow[];
    const sessionMap = new Map(sessionList.map((s) => [s.id, s]));
    const paymentMap = new Map(((payments ?? []) as MonthlyDuesPaymentRow[]).map((p) => [p.user_id, p]));

    let records: AttendanceRecordRow[] = [];
    if (sessionList.length > 0) {
      const { data: recs } = await admin
        .from('attendance_records')
        .select('*')
        .in('session_id', sessionList.map((s) => s.id));
      records = (recs ?? []) as AttendanceRecordRow[];
    }

    const agg = new Map<string, MonthlyMemberRotgItem>();
    for (const p of profileList) {
      const pay = paymentMap.get(p.id);
      agg.set(p.id, {
        userId: p.id,
        fullName: p.full_name,
        username: p.username,
        division: p.division,
        periodMonth: selectedPeriodMonth,
        duesBillingMonth,
        totalHadir: 0,
        totalTerlambat: 0,
        totalIzin: 0,
        totalAlpha: 0,
        totalRotgAmount: 0,
        isPaid: pay?.is_paid ?? false,
        paidAt: pay?.paid_at ?? null,
      });
    }

    const mySessionBreakdown: PersonalMonthlySessionItem[] = [];
    for (const r of records) {
      const item = agg.get(r.user_id);
      if (item) {
        if (['HADIR_TEPAT_WAKTU', 'HADIR_TOLERANSI', 'TERLAMBAT'].includes(r.attendance_status)) {
          item.totalHadir += 1;
        }
        if (r.attendance_status === 'TERLAMBAT') item.totalTerlambat += 1;
        else if (r.attendance_status === 'IZIN') item.totalIzin += 1;
        else if (r.attendance_status === 'ALPHA') item.totalAlpha += 1;
        item.totalRotgAmount += r.rotg_amount;
      }
      if (r.user_id === actor.userId) {
        const s = sessionMap.get(r.session_id);
        if (s) {
          mySessionBreakdown.push({
            sessionId: s.id,
            sessionTitle: s.title,
            scheduledStartAt: s.scheduled_start_at,
            actualStartAt: s.actual_start_at,
            attendanceStatus: r.attendance_status,
            lateMinutes: r.late_minutes,
            rotgAmount: r.rotg_amount,
          });
        }
      }
    }

    const membersSummary = Array.from(agg.values());
    let teamTotalRotgAmount = 0;
    let totalPaidAmount = 0;
    let totalUnpaidAmount = 0;
    for (const m of membersSummary) {
      teamTotalRotgAmount += m.totalRotgAmount;
      if (m.totalRotgAmount > 0) {
        if (m.isPaid) totalPaidAmount += m.totalRotgAmount;
        else totalUnpaidAmount += m.totalRotgAmount;
      }
    }

    const mySummary: MonthlyMemberRotgItem = agg.get(actor.userId) ?? {
      userId: actor.userId,
      fullName: actor.profile.full_name,
      username: actor.profile.username,
      division: actor.profile.division,
      periodMonth: selectedPeriodMonth,
      duesBillingMonth,
      totalHadir: 0,
      totalTerlambat: 0,
      totalIzin: 0,
      totalAlpha: 0,
      totalRotgAmount: 0,
      isPaid: false,
      paidAt: null,
    };

    const canTogglePayment = actor.profile.role === 'BENDAHARA' || actor.profile.role === 'ADMIN_PSDM';

    return NextResponse.json({
      success: true,
      data: {
        currentJakartaMonth,
        previousJakartaMonth,
        selectedPeriodMonth,
        duesBillingMonth,
        totalSessionsInMonth: sessionList.length,
        teamTotalRotgAmount: canTogglePayment ? teamTotalRotgAmount : mySummary.totalRotgAmount,
        totalPaidAmount: canTogglePayment ? totalPaidAmount : mySummary.isPaid ? mySummary.totalRotgAmount : 0,
        totalUnpaidAmount: canTogglePayment ? totalUnpaidAmount : mySummary.isPaid ? 0 : mySummary.totalRotgAmount,
        canTogglePayment,
        mySummary,
        mySessionBreakdown,
        membersSummary: canTogglePayment ? membersSummary : [],
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/reports/monthly-rotg');
  }
}
