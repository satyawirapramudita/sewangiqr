/**
 * @fileoverview Modul Autentikasi & 4-Role RBAC Guard (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`)
 * serta penanganan error HTTP terpusat tanpa silent fail.
 */

import { NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { RotgDomainError } from '@/lib/domain/rotg-calculator';
import type { ApiErrorResponse, ProfileRow } from '@/lib/domain/types';
import { isSupabaseConfigured } from './env';
import { logger } from './logger';
import { createSupabaseAdminClient, createSupabaseSsrClient } from './supabase-server';

/**
 * Kelas error HTTP terstruktur untuk Route Handlers.
 */
export class HttpApiError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;

  /**
   * Membuat instance HttpApiError.
   * @param statusCode - Status HTTP.
   * @param errorCode - Kode error aplikasi.
   * @param message - Pesan ramah pengguna.
   */
  constructor(statusCode: number, errorCode: string, message: string) {
    super(message);
    this.name = 'HttpApiError';
    this.statusCode = statusCode;
    this.errorCode = errorCode;
  }
}

export interface AuthenticatedActor {
  userId: string;
  email: string;
  profile: ProfileRow;
}

/**
 * Memverifikasi sesi login aktif via `supabase.auth.getUser()` dan memuat profil/peran dari `profiles`.
 * @returns Objek AuthenticatedActor atau `null`.
 */
export async function getAuthenticatedActorOrNull(): Promise<AuthenticatedActor | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = await createSupabaseSsrClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return null;

    const admin = createSupabaseAdminClient();
    const { data: profile } = await admin
      .from('profiles')
      .select('*')
      .eq('id', user.id)
      .single<ProfileRow>();

    if (!profile || !profile.is_active) return null;
    return { userId: user.id, email: user.email ?? profile.email, profile };
  } catch (err) {
    logger.error('AUTH_CHECK_ERROR', { error: err instanceof Error ? err : new Error(String(err)) });
    return null;
  }
}

/**
 * Mewajibkan pengguna sudah login (`MEMBER`, `BENDAHARA`, atau `ADMIN_PSDM`).
 * @returns AuthenticatedActor aktif.
 * @throws {HttpApiError} 401 jika belum login.
 */
export async function requireAuthenticatedMember(): Promise<AuthenticatedActor> {
  const actor = await getAuthenticatedActorOrNull();
  if (!actor) {
    throw new HttpApiError(401, 'UNAUTHORIZED', 'Silakan masuk ke akun anggota terlebih dahulu.');
  }
  return actor;
}

/**
 * Mewajibkan peran `BENDAHARA` atau `ADMIN_PSDM` (khusus operasi toggle pelunasan ROTG).
 * @returns AuthenticatedActor berwenang.
 * @throws {HttpApiError} 403 jika bukan Bendahara maupun Admin PSDM.
 */
export async function requireBendaharaOrPsdm(): Promise<AuthenticatedActor> {
  const actor = await requireAuthenticatedMember();
  if (actor.profile.role !== 'BENDAHARA' && actor.profile.role !== 'ADMIN_PSDM') {
    logger.security('RBAC_BENDAHARA_DENIED', { userId: actor.userId, role: actor.profile.role });
    throw new HttpApiError(
      403,
      'FORBIDDEN_BENDAHARA_ONLY',
      'Hanya Bendahara atau Admin PSDM yang dapat mengubah status pelunasan iuran ROTG.'
    );
  }
  return actor;
}

/**
 * Mewajibkan peran `ADMIN_PSDM`.
 * @returns AuthenticatedActor dengan peran ADMIN_PSDM.
 * @throws {HttpApiError} 403 jika bukan Admin PSDM.
 */
export async function requirePsdmAdmin(): Promise<AuthenticatedActor> {
  const actor = await requireAuthenticatedMember();
  if (actor.profile.role !== 'ADMIN_PSDM') {
    logger.security('RBAC_PSDM_DENIED', { userId: actor.userId, role: actor.profile.role });
    throw new HttpApiError(403, 'FORBIDDEN_PSDM_ONLY', 'Akses khusus Admin Divisi PSDM.');
  }
  return actor;
}

/**
 * Memastikan aktor adalah pembuat sesi rapat tersebut ATAU `ADMIN_PSDM`.
 * @param sessionCreatorId - UUID pembuat sesi.
 * @param actor - Aktor yang sedang login.
 * @throws {HttpApiError} 403 jika tidak berwenang.
 */
export function assertSessionManagerOrPsdm(
  sessionCreatorId: string,
  actor: AuthenticatedActor
): void {
  if (actor.profile.role !== 'ADMIN_PSDM' && actor.userId !== sessionCreatorId) {
    logger.security('RBAC_SESSION_OWNER_DENIED', { actorId: actor.userId, sessionCreatorId });
    throw new HttpApiError(
      403,
      'FORBIDDEN_NOT_SESSION_OWNER',
      'Anda tidak memiliki wewenang mengelola sesi rapat milik anggota lain.'
    );
  }
}

/**
 * Menyeragamkan respons JSON error tanpa membocorkan stack trace internal.
 * @param error - Error tertangkap blok `catch`.
 * @param routeContext - Nama endpoint untuk log.
 * @returns NextResponse error terstruktur.
 */
export function handleApiRouteError(
  error: unknown,
  routeContext: string
): NextResponse<ApiErrorResponse> {
  if (error instanceof HttpApiError) {
    return NextResponse.json(
      { success: false, error: { code: error.errorCode, message: error.message } },
      { status: error.statusCode }
    );
  }
  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: error.issues[0]?.message ?? 'Format data input tidak valid.',
        },
      },
      { status: 400 }
    );
  }
  if (error instanceof RotgDomainError) {
    return NextResponse.json(
      { success: false, error: { code: error.code, message: error.message } },
      { status: 400 }
    );
  }
  logger.error('UNHANDLED_API_ERROR', {
    routeContext,
    error: error instanceof Error ? error : new Error(String(error)),
  });
  return NextResponse.json(
    {
      success: false,
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'Terjadi gangguan internal pada server. Silakan coba beberapa saat lagi.',
      },
    },
    { status: 500 }
  );
}
