/**
 * @fileoverview POST `/api/auth/verify-otp` — Tahap 2 Autentikasi 2FA:
 * Memverifikasi kode OTP 4 digit dari email secara constant-time lalu menerbitkan
 * sesi HTTP-Only Cookie Supabase Auth yang sah tanpa pernah menyimpan password.
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import { verifyOtpHash } from '@/lib/server/email-otp';
import { getServerSecretsEnv } from '@/lib/server/env';
import { logger } from '@/lib/server/logger';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import {
  createSupabaseAdminClient,
  createSupabaseSsrClient,
  recordAuditLog,
} from '@/lib/server/supabase-server';
import { verifyLoginOtpSchema } from '@/lib/validation/schemas';

interface LoginOtpChallengeRow {
  id: string;
  user_id: string;
  email: string;
  code_hash: string;
  attempt_count: number;
  max_attempts: number;
  expires_at: string;
  consumed_at: string | null;
}

/**
 * Memverifikasi kode 4 digit OTP dan menyelesaikan login dengan cookie sesi Supabase.
 * @param request - NextRequest berisi `{ challengeId, code }`.
 * @returns Respons JSON informasi pengguna yang berhasil masuk.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ userId: string; role: ProfileRow['role']; fullName: string }>>> {
  const ipHash = getClientIpHash(request);
  const limit = checkRateLimit('auth-verify-otp', ipHash, 15, 60_000);
  if (!limit.allowed) {
    logger.security('OTP_VERIFY_RATE_LIMITED', { ipHash });
    return NextResponse.json(
      {
        success: false,
        error: { code: 'RATE_LIMITED', message: `Tunggu ${limit.retryAfterSeconds} detik.` },
      },
      { status: 429 }
    );
  }

  try {
    const parsed = verifyLoginOtpSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    const { data: challenge } = await admin
      .from('login_otp_challenges')
      .select('*')
      .eq('id', parsed.challengeId)
      .maybeSingle<LoginOtpChallengeRow>();

    if (!challenge || challenge.consumed_at) {
      throw new HttpApiError(
        400,
        'OTP_INVALID_OR_USED',
        'Kode verifikasi sudah tidak berlaku. Silakan login ulang untuk meminta kode baru.'
      );
    }

    if (Date.now() > new Date(challenge.expires_at).getTime()) {
      await admin
        .from('login_otp_challenges')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', challenge.id);
      throw new HttpApiError(
        400,
        'OTP_EXPIRED',
        'Kode verifikasi telah kedaluwarsa (5 menit). Silakan klik Kirim Ulang Kode.'
      );
    }

    if (challenge.attempt_count >= challenge.max_attempts) {
      await admin
        .from('login_otp_challenges')
        .update({ consumed_at: new Date().toISOString() })
        .eq('id', challenge.id);
      throw new HttpApiError(
        429,
        'OTP_MAX_ATTEMPTS',
        'Terlalu banyak percobaan salah. Silakan login ulang untuk meminta kode baru.'
      );
    }

    const secrets = getServerSecretsEnv();
    const isMatch = verifyOtpHash(challenge.id, parsed.code, challenge.code_hash, secrets.qrMasterPepper);

    if (!isMatch) {
      const nextAttempts = challenge.attempt_count + 1;
      const exhausted = nextAttempts >= challenge.max_attempts;
      await admin
        .from('login_otp_challenges')
        .update({
          attempt_count: nextAttempts,
          consumed_at: exhausted ? new Date().toISOString() : null,
        })
        .eq('id', challenge.id);

      metric('auth.login', 1, { outcome: 'otp_invalid' });
      logger.security('OTP_CODE_MISMATCH', {
        userId: challenge.user_id,
        attempt: nextAttempts,
        ipHash,
      });

      const remaining = Math.max(0, challenge.max_attempts - nextAttempts);
      throw new HttpApiError(
        401,
        'OTP_INCORRECT',
        exhausted
          ? 'Kode salah 5 kali dan sudah hangus. Silakan login ulang.'
          : `Kode verifikasi salah. Sisa ${remaining} percobaan.`
      );
    }

    // Tandai challenge selesai secara atomik (hanya jika belum dikonsumsi)
    const { data: consumedRow } = await admin
      .from('login_otp_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('id', challenge.id)
      .is('consumed_at', null)
      .select('id')
      .maybeSingle<{ id: string }>();

    if (!consumedRow) {
      throw new HttpApiError(400, 'OTP_ALREADY_USED', 'Kode verifikasi sudah digunakan.');
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', challenge.user_id)
      .single<ProfileRow>();
    if (!profile || !profile.is_active) {
      throw new HttpApiError(403, 'ACCOUNT_INACTIVE', 'Akun tidak aktif.');
    }

    // Terbitkan sesi Supabase Auth asli (HTTP-Only cookie) via one-time magiclink token_hash
    const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
      type: 'magiclink',
      email: profile.email,
    });
    const hashedToken = linkData?.properties?.hashed_token;
    if (linkErr || !hashedToken) {
      throw new Error(`Gagal menerbitkan sesi Auth: ${linkErr?.message ?? 'missing token_hash'}`);
    }

    const supabaseSsr = await createSupabaseSsrClient();
    const { error: verifyErr } = await supabaseSsr.auth.verifyOtp({
      token_hash: hashedToken,
      type: 'magiclink',
    });
    if (verifyErr) {
      throw new Error(`Gagal mengaktifkan sesi cookie: ${verifyErr.message}`);
    }

    await recordAuditLog({
      actorId: profile.id,
      action: 'AUTH_LOGIN_2FA_VERIFIED',
      targetType: 'PROFILE',
      targetId: profile.id,
      ipHash,
    });
    metric('auth.login', 1, { outcome: 'success_2fa' });

    return NextResponse.json({
      success: true,
      data: { userId: profile.id, role: profile.role, fullName: profile.full_name },
    });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/auth/verify-otp');
  }
}
