/**
 * @fileoverview `/api/account/profile` (GET & PATCH) — Edit akun pribadi untuk setiap
 * pengguna terautentikasi (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`) tanpa celah eskalasi peran.
 */

import { createClient } from '@supabase/supabase-js';
import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import {
  handleApiRouteError,
  HttpApiError,
  requireAuthenticatedMember,
} from '@/lib/server/auth-guard';
import { getPublicSupabaseEnv } from '@/lib/server/env';
import { getClientIpHash } from '@/lib/server/rate-limit';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { selfUpdateProfileSchema } from '@/lib/validation/schemas';

/**
 * Mengambil data profil akun yang sedang login.
 * @returns Respons JSON profil pengguna aktif.
 */
export async function GET(): Promise<NextResponse<ApiResponse<ProfileRow>>> {
  try {
    const actor = await requireAuthenticatedMember();
    return NextResponse.json({ success: true, data: actor.profile });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/account/profile');
  }
}

/**
 * Memperbarui profil pribadi (nama, username, email, divisi, dan opsional ganti password).
 * Pengguna tidak dapat mengubah peran (`role`) maupun status aktif (`is_active`) milik sendiri.
 * @param request - NextRequest payload `selfUpdateProfileSchema`.
 * @returns Respons JSON profil terbaru.
 */
export async function PATCH(request: NextRequest): Promise<NextResponse<ApiResponse<ProfileRow>>> {
  try {
    const actor = await requireAuthenticatedMember();
    const parsed = selfUpdateProfileSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

    // Cek bentrokan username atau email dengan akun lain
    const { data: conflicts } = await admin
      .from('profiles')
      .select('id, username, email')
      .or(`username.eq.${parsed.username},email.eq.${parsed.email}`)
      .neq('id', actor.userId);

    if (conflicts && conflicts.length > 0) {
      throw new HttpApiError(409, 'ACCOUNT_CONFLICT', 'Username atau Email sudah dipakai akun lain.');
    }

    const wantsPasswordChange = Boolean(parsed.newPassword && parsed.newPassword.length >= 8);
    if (wantsPasswordChange) {
      if (!parsed.currentPassword) {
        throw new HttpApiError(
          400,
          'CURRENT_PASSWORD_REQUIRED',
          'Masukkan password saat ini untuk mengganti password baru.'
        );
      }
      // Verifikasi password lama secara stateless
      const pubEnv = getPublicSupabaseEnv();
      const verifyClient = createClient(pubEnv.supabaseUrl, pubEnv.supabasePublishableKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error: pwCheckErr } = await verifyClient.auth.signInWithPassword({
        email: actor.profile.email,
        password: parsed.currentPassword,
      });
      if (pwCheckErr) {
        throw new HttpApiError(401, 'INVALID_CURRENT_PASSWORD', 'Password saat ini salah.');
      }
    }

    const emailChanged = parsed.email !== actor.profile.email;
    if (emailChanged || wantsPasswordChange) {
      const authPatch: { email?: string; email_confirm?: boolean; password?: string } = {};
      if (emailChanged) {
        authPatch.email = parsed.email;
        authPatch.email_confirm = true;
      }
      if (wantsPasswordChange && parsed.newPassword) {
        authPatch.password = parsed.newPassword;
      }
      const { error: authErr } = await admin.auth.admin.updateUserById(actor.userId, authPatch);
      if (authErr) {
        throw new HttpApiError(400, 'AUTH_UPDATE_FAILED', authErr.message);
      }
    }

    const { data: updated, error: profErr } = await admin
      .from('profiles')
      .update({
        full_name: parsed.fullName,
        username: parsed.username,
        email: parsed.email,
        division: parsed.division,
      })
      .eq('id', actor.userId)
      .select('*')
      .single<ProfileRow>();

    if (profErr || !updated) {
      throw new Error(profErr?.message ?? 'Gagal menyimpan perubahan profil.');
    }

    await recordAuditLog({
      actorId: actor.userId,
      action: 'ACCOUNT_SELF_UPDATE',
      targetType: 'PROFILE',
      targetId: actor.userId,
      metadata: { emailChanged, passwordChanged: wantsPasswordChange },
      ipHash: getClientIpHash(request),
    });

    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleApiRouteError(err, 'PATCH /api/account/profile');
  }
}
