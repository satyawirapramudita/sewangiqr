/**
 * @fileoverview Pabrik klien Supabase SSR/Admin dan pencatatan jejak audit (`audit_logs`).
 */

import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv, getServerSecretsEnv } from './env';
import { logger } from './logger';

const PERSISTENT_AUTH_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 hari

/**
 * Menormalkan opsi cookie sesi Supabase agar selalu persisten di PWA Android/iOS
 * (eksplisit `Max-Age`, `Expires`, `Path=/`, `SameSite=Lax`, `HttpOnly`, dan `Secure` di produksi).
 * @param value - Nilai cookie (string kosong menandakan penghapusan cookie saat logout).
 * @param options - Opsi bawaan dari `@supabase/ssr`.
 * @returns Opsi cookie persisten yang aman.
 */
export function buildPersistentAuthCookieOptions(
  value: string,
  options?: CookieOptions
): CookieOptions {
  const isProd = process.env.NODE_ENV === 'production';
  const isClearing = value === '' || options?.maxAge === 0;

  if (isClearing) {
    return {
      ...options,
      path: '/',
      sameSite: 'lax',
      httpOnly: true,
      secure: isProd,
      maxAge: 0,
      expires: new Date(0),
    };
  }

  return {
    ...options,
    path: '/',
    sameSite: 'lax',
    httpOnly: true,
    secure: isProd,
    maxAge: PERSISTENT_AUTH_MAX_AGE_SECONDS,
    expires: new Date(Date.now() + PERSISTENT_AUTH_MAX_AGE_SECONDS * 1000),
  };
}

/**
 * Membuat klien Supabase SSR berbasis HTTP-Only Cookie pengguna (mematuhi RLS).
 * @returns Promise berisi SupabaseClient.
 */
export async function createSupabaseSsrClient(): Promise<SupabaseClient> {
  const { supabaseUrl, supabasePublishableKey } = getPublicSupabaseEnv();
  const cookieStore = await cookies();

  return createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) {
            cookieStore.set(name, value, buildPersistentAuthCookieOptions(value, options));
          }
        } catch {
          // Ditangani oleh src/proxy.ts pada Server Component read-only
        }
      },
    },
  });
}

/**
 * Membuat klien Supabase Service Role khusus backend server (tidak pernah diekspos ke klien).
 * @returns Instance SupabaseClient admin.
 */
export function createSupabaseAdminClient(): SupabaseClient {
  const { supabaseUrl, supabaseServiceRoleKey } = getServerSecretsEnv();
  return createClient(supabaseUrl, supabaseServiceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/**
 * Menyimpan baris log audit keamanan ke `public.audit_logs`.
 * @param input - Data pelaku, aksi, target, metadata, dan ipHash.
 */
export async function recordAuditLog(input: {
  actorId: string | null;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
  ipHash?: string | null;
}): Promise<void> {
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from('audit_logs').insert({
      actor_id: input.actorId,
      action: input.action,
      target_type: input.targetType,
      target_id: input.targetId,
      metadata: input.metadata ?? {},
      ip_hash: input.ipHash ?? null,
    });
    if (error) {
      logger.error('AUDIT_LOG_INSERT_FAILED', { action: input.action, dbError: error.message });
    }
  } catch (err) {
    logger.error('AUDIT_LOG_ERROR', {
      action: input.action,
      error: err instanceof Error ? err : new Error(String(err)),
    });
  }
}
