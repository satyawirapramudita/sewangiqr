/**
 * @fileoverview `/api/admin/members` — Manajemen akun anggota & penetapan peran
 * (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`) khusus Admin Divisi PSDM.
 */

import { NextResponse, type NextRequest } from 'next/server';
import type { ApiResponse, ProfileRow } from '@/lib/domain/types';
import { handleApiRouteError, HttpApiError, requirePsdmAdmin } from '@/lib/server/auth-guard';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import {
  adminCreateMemberSchema,
  adminDeleteMemberSchema,
  adminUpdateMemberSchema,
} from '@/lib/validation/schemas';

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
 * Mengubah data akun anggota (nama, username, email, divisi, role, status aktif, atau reset password)
 * oleh Admin PSDM dengan sinkronisasi penuh ke Supabase Auth.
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

    const admin = createSupabaseAdminClient();
    const { data: current } = await admin
      .from('profiles')
      .select('*')
      .eq('id', parsed.userId)
      .maybeSingle<ProfileRow>();
    if (!current) {
      throw new HttpApiError(404, 'MEMBER_NOT_FOUND', 'Akun anggota tidak ditemukan.');
    }

    // Cek bentrokan jika username atau email diubah
    const nextUsername = parsed.username ?? current.username;
    const nextEmail = parsed.email ?? current.email;
    if (parsed.username !== undefined || parsed.email !== undefined) {
      const { data: conflicts } = await admin
        .from('profiles')
        .select('id')
        .or(`username.eq.${nextUsername},email.eq.${nextEmail}`)
        .neq('id', parsed.userId);
      if (conflicts && conflicts.length > 0) {
        throw new HttpApiError(409, 'USER_EXISTS', 'Username atau Email sudah digunakan akun lain.');
      }
    }

    const emailChanged = parsed.email !== undefined && parsed.email !== current.email;
    const hasNewPassword = Boolean(parsed.newPassword && parsed.newPassword.length >= 8);
    if (emailChanged || hasNewPassword) {
      const authPatch: { email?: string; email_confirm?: boolean; password?: string } = {};
      if (emailChanged && parsed.email) {
        authPatch.email = parsed.email;
        authPatch.email_confirm = true;
      }
      if (hasNewPassword && parsed.newPassword) {
        authPatch.password = parsed.newPassword;
      }
      const { error: authErr } = await admin.auth.admin.updateUserById(parsed.userId, authPatch);
      if (authErr) throw new HttpApiError(400, 'AUTH_UPDATE_FAILED', authErr.message);
    }

    const patch: Partial<ProfileRow> = {};
    if (parsed.fullName !== undefined) patch.full_name = parsed.fullName;
    if (parsed.username !== undefined) patch.username = parsed.username;
    if (parsed.email !== undefined) patch.email = parsed.email;
    if (parsed.role !== undefined) patch.role = parsed.role;
    if (parsed.division !== undefined) patch.division = parsed.division;
    if (parsed.isActive !== undefined) patch.is_active = parsed.isActive;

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
      metadata: { ...patch, passwordReset: hasNewPassword },
    });
    return NextResponse.json({ success: true, data: updated });
  } catch (err) {
    return handleApiRouteError(err, 'PATCH /api/admin/members');
  }
}

/**
 * Menghapus akun anggota secara permanen (Auth + Profile) khusus Admin PSDM.
 * Sesi rapat yang pernah dibuat akun tersebut dialihkan kepemilikannya ke Admin PSDM.
 * @param request - NextRequest payload `adminDeleteMemberSchema`.
 * @returns Respons JSON ID akun yang dihapus.
 */
export async function DELETE(
  request: NextRequest
): Promise<NextResponse<ApiResponse<{ deletedUserId: string }>>> {
  try {
    const actor = await requirePsdmAdmin();
    const parsed = adminDeleteMemberSchema.parse(await request.json());

    if (parsed.userId === actor.userId) {
      throw new HttpApiError(400, 'CANNOT_DELETE_SELF', 'Tidak dapat menghapus akun sendiri.');
    }

    const admin = createSupabaseAdminClient();
    const { data: target } = await admin
      .from('profiles')
      .select('id, username, email, full_name')
      .eq('id', parsed.userId)
      .maybeSingle<Pick<ProfileRow, 'id' | 'username' | 'email' | 'full_name'>>();
    if (!target) {
      throw new HttpApiError(404, 'MEMBER_NOT_FOUND', 'Akun anggota tidak ditemukan.');
    }

    // Alihkan kepemilikan sesi rapat yang dibuat akun ini ke Admin PSDM agar riwayat rapat tetap aman
    const { error: reassignErr } = await admin
      .from('attendance_sessions')
      .update({ created_by: actor.userId })
      .eq('created_by', parsed.userId);
    if (reassignErr) throw new Error(`Gagal mengalihkan sesi rapat: ${reassignErr.message}`);

    // Hapus catatan kehadiran akun tersebut sebelum menghapus user (FK ON DELETE RESTRICT)
    const { error: recDelErr } = await admin
      .from('attendance_records')
      .delete()
      .eq('user_id', parsed.userId);
    if (recDelErr) throw new Error(`Gagal menghapus catatan kehadiran: ${recDelErr.message}`);

    // Hapus user dari Supabase Auth (otomatis cascade ke public.profiles & monthly_dues_payments)
    const { error: authDelErr } = await admin.auth.admin.deleteUser(parsed.userId);
    if (authDelErr) throw new Error(`Gagal menghapus akun Auth: ${authDelErr.message}`);

    await recordAuditLog({
      actorId: actor.userId,
      action: 'ADMIN_DELETE_MEMBER',
      targetType: 'PROFILE',
      targetId: parsed.userId,
      metadata: {
        deletedUsername: target.username,
        deletedEmail: target.email,
        deletedFullName: target.full_name,
      },
    });

    return NextResponse.json({ success: true, data: { deletedUserId: parsed.userId } });
  } catch (err) {
    return handleApiRouteError(err, 'DELETE /api/admin/members');
  }
}
