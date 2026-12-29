/**
 * @fileoverview `/api/admin/settings` — Pengaturan Kode Undangan Tim & Default Fallback ROTG PSDM.
 */

import { createHash } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { resolveRotgConfig } from '@/lib/domain/rotg-calculator';
import type { ApiResponse, OrgSettingsRow } from '@/lib/domain/types';
import { handleApiRouteError, requirePsdmAdmin } from '@/lib/server/auth-guard';
import { getGoogleSheetsEnvOrNull } from '@/lib/server/env';
import { createSupabaseAdminClient, recordAuditLog } from '@/lib/server/supabase-server';
import { adminOrgSettingsSchema } from '@/lib/validation/schemas';

export interface SafeOrgSettingsData {
  teamName: string;
  inviteEnabled: boolean;
  hasInviteCodeConfigured: boolean;
  defaultRotgEnabled: boolean;
  defaultGraceMinutes: number;
  defaultIntervalMinutes: number;
  defaultPenaltyPerInterval: number;
  defaultMaxPenalty: number;
  googleSheetsConfigured: boolean;
  googleSpreadsheetTab: string;
}

/**
 * Mengambil pengaturan organisasi tanpa membocorkan hash kode undangan.
 * @returns Respons JSON pengaturan organisasi.
 */
export async function GET(): Promise<NextResponse<ApiResponse<SafeOrgSettingsData>>> {
  try {
    await requirePsdmAdmin();
    const admin = createSupabaseAdminClient();
    const { data: row, error } = await admin.from('org_settings').select('*').eq('id', 1).single<OrgSettingsRow>();
    if (error || !row) throw new Error('Gagal memuat pengaturan organisasi.');
    const sheets = getGoogleSheetsEnvOrNull();

    return NextResponse.json({
      success: true,
      data: {
        teamName: row.team_name,
        inviteEnabled: row.invite_enabled,
        hasInviteCodeConfigured: Boolean(row.invite_code_hash),
        defaultRotgEnabled: row.default_rotg_enabled,
        defaultGraceMinutes: row.default_grace_minutes,
        defaultIntervalMinutes: row.default_interval_minutes,
        defaultPenaltyPerInterval: row.default_penalty_per_interval,
        defaultMaxPenalty: row.default_max_penalty,
        googleSheetsConfigured: Boolean(sheets),
        googleSpreadsheetTab: sheets?.tabName ?? 'Rekap_Presensi',
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'GET /api/admin/settings');
  }
}

/**
 * Memperbarui pengaturan default ROTG dan/atau memutar Kode Undangan Tim KKN.
 * @param request - NextRequest payload `adminOrgSettingsSchema`.
 * @returns Respons JSON pengaturan terbaru.
 */
export async function PUT(request: NextRequest): Promise<NextResponse<ApiResponse<SafeOrgSettingsData>>> {
  try {
    const actor = await requirePsdmAdmin();
    const parsed = adminOrgSettingsSchema.parse(await request.json());
    const validRotg = resolveRotgConfig({
      enabled: parsed.defaultRotgEnabled,
      graceMinutes: parsed.defaultGraceMinutes,
      intervalMinutes: parsed.defaultIntervalMinutes,
      penaltyPerInterval: parsed.defaultPenaltyPerInterval,
      maxPenalty: parsed.defaultMaxPenalty,
    });

    const updateData: Record<string, unknown> = {
      team_name: parsed.teamName,
      invite_enabled: parsed.inviteEnabled,
      default_rotg_enabled: validRotg.enabled,
      default_grace_minutes: validRotg.graceMinutes,
      default_interval_minutes: validRotg.intervalMinutes,
      default_penalty_per_interval: validRotg.penaltyPerInterval,
      default_max_penalty: validRotg.maxPenalty,
      updated_by: actor.userId,
    };
    if (parsed.newInviteCode && parsed.newInviteCode.length >= 4) {
      updateData.invite_code_hash = createHash('sha256').update(parsed.newInviteCode.trim()).digest('hex');
    }

    const admin = createSupabaseAdminClient();
    const { data: updated, error } = await admin
      .from('org_settings')
      .update(updateData)
      .eq('id', 1)
      .select('*')
      .single<OrgSettingsRow>();
    if (error || !updated) throw new Error(error?.message ?? 'Gagal menyimpan pengaturan.');

    await recordAuditLog({
      actorId: actor.userId,
      action: 'ADMIN_UPDATE_ORG_SETTINGS',
      targetType: 'ORG_SETTINGS',
      targetId: '1',
      metadata: { inviteRotated: Boolean(parsed.newInviteCode) },
    });
    const sheets = getGoogleSheetsEnvOrNull();

    return NextResponse.json({
      success: true,
      data: {
        teamName: updated.team_name,
        inviteEnabled: updated.invite_enabled,
        hasInviteCodeConfigured: Boolean(updated.invite_code_hash),
        defaultRotgEnabled: updated.default_rotg_enabled,
        defaultGraceMinutes: updated.default_grace_minutes,
        defaultIntervalMinutes: updated.default_interval_minutes,
        defaultPenaltyPerInterval: updated.default_penalty_per_interval,
        defaultMaxPenalty: updated.default_max_penalty,
        googleSheetsConfigured: Boolean(sheets),
        googleSpreadsheetTab: sheets?.tabName ?? 'Rekap_Presensi',
      },
    });
  } catch (err) {
    return handleApiRouteError(err, 'PUT /api/admin/settings');
  }
}
