/**
 * @fileoverview POST `/api/auth/logout` — Menghapus sesi login pengguna.
 */

import { NextResponse } from 'next/server';
import type { ApiResponse } from '@/lib/domain/types';
import { handleApiRouteError } from '@/lib/server/auth-guard';
import { createSupabaseSsrClient } from '@/lib/server/supabase-server';

/**
 * Mengakhiri sesi Supabase Auth pengguna saat ini.
 * @returns Respons JSON logout.
 */
export async function POST(): Promise<NextResponse<ApiResponse<{ loggedOut: boolean }>>> {
  try {
    const supabase = await createSupabaseSsrClient();
    await supabase.auth.signOut();
    return NextResponse.json({ success: true, data: { loggedOut: true } });
  } catch (err) {
    return handleApiRouteError(err, 'POST /api/auth/logout');
  }
}
