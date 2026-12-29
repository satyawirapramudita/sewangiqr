/**
 * @fileoverview Pabrik klien Supabase SSR/Admin dan pencatatan jejak audit (`audit_logs`).
 */

import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { getPublicSupabaseEnv, getServerSecretsEnv } from './env';
import { logger } from './logger';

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
            cookieStore.set(name, value, options);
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
