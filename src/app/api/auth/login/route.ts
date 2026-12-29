/**
 * @fileoverview POST `/api/auth/login` — Tahap 1 Autentikasi 2FA:
 * Memverifikasi Email/Username + Password tanpa menerbitkan cookie sesi, lalu
 * mengirim kode OTP 4 digit ke email akun melalui Gmail SMTP App Password.
 */

import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import {
  generateFourDigitOtp,
  hashOtpCode,
  maskEmailAddress,
  OTP_EXPIRY_MINUTES,
  OTP_MAX_ATTEMPTS,
  sendLoginOtpEmail,
} from '@/lib/server/email-otp';
import { getPublicSupabaseEnv, getServerSecretsEnv } from '@/lib/server/env';
import { logger } from '@/lib/server/logger';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { loginSchema } from '@/lib/validation/schemas';

export interface LoginChallengeResponse {
  requiresOtp: true;
  challengeId: string;
  maskedEmail: string;
  expiresInSeconds: number;
}

/**
 * Memverifikasi kredensial password lalu menerbitkan tantangan OTP 4 digit ke email akun.
 * @param request - NextRequest berisi `{ identifier, password }`.
 * @returns Respons JSON berisi `challengeId` & `maskedEmail`.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<LoginChallengeResponse>>> {
  const ipHash = getClientIpHash(request);
  const limit = checkRateLimit('auth-login', ipHash, 10, 60_000);
  if (!limit.allowed) {
    logger.security('LOGIN_RATE_LIMITED', { ipHash });
    return NextResponse.json(
      {
        success: false,
        error: { code: 'RATE_LIMITED', message: `Tunggu ${limit.retryAfterSeconds} detik.` },
      },
      { status: 429 }
    );
  }

  try {
    const parsed = loginSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    let email = parsed.identifier.toLowerCase();

    if (!email.includes('@')) {
      const { data: row } = await admin
        .from('profiles')
        .select('email, is_active')
        .eq('username', email)
        .maybeSingle<{ email: string; is_active: boolean }>();
      if (!row || !row.is_active) {
        metric('auth.login', 1, { outcome: 'invalid' });
        throw new HttpApiError(401, 'INVALID_CREDENTIALS', 'Email/Username atau kata sandi salah.');
      }
      email = row.email;
    }

    // Verifikasi password menggunakan klien stateless agar cookie sesi BELUM terbit sebelum OTP lolos
    const pubEnv = getPublicSupabaseEnv();
    const statelessSupabase = createClient(pubEnv.supabaseUrl, pubEnv.supabasePublishableKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: authData, error } = await statelessSupabase.auth.signInWithPassword({
      email,
      password: parsed.password,
    });
    if (error || !authData.user) {
      metric('auth.login', 1, { outcome: 'invalid' });
      throw new HttpApiError(401, 'INVALID_CREDENTIALS', 'Email/Username atau kata sandi salah.');
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', authData.user.id)
      .single<ProfileRow>();
    if (!profile || !profile.is_active) {
      throw new HttpApiError(403, 'ACCOUNT_INACTIVE', 'Akun tidak aktif.');
    }

    // Hanguskan challenge lama milik akun ini agar hanya 1 kode terbaru yang berlaku
    await admin
      .from('login_otp_challenges')
      .update({ consumed_at: new Date().toISOString() })
      .eq('user_id', profile.id)
      .is('consumed_at', null);

    const secrets = getServerSecretsEnv();
    const challengeId = randomUUID();
    const otpCode = generateFourDigitOtp();
    const codeHash = hashOtpCode(challengeId, otpCode, secrets.qrMasterPepper);
    const expiresAtIso = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60_000).toISOString();

    const { error: insertErr } = await admin.from('login_otp_challenges').insert({
      id: challengeId,
      user_id: profile.id,
      email: profile.email,
      code_hash: codeHash,
      attempt_count: 0,
      max_attempts: OTP_MAX_ATTEMPTS,
      expires_at: expiresAtIso,
    });
    if (insertErr) {
      throw new Error(
        `Gagal membuat tantangan OTP (pastikan migrasi 0002_login_otp_challenges.sql sudah dijalankan): ${insertErr.message}`
      );
    }

    await sendLoginOtpEmail({
      toEmail: profile.email,
      fullName: profile.full_name,
      code: otpCode,
    });

    await recordAuditLog({
      actorId: profile.id,
      action: 'AUTH_LOGIN_OTP_SENT',
      targetType: 'PROFILE',
      targetId: profile.id,
      metadata: { challengeId },
      ipHash,
    });
    metric('auth.login', 1, { outcome: 'otp_sent' });

    return NextResponse.json({
      success: true,
      data: {
        requiresOtp: true,
        challengeId,
        maskedEmail: maskEmailAddress(profile.email),
        expiresInSeconds: OTP_EXPIRY_MINUTES * 60,
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/auth/login');
  }
}
