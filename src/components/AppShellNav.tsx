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
    <div className="min-h-screen text-[#F4F9FC]">
      {/* Floating Liquid Glass Top Header */}
      <div className="sticky top-0 z-30 px-3 pt-3 sm:px-6">
        <header className="liquid-glass-bar mx-auto flex max-w-6xl items-center justify-between rounded-full px-3.5 py-2 backdrop-blur-2xl sm:px-5">
          <div className="flex items-center gap-4">
            <Link href="/dashboard" className="flex items-center gap-2.5">
              <div
                aria-label={`Inisial ${profile.full_name}`}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#4D768A] bg-[#091720] text-xs font-extrabold tracking-wide text-[#ECF2F5]"
              >
                {accountInitials}
              </div>
              <div className="leading-tight">
                <p className="text-sm font-extrabold tracking-tight text-[#F4F9FC]">Sewangi QR</p>
                <p className="text-[11px] font-medium text-[#A5BCC8]">{profile.division}</p>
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
                    className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'liquid-glass-pill-active text-[#F4F9FC]'
                        : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
              <Link
                href="/checkin"
                className="ml-1 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold text-[#C6DCE6] transition hover:bg-white/10 hover:text-white"
              >
                <QrCode className="h-3.5 w-3.5" strokeWidth={2} />
                <span>Scan QR</span>
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/profile"
              title="Edit Akun Saya"
              className="rounded-full px-2.5 py-1 text-right transition hover:bg-white/10"
            >
              <p className="max-w-[115px] truncate text-xs font-bold text-[#F4F9FC] sm:max-w-none">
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
              className="rounded-full border border-[#294959] bg-[#091720]/85 px-3 py-1.5 text-xs font-semibold text-[#C6DCE6] transition hover:bg-[#091720] hover:text-white disabled:opacity-50"
            >
              {loggingOut ? '...' : 'Keluar'}
            </button>
          </div>
        </header>
      </div>

      {/* Main Content */}
      <main className="pb-safe-nav mx-auto max-w-6xl px-4 py-5 sm:px-6 md:pb-10">{children}</main>

      {/* Floating Liquid Glass Mobile Bottom Dock */}
      <nav
        aria-label="Navigasi Bawah Mobile"
        className="safe-bottom-bar liquid-glass-bar fixed inset-x-3 z-40 mx-auto max-w-md rounded-full px-2 py-1.5 backdrop-blur-2xl md:hidden"
      >
        <div
          className={`grid items-center gap-1 ${
            isAdmin || canManageDues ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          <Link
            href="/dashboard"
            aria-current={isActive('/dashboard', true) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition ${
              isActive('/dashboard', true)
                ? 'liquid-glass-pill-active text-[#F4F9FC]'
                : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Home className="h-4.5 w-4.5" strokeWidth={2} />
            <span className="mt-0.5">Beranda</span>
          </Link>

          <Link
            href="/checkin"
            aria-current={isActive('/checkin', false) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition ${
              isActive('/checkin', false)
                ? 'liquid-glass-pill-active text-[#F4F9FC]'
                : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <QrCode className="h-4.5 w-4.5" strokeWidth={2} />
            <span className="mt-0.5">Scan QR</span>
          </Link>

          <Link
            href="/dashboard/sessions"
            aria-current={isActive('/dashboard/sessions', false) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition ${
              isActive('/dashboard/sessions', false)
                ? 'liquid-glass-pill-active text-[#F4F9FC]'
                : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <Calendar className="h-4.5 w-4.5" strokeWidth={2} />
            <span className="mt-0.5">Rapat</span>
          </Link>

          <Link
            href="/dashboard/dues"
            aria-current={isActive('/dashboard/dues', true) ? 'page' : undefined}
            className={`flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition ${
              isActive('/dashboard/dues', true)
                ? 'liquid-glass-pill-active text-[#F4F9FC]'
                : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
            }`}
          >
            <DollarSign className="h-4.5 w-4.5" strokeWidth={2} />
            <span className="mt-0.5">Denda</span>
          </Link>

          {canManageDues && (
            <Link
              href="/dashboard/dues/manage"
              aria-current={isActive('/dashboard/dues/manage', false) ? 'page' : undefined}
              className={`flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition ${
                isActive('/dashboard/dues/manage', false)
                  ? 'liquid-glass-pill-active text-[#F4F9FC]'
                  : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
              }`}
            >
              <ClipboardCheck className="h-4.5 w-4.5" strokeWidth={2} />
              <span className="mt-0.5">Kelola</span>
            </Link>
          )}

          {isAdmin && (
            <Link
              href="/dashboard/admin"
              aria-current={isActive('/dashboard/admin', false) ? 'page' : undefined}
              className={`flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition ${
                isActive('/dashboard/admin', false)
                  ? 'liquid-glass-pill-active text-[#F4F9FC]'
                  : 'text-[#C6DCE6] hover:bg-white/10 hover:text-white'
              }`}
            >
              <Shield className="h-4.5 w-4.5" strokeWidth={2} />
              <span className="mt-0.5">Admin</span>
            </Link>
          )}
        </div>
      </nav>
    </div>
  );
}
