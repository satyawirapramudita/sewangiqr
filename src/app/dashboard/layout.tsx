/**
 * @fileoverview Server Layout untuk seluruh halaman terautentikasi `/dashboard/*`.
 * Memverifikasi sesi Supabase di server dan merender `AppShellNav`.
 */

import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppShellNav } from '@/components/AppShellNav';
import { getAuthenticatedActorOrNull } from '@/lib/server/auth-guard';
import { isSupabaseConfigured } from '@/lib/server/env';

export const dynamic = 'force-dynamic';

/**
 * Layout server untuk area dashboard QR-Wanci.
 * @param props - Children halaman dashboard.
 * @returns Shell terautentikasi atau panduan setup bila env belum diisi.
 */
export default async function DashboardLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  if (!isSupabaseConfigured()) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-100 p-6">
        <div className="max-w-lg rounded-2xl border border-amber-200 bg-white p-6 shadow-md">
          <p className="text-xs font-bold uppercase tracking-wider text-amber-700">
            Konfigurasi Environment Belum Lengkap
          </p>
          <h1 className="mt-1 text-xl font-extrabold text-slate-900">
            Hubungkan Supabase di `.env.local`
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            Salin file <code className="rounded bg-slate-100 px-1.5 py-0.5">.env.example</code>{' '}
            menjadi <code className="rounded bg-slate-100 px-1.5 py-0.5">.env.local</code>, isi
            kredensial Supabase Anda, lalu jalankan migrasi SQL{' '}
            <code className="rounded bg-slate-100 px-1.5 py-0.5">
              supabase/migrations/0001_init_qrwanci_schema.sql
            </code>
            .
          </p>
          <Link
            href="/"
            className="mt-5 inline-block rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white"
          >
            ← Kembali ke Beranda
          </Link>
        </div>
      </main>
    );
  }

  const actor = await getAuthenticatedActorOrNull();
  if (!actor) {
    redirect('/login');
  }

  return <AppShellNav profile={actor.profile}>{children}</AppShellNav>;
}
