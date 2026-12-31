/**
 * @fileoverview Layout `/checkin` untuk scan langsung dari kamera bawaan HP.
 * Bila pengguna sudah login, otomatis membungkus dengan `AppShellNav` (Header & Footer Liquid Glass).
 */

import { AppShellNav } from '@/components/AppShellNav';
import { getAuthenticatedActorOrNull } from '@/lib/server/auth-guard';
import { isSupabaseConfigured } from '@/lib/server/env';

export const dynamic = 'force-dynamic';

/**
 * Layout adaptif `/checkin` yang menjaga Header & Footer tampil bagi pengguna login.
 * @param props - Children halaman `/checkin`.
 * @returns Wrapper `AppShellNav` jika login, atau container polos bila belum login.
 */
export default async function CheckinLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (isSupabaseConfigured()) {
    const actor = await getAuthenticatedActorOrNull();
    if (actor) {
      return <AppShellNav profile={actor.profile}>{children}</AppShellNav>;
    }
  }
  return <main className="min-h-screen text-[#F4F9FC]">{children}</main>;
}
