'use client';

/**
 * @fileoverview Shell Navigasi Mobile-First (`AppShellNav`) dengan Floating Liquid Glass Chrome.
 * Menggunakan optimistic active tab state + sliding glass pill animation agar highlight icon
 * langsung berpindah tanpa delay saat user menekan menu di mobile maupun desktop.
 */

import { Calendar, ClipboardCheck, DollarSign, Home, QrCode, Shield } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
 * Memeriksa kecocokan path terhadap target navigasi.
 * @param currentPath - Path aktif atau path pending.
 * @param href - Target path navigasi.
 * @param matchExact - True jika hanya cocok persis.
 * @returns Boolean aktif.
 */
function matchesRoute(currentPath: string, href: string, matchExact: boolean): boolean {
  const normalizedPath = currentPath.replace(/\/$/, '') || '/';
  const normalizedHref = href.replace(/\/$/, '') || '/';
  if (normalizedHref === '/dashboard/checkin' && normalizedPath === '/checkin') {
    return true;
  }
  if (matchExact) return normalizedPath === normalizedHref;
  return normalizedPath === normalizedHref || normalizedPath.startsWith(`${normalizedHref}/`);
}

/**
 * Komponen tata letak navigasi utama bagi pengguna terautentikasi (Anggota, Bendahara, Admin PSDM).
 * @param props - Profil pengguna aktif dan konten halaman.
 * @returns Tata letak dengan Floating Liquid Glass Header & Sliding Bottom Dock.
 */
export function AppShellNav({ profile, children }: AppShellNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);
  // Optimistic pending href: langsung memindahkan highlight di frame yang sama saat user tap
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
  }, [pathname]);

  const effectivePath = pendingHref ?? pathname;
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

  const desktopTabs = [
    ...navItems.map((item) => ({ ...item, isScan: false })),
    { href: '/dashboard/checkin', label: 'Scan QR', matchExact: false, isScan: true },
  ];

  const activeDesktopIdx = desktopTabs.findIndex((t) =>
    matchesRoute(effectivePath, t.href, t.matchExact)
  );

  const desktopItemRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [desktopPill, setDesktopPill] = useState<{ left: number; width: number; visible: boolean }>({
    left: 0,
    width: 0,
    visible: false,
  });

  useLayoutEffect(() => {
    function measurePill() {
      if (activeDesktopIdx < 0) {
        setDesktopPill((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const el = desktopItemRefs.current[activeDesktopIdx];
      if (!el) return;
      setDesktopPill({
        left: el.offsetLeft,
        width: el.offsetWidth,
        visible: true,
      });
    }
    measurePill();
    window.addEventListener('resize', measurePill);
    return () => window.removeEventListener('resize', measurePill);
  }, [activeDesktopIdx]);

  const mobileTabs = [
    { href: '/dashboard', label: 'Beranda', icon: Home, matchExact: true },
    { href: '/dashboard/checkin', label: 'Scan QR', icon: QrCode, matchExact: false },
    { href: '/dashboard/sessions', label: 'Rapat', icon: Calendar, matchExact: false },
    { href: '/dashboard/dues', label: 'Denda', icon: DollarSign, matchExact: true },
    ...(canManageDues
      ? [{ href: '/dashboard/dues/manage', label: 'Kelola', icon: ClipboardCheck, matchExact: false }]
      : []),
    ...(isAdmin
      ? [{ href: '/dashboard/admin', label: 'Admin', icon: Shield, matchExact: false }]
      : []),
  ];

  const activeMobileIdx = mobileTabs.findIndex((t) =>
    matchesRoute(effectivePath, t.href, t.matchExact)
  );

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
            <Link
              href="/dashboard"
              prefetch={true}
              onClick={() => setPendingHref('/dashboard')}
              className="flex items-center gap-2.5"
            >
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

            {/* Desktop Nav with Smooth Sliding Frosted Pill */}
            <nav className="relative hidden items-center gap-1 md:flex" aria-label="Navigasi Utama">
              {/* Animated Sliding Frosted Pill Indicator (Desktop) */}
              <div
                aria-hidden="true"
                className="liquid-glass-pill-active pointer-events-none absolute inset-y-0 left-0 rounded-full transition-[transform,width,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                style={{
                  transform: `translate3d(${desktopPill.left}px, 0, 0)`,
                  width: `${desktopPill.width}px`,
                  opacity: desktopPill.visible ? 1 : 0,
                }}
              />
              {desktopTabs.map((item, idx) => {
                const active = idx === activeDesktopIdx;
                return (
                  <Link
                    key={item.href}
                    ref={(el) => {
                      desktopItemRefs.current[idx] = el;
                    }}
                    href={item.href}
                    prefetch={true}
                    onClick={() => setPendingHref(item.href)}
                    aria-current={active ? 'page' : undefined}
                    className={`relative z-10 inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors duration-200 ${
                      active ? 'text-[#F4F9FC]' : 'text-[#C6DCE6] hover:text-white'
                    }`}
                  >
                    {item.isScan && (
                      <QrCode
                        className={`h-3.5 w-3.5 transition-transform duration-200 ${
                          active ? 'scale-105' : 'scale-100'
                        }`}
                        strokeWidth={active ? 2.2 : 1.9}
                      />
                    )}
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard/profile"
              prefetch={true}
              onClick={() => setPendingHref('/dashboard/profile')}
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

      {/* Floating Liquid Glass Mobile Bottom Dock with Smooth Sliding Pill */}
      <nav
        aria-label="Navigasi Bawah Mobile"
        className="safe-bottom-bar liquid-glass-bar fixed inset-x-3 z-40 mx-auto max-w-md rounded-full p-1.5 backdrop-blur-2xl md:hidden"
      >
        <div
          className={`relative grid items-center ${
            mobileTabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
          }`}
        >
          {/* Animated Sliding Frosted Pill Indicator */}
          {activeMobileIdx >= 0 && (
            <div
              aria-hidden="true"
              className="liquid-glass-pill-active pointer-events-none absolute inset-y-0 left-0 rounded-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
              style={{
                width: `${100 / mobileTabs.length}%`,
                transform: `translateX(${activeMobileIdx * 100}%)`,
              }}
            />
          )}

          {mobileTabs.map((tab, idx) => {
            const Icon = tab.icon;
            const active = idx === activeMobileIdx;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                prefetch={true}
                onClick={() => setPendingHref(tab.href)}
                aria-current={active ? 'page' : undefined}
                className={`relative z-10 flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold transition-colors duration-200 ${
                  active ? 'text-[#F4F9FC]' : 'text-[#A5BCC8] hover:text-white'
                }`}
              >
                <Icon
                  className={`h-4.5 w-4.5 transition-transform duration-200 ${
                    active ? 'scale-105' : 'scale-100'
                  }`}
                  strokeWidth={active ? 2.2 : 1.9}
                />
                <span className="mt-0.5">{tab.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
