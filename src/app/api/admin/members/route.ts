/**
 * @fileoverview `/api/admin/members` — Manajemen akun anggota & penetapan peran
 * (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`) khusus Admin Divisi PSDM.
 */

import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError, requirePsdmAdmin } from '@/lib/server/auth-guard';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { adminCreateMemberSchema, adminUpdateMemberSchema } from '@/lib/validation/schemas';

/**
 * Mengambil seluruh daftar profil anggota KKN.
 * @returns Respons JSON daftar anggota.
 */
export async function GET(): Promise<NextResponse<ApiResponse<ProfileRow[]>>> {
  try {
    await requirePsdmAdmin();
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from('profiles').select('*').order('full_name', { ascending: true });
    if (error) throw new Error(error.message);
    return NextResponse.json({ success: true, data: (data ?? []) as ProfileRow[] });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/admin/members');
  }
}

/**
 * Menambahkan akun anggota baru langsung oleh Admin PSDM.
 * @param request - NextRequest payload `adminCreateMemberSchema`.
 * @returns Respons JSON profil baru.
 */
export async function POST(request: NextRequest): Promise<NextResponse<ApiResponse<ProfileRow>>> {
  try {
    const actor = await requirePsdmAdmin();
    const parsed = adminCreateMemberSchema.parse(await request.json());
    const admin = createSupabaseAdminClient();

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
      throw new HttpApiError(400, 'CREATE_USER_FAILED', authErr?.message ?? 'Gagal buat akun.');
    }

    const { data: profile, error: profErr } = await admin
      .from('profiles')
      .insert({
        id: created.user.id,
        username: parsed.username,
        email: parsed.email,
        full_name: parsed.fullName,
        division: parsed.division,
        role: parsed.role,
        is_active: true,
      })
      .select('*')
      .single<ProfileRow>();
    if (profErr || !profile) {
      await admin.auth.admin.deleteUser(created.user.id);
      throw new Error(profErr?.message ?? 'Gagal menyimpan profil.');
    }

    await recordAuditLog({
      actorId: actor.userId,
      action: 'ADMIN_CREATE_MEMBER',
      targetType: 'PROFILE',
      targetId: profile.id,
      metadata: { role: profile.role },
    });
    return NextResponse.json({ success: true, data: profile }, { status: 201 });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/admin/members');
  }
}

/**
 * Mengubah role (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`), divisi, atau status aktif anggota.
 * @param request - NextRequest payload `adminUpdateMemberSchema`.
 * @returns Respons JSON profil terbaru.
 */
export async function PATCH(request: NextRequest): Promise<NextResponse<ApiResponse<ProfileRow>>> {
  try {
    const actor = await requirePsdmAdmin();
    const parsed = adminUpdateMemberSchema.parse(await request.json());
    if (parsed.userId === actor.userId && parsed.isActive === false) {
      throw new HttpApiError(400, 'CANNOT_DEACTIVATE_SELF', 'Tidak dapat menonaktifkan akun sendiri.');
    }

    const patch: Partial<ProfileRow> = {};
    if (parsed.role !== undefined) patch.role = parsed.role;
    if (parsed.division !== undefined) patch.division = parsed.division;
    if (parsed.isActive !== undefined) patch.is_active = parsed.isActive;

    const admin = createSupabaseAdminClient();
    const { data: updated, error } = await admin
      .from('profiles')
      .update(patch)
      .eq('id', parsed.userId)
      .select('*')
      .single<ProfileRow>();
    if (error || !updated) throw new Error(error?.message ?? 'Gagal memperbarui akun.');

    await recordAuditLog({
      actorId: actor.userId,
      action: 'ADMIN_UPDATE_MEMBER',
      targetType: 'PROFILE',
      targetId: updated.id,
      metadata: patch,
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleApiRouteError(err, 'PATCH /api/admin/members');
  }
}
