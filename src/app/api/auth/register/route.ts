/**
 * @fileoverview POST `/api/auth/register` — Registrasi akun anggota memakai Kode Tim KKN
 * atau bootstrap akun Admin PSDM perdana.
 */

import { createHash, timingSafeEqual } from 'node:crypto';
import { metric } from '@vercel/functions';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, OrgSettingsRow, UserRole } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError } from '@/lib/server/auth-guard';
import { getServerSecretsEnv } from '@/lib/server/env';
import { checkRateLimit, getClientIpHash } from '@/lib/server/rate-limit';
import {
  createSupabaseAdminClient,
  createSupabaseSsrClient,
  recordAuditLog,
} from '@/lib/server/supabase-server';
import { registerMemberSchema } from '@/lib/validation/schemas';

function sha256Hex(v: string): string {
  return createHash('sha256').update(v.trim()).digest('hex');
}

function safeEqHex(a: string, b: string): boolean {
  return a.length === 64 && b.length === 64 && timingSafeEqual(Buffer.from(a, 'hex'), Buffer.from(b, 'hex'));
}

/**
 * Mendaftarkan akun anggota baru setelah memverifikasi Kode Undangan Tim KKN.
 * @param request - NextRequest payload registrasi.
 * @returns Respons JSON pembuatan akun.
 */
export async function POST(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ userId: string; role: UserRole }>>> {
  const ipHash = getClientIpHash(request);
  const limit = checkRateLimit('auth-register', ipHash, 6, 300_000);
  if (!limit.allowed) {
    return NextResponse.json(
      { success: false, error: { code: 'RATE_LIMITED', message: `Tunggu ${limit.retryAfterSeconds} detik.` } },
      { status: 429 }
    );
  }

  try {
    const parsed = registerMemberSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();
    const secrets = getServerSecretsEnv();

    const { count } = await admin.from('profiles').select('id', { count: 'exact', head: true });
    const submittedHash = sha256Hex(parsed.inviteCode);
    let assignedRole: UserRole = 'MEMBER';

    if (
      (count ?? 0) === 0 &&
      secrets.initialPsdmSetupToken &&
      safeEqHex(submittedHash, sha256Hex(secrets.initialPsdmSetupToken))
    ) {
      assignedRole = 'ADMIN_PSDM';
    } else {
      const { data: settings } = await admin
        .from('org_settings')
        .select('*')
        .eq('id', 1)
        .single<OrgSettingsRow>();
      if (
        !settings?.invite_enabled ||
        !settings.invite_code_hash ||
        !safeEqHex(submittedHash, settings.invite_code_hash)
      ) {
        metric('auth.register', 1, { outcome: 'invalid_invite' });
        throw new HttpApiError(403, 'INVALID_INVITE_CODE', 'Kode Undangan Tim KKN tidak valid.');
      }
    }

    const { data: dup } = await admin
      .from('profiles')
      .select('id')
      .or(`username.eq.${parsed.username},email.eq.${parsed.email}`)
      .maybeSingle<{ id: string }>();
    if (dup) throw new HttpApiError(409, 'USER_EXISTS', 'Username atau Email sudah terdaftar.');

    const { data: created, error: authErr } = await admin.auth.admin.createUser({
      email: parsed.email,
      password: parsed.password,
      email_confirm: true,
    });
    if (authErr || !created.user) {
      throw new HttpApiError(400, 'AUTH_CREATE_FAILED', authErr?.message ?? 'Gagal buat akun.');
    }

    const { error: profErr } = await admin.from('profiles').insert({
      id: created.user.id,
      username: parsed.username,
      email: parsed.email,
      full_name: parsed.fullName,
      division: parsed.division,
      role: assignedRole,
      is_active: true,
    });
    if (profErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      throw new Error(profErr.message);
    }

    const ssr = await createSupabaseSsrClient();
    await ssr.auth.signInWithPassword({ email: parsed.email, password: parsed.password });

    await recordAuditLog({
      actorId: created.user.id,
      action: 'AUTH_REGISTER',
      targetType: 'PROFILE',
      targetId: created.user.id,
      metadata: { role: assignedRole },
      ipHash,
    });
    metric('auth.register', 1, { outcome: 'success', role: assignedRole });

    return NextResponse.json({ success: true, data: { userId: created.user.id, role: assignedRole } }, { status: 201 });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/auth/register');
  }
}
