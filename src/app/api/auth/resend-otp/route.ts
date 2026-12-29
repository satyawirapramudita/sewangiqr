/**
 * @fileoverview POST `/api/auth/resend-otp` — Mengirim ulang kode verifikasi 4 digit baru
 * untuk challenge OTP yang masih aktif (dengan jeda rate-limit 45 detik).
 */

import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import {
  generateFourDigitOtp,
  hashOtpCode,
  OTP_EXPIRY_MINUTES,
  sendLoginOtpEmail,
} from '@/lib/server/email-otp';
import { getServerSecretsEnv } from '@/lib/server/env';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient } from '@/lib/server/supabase-server';
import { resendLoginOtpSchema } from '@/lib/validation/schemas';

/**
 * Mengirim ulang kode OTP 4 digit baru ke email akun.
 * @param request - NextRequest berisi `{ challengeId }`.
 * @returns Respons JSON konfirmasi pengiriman ulang.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ resent: true; expiresInSeconds: number }>>> {
  const ipHash = getClientIpHash(request);
  const ipLimit = checkRateLimit('auth-resend-otp-ip', ipHash, 6, 60_000);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        success: false,
        error: { code: 'RATE_LIMITED', message: `Tunggu ${ipLimit.retryAfterSeconds} detik.` },
      },
      { status: 429 }
    );
  }

  try {
    const parsed = resendLoginOtpSchema.parse(await request.json());

    const challengeLimit = checkRateLimit('auth-resend-otp-ch', parsed.challengeId, 1, 45_000);
    if (!challengeLimit.allowed) {
      throw new HttpApiError(
        429,
        'RESEND_COOLDOWN',
        `Tunggu ${challengeLimit.retryAfterSeconds} detik sebelum mengirim ulang kode.`
      );
    }

    const admin = createSupabaseAdminClient();
    const { data: challenge } = await admin
      .from('login_otp_challenges')
      .select('id, user_id, email, consumed_at')
      .eq('id', parsed.challengeId)
      .maybeSingle<{ id: string; user_id: string; email: string; consumed_at: string | null }>();

    if (!challenge || challenge.consumed_at) {
      throw new HttpApiError(
        400,
        'OTP_INVALID',
        'Sesi verifikasi sudah berakhir. Silakan login ulang.'
      );
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('full_name, is_active')
      .eq('id', challenge.user_id)
      .single<Pick<ProfileRow, 'full_name' | 'is_active'>>();
    if (!profile || !profile.is_active) {
      throw new HttpApiError(403, 'ACCOUNT_INACTIVE', 'Akun tidak aktif.');
    }

    const secrets = getServerSecretsEnv();
    const newCode = generateFourDigitOtp();
    const newHash = hashOtpCode(challenge.id, newCode, secrets.qrMasterPepper);
    const nextExpiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60_000).toISOString();

    const { error: updErr } = await admin
      .from('login_otp_challenges')
      .update({
        code_hash: newHash,
        attempt_count: 0,
        expires_at: nextExpiresAt,
      })
      .eq('id', challenge.id);
    if (updErr) throw new Error(updErr.message);

    await sendLoginOtpEmail({
      toEmail: challenge.email,
      fullName: profile.full_name,
      code: newCode,
    });

    return NextResponse.json({
      success: true,
      data: { resent: true, expiresInSeconds: OTP_EXPIRY_MINUTES * 60 },
    });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/auth/resend-otp');
  }
}
