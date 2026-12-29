/**
 * @fileoverview POST `/api/auth/login` — Autentikasi anggota (Email/Username + Password).
 */

import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import { logger } from '@/lib/server/logger';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import {
  createSupabaseAdminClient,
  createSupabaseSsrClient,
  recordAuditLog,
} from '@/lib/server/supabase-server';
import { loginSchema } from '@/lib/validation/schemas';

/**
 * Memproses login anggota, Bendahara, atau Admin PSDM.
 * @param request - NextRequest berisi `{ identifier, password }`.
 * @returns Respons JSON status login beserta cookie sesi HTTP-Only.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ userId: string; role: ProfileRow['role']; fullName: string }>>> {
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

    const supabase = await createSupabaseSsrClient();
    const { data: authData, error } = await supabase.auth.signInWithPassword({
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
      await supabase.auth.signOut();
      throw new HttpApiError(403, 'ACCOUNT_INACTIVE', 'Akun tidak aktif.');
    }

    await recordAuditLog({
      actorId: profile.id,
      action: 'AUTH_LOGIN',
      targetType: 'PROFILE',
      targetId: profile.id,
      ipHash,
    });
    metric('auth.login', 1, { outcome: 'success' });

    return NextResponse.json({
      success: true,
      data: { userId: profile.id, role: profile.role, fullName: profile.full_name },
    });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/auth/login');
  }
}
