'use client';

/**
 * @fileoverview Shell Navigasi Mobile-First (`AppShellNav`).
 * Menampilkan Top Header di desktop & mobile, serta Bottom Navigation Bar ramah jempol di layar HP.
 */

import { Calendar, ClipboardCheck, DollarSign, Home, QrCode, Shield } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ProfileRow } from '@/lib/domain/types';
import { getRoleBadge } from '@/lib/ui/formatters';

interface AppShellNavProps {
  profile: ProfileRow;
  children: React.ReactNode;
}

/**
 * Mengambil maksimal 2 huruf inisial dari nama lengkap akun untuk avatar header.
 * @param fullName - Nama lengkap pengguna.
 * @returns String inisial huruf kapital (1–2 karakter).
 */
function getAccountInitials(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'SQ';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Komponen tata letak navigasi utama bagi pengguna terautentikasi (Anggota, Bendahara, Admin PSDM).
 * @param props - Profil pengguna aktif dan konten halaman.
 * @returns Tata letak dengan header + bottom nav mobile.
 */
export function AppShellNav({ profile, children }: AppShellNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const roleBadge = getRoleBadge(profile.role);
  const isAdmin = profile.role === 'ADMIN_PSDM';
  const canManageDues = profile.role === 'BENDAHARA';
  const accountInitials = getAccountInitials(profile.full_name);

  const navItems = [
    { href: '/dashboard', label: 'Beranda', matchExact: true },
    { href: '/dashboard/sessions', label: 'Rapat', matchExact: false },
    { href: '/dashboard/dues', label: 'Denda', matchExact: true },
    ...(canManageDues
      ? [{ href: '/dashboard/dues/manage', label: 'Kelola Denda', matchExact: false }]
      : []),
    ...(isAdmin ? [{ href: '/dashboard/admin', label: 'Admin PSDM', matchExact: false }] : []),
  ];

  /**
   * Memeriksa apakah link navigasi sedang aktif.
   * @param href - Target path.
   * @param matchExact - True jika hanya cocok persis.
   * @returns Boolean aktif.
   */
  function isActive(href: string, matchExact: boolean): boolean {
    const normalizedPath = pathname.replace(/\/$/, '') || '/';
    const normalizedHref = href.replace(/\/$/, '') || '/';
    if (matchExact) return normalizedPath === normalizedHref;
    return normalizedPath === normalizedHref || normalizedPath.startsWith(`${normalizedHref}/`);
  }

  /**
   * Menghapus sesi login melalui POST `/api/auth/logout`.
   */
  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } finally {
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Header */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div
                aria-label={`Inisial ${profile.full_name}`}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-sm font-extrabold tracking-wide text-teal-400"
              >
                {accountInitials}
              </div>
              <div className="leading-tight">
                <p className="text-sm font-extrabold tracking-tight text-slate-900">Sewangi QR</p>
                <p className="text-[11px] text-slate-500">{profile.division}</p>
              </div>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi Utama">
              {navItems.map((item) => {
                const active = isActive(item.href, item.matchExact);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/checkin"
                className="ml-2 inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-teal-500"
              >
                <QrCode className="h-4 w-4" strokeWidth={2} />
                <span>Scan QR</span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            <Link
              href="/dashboard/profile"
              title="Edit Akun Saya"
              className="rounded-xl px-2 py-1 text-right transition hover:bg-slate-100"
            >
              <p className="max-w-[130px] truncate text-xs font-bold text-slate-900 sm:max-w-none">
                {profile.full_name}
              </p>
              <span
                className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-bold ${roleBadge.className}`}
              >
                {roleBadge.label} • Edit
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50"
            >
              {loggingOut ? '...' : 'Keluar'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-safe-nav mx-auto max-w-6xl px-4 py-5 sm:px-6 md:pb-10">{children}</main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Navigasi Bawah Mobile"
        className="safe-bottom-bar fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-1.5 pt-1.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] backdrop-blur md:hidden"
      >
        <div
          className={`mx-auto grid max-w-md items-center gap-1 ${
            isAdmin || canManageDues ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          <Link
            href="/dashboard"
            aria-current={isActive('/dashboard', true) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold transition ${
              isActive('/dashboard', true)
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Home className="h-5 w-5" strokeWidth={2} />
            <span className="mt-1">Beranda</span>
          </Link>

          <Link
            href="/checkin"
            aria-current={isActive('/checkin', false) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold transition ${
              isActive('/checkin', false)
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <QrCode className="h-5 w-5" strokeWidth={2} />
            <span className="mt-1">Scan QR</span>
          </Link>

          <Link
            href="/dashboard/sessions"
            aria-current={isActive('/dashboard/sessions', false) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold transition ${
              isActive('/dashboard/sessions', false)
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Calendar className="h-5 w-5" strokeWidth={2} />
            <span className="mt-1">Rapat</span>
          </Link>

          <Link
            href="/dashboard/dues"
            aria-current={isActive('/dashboard/dues', true) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold transition ${
              isActive('/dashboard/dues', true)
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <DollarSign className="h-5 w-5" strokeWidth={2} />
            <span className="mt-1">Denda</span>
          </Link>

          {canManageDues && (
            <Link
              href="/dashboard/dues/manage"
              aria-current={isActive('/dashboard/dues/manage', false) ? 'page' : undefined}
              className={`flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold transition ${
                isActive('/dashboard/dues/manage', false)
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <ClipboardCheck className="h-5 w-5" strokeWidth={2} />
              <span className="mt-1">Kelola</span>
            </Link>
          )}

          {isAdmin && (
            <Link
              href="/dashboard/admin"
              aria-current={isActive('/dashboard/admin', false) ? 'page' : undefined}
              className={`flex flex-col items-center rounded-xl py-1.5 text-[10px] font-bold transition ${
                isActive('/dashboard/admin', false)
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Shield className="h-5 w-5" strokeWidth={2} />
              <span className="mt-1">Admin</span>
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
