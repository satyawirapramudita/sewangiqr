/**
 * @fileoverview PUT `/api/dues/payment-status` — Endpoint eksklusif peran `BENDAHARA`
 * untuk menandai toggle sederhana `LUNAS / BELUM LUNAS`
 * per anggota per periode bulan pada aplikasi web.
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, MonthlyDuesPaymentRow } from '@/lib/domain/types';
import { handleApiRouteError, requireBendahara } from '@/lib/server/auth-guard';
import { notifyDuesMarkedPaid } from '@/lib/server/push-notifications';
import { getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { duesPaymentToggleSchema } from '@/lib/validation/schemas';

/**
 * Mengubah status pelunasan denda ROTG bulanan seorang anggota (`LUNAS` / `BELUM LUNAS`).
 *
 * @param request - NextRequest berisi `{ userId, periodMonth, isPaid }`.
 * @returns Respons JSON status pelunasan terbaru.
 */
export async function PUT(
  request: NextRequest
): Promise<NextResponse<ApiResponse<MonthlyDuesPaymentRow>>> {
  try {
    const actor = await requireBendahara();
    const parsed = duesPaymentToggleSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    const paidAt = parsed.isPaid ? new Date().toISOString() : null;

    const { data: existing } = await admin
      .from('monthly_dues_payments')
      .select('id')
      .eq('user_id', parsed.userId)
      .eq('period_month', parsed.periodMonth)
      .maybeSingle<{ id: string }>();

    const { data: saved, error } = existing
      ? await admin
          .from('monthly_dues_payments')
          .update({
            is_paid: parsed.isPaid,
            paid_at: paidAt,
            updated_by: actor.userId,
          })
          .eq('id', existing.id)
          .select('*')
          .single<MonthlyDuesPaymentRow>()
      : await admin
          .from('monthly_dues_payments')
          .insert({
            user_id: parsed.userId,
            period_month: parsed.periodMonth,
            is_paid: parsed.isPaid,
            paid_at: paidAt,
            updated_by: actor.userId,
          })
          .select('*')
          .single<MonthlyDuesPaymentRow>();

    if (error || !saved) {
      throw new Error(`Gagal menyimpan status pelunasan: ${error?.message ?? 'Unknown'}`);
    }

    await recordAuditLog({
      actorId: actor.userId,
      action: parsed.isPaid ? 'DUES_MARKED_PAID' : 'DUES_MARKED_UNPAID',
      targetType: 'MONTHLY_DUES_PAYMENT',
      targetId: saved.id,
      metadata: {
        targetUserId: parsed.userId,
        periodMonth: parsed.periodMonth,
        isPaid: parsed.isPaid,
      },
      ipHash: getClientIpHash(request),
    });

    metric('dues.payment_toggled', 1, { is_paid: String(parsed.isPaid) });

    if (parsed.isPaid) {
      await notifyDuesMarkedPaid({
        userId: parsed.userId,
        periodMonth: parsed.periodMonth,
      });
    }

    return NextResponse.json({
      success: true,
      data: saved,
    });
  } catch (err) {
    return handleApiRouteError(err, 'PUT /api/dues/payment-status');
  }
}
