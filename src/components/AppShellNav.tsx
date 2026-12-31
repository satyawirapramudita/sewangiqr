'use client';

/**
 * @fileoverview Shell Navigasi Mobile-First (`AppShellNav`) dengan Floating Liquid Glass Chrome.
 * Menggunakan Opsi 2: `motion/react` Spring Physics (`layoutId`) + optimistic active state
 * sehingga *glass pill* bertransformasi elastis (momentum + overshoot lembut) di Desktop & Mobile.
 */

import { Calendar, ClipboardCheck, DollarSign, Home, QrCode, Shield } from 'lucide-react';
import { LayoutGroup, motion } from 'motion/react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { ProfileRow } from '@/lib/domain/types';
import { getRoleBadge } from '@/lib/ui/formatters';

interface AppShellNavProps {
  profile: ProfileRow;
  children: React.ReactNode;
}

const SPRING_DESKTOP = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 28,
  mass: 0.85,
};

const SPRING_MOBILE = {
  type: 'spring' as const,
  stiffness: 440,
  damping: 26,
  mass: 0.8,
};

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
 * @returns Tata letak dengan Floating Liquid Glass Header & Spring Morph Bottom Dock.
 */
export function AppShellNav({ profile, children }: AppShellNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const mainRef = useRef<HTMLElement | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  // Optimistic pending href: langsung memicu animasi spring di frame yang sama saat user klik/tap
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  useEffect(() => {
    setPendingHref(null);
    // Reset scroll internal ke atas saat pindah halaman tanpa menggeser Header/Footer
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);

  const effectivePath = pendingHref ?? pathname;
  const roleBadge = getRoleBadge(profile.role);
  const isAdmin = profile.role === 'ADMIN_PSDM';
  const canManageDues = profile.role === 'BENDAHARA';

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
    <div className="ocean-backdrop relative h-dvh w-full overflow-hidden text-[#F4F9FC]">
      {/* Full-Height Scrollable Main Content — glides visibly behind frosted Header & Footer */}
      <main
        ref={mainRef}
        className="h-full w-full overflow-y-auto overflow-x-hidden overscroll-y-contain pt-[5.25rem] pb-[6.25rem] md:pb-10"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-6">{children}</div>
      </main>

      {/* Locked Floating Top Header (overlaid on top of scrolling content) */}
      <div className="pointer-events-none absolute inset-x-0 top-3 z-30 px-3 sm:px-6">
        <header className="liquid-glass-bar pointer-events-auto mx-auto flex w-full max-w-6xl items-center justify-between gap-2 overflow-hidden rounded-full px-3 py-2 backdrop-blur-2xl sm:px-5">
          <div className="flex shrink-0 items-center gap-3 sm:gap-4">
            <Link
              href="/dashboard"
              prefetch={true}
              onClick={() => setPendingHref('/dashboard')}
              className="flex items-center gap-2 sm:gap-2.5"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#4D768A] bg-[#091720] p-0.5 sm:h-9 sm:w-9">
                <Image
                  src="/sewangi-logo.png"
                  alt="Logo Sewangi Wanci"
                  width={36}
                  height={36}
                  priority
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="leading-tight">
                <p className="whitespace-nowrap text-xs font-extrabold tracking-tight text-[#F4F9FC] sm:text-sm">
                  Sewangi QR
                </p>
                <p className="max-w-[78px] truncate text-[10px] font-medium text-[#A5BCC8] sm:max-w-none sm:text-[11px]">
                  {profile.division}
                </p>
              </div>
            </Link>

            {/* Desktop Nav with Spring Physics layoutId Glass Morph */}
            <LayoutGroup id="desktop-glass-nav">
              <nav className="relative hidden items-center gap-1 md:flex" aria-label="Navigasi Utama">
                {desktopTabs.map((item) => {
                  const active = matchesRoute(effectivePath, item.href, item.matchExact);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => setPendingHref(item.href)}
                      aria-current={active ? 'page' : undefined}
                      className="relative rounded-full px-3.5 py-1.5 text-xs font-semibold"
                    >
                      {active && (
                        <motion.div
                          layoutId="desktop-glass-pill"
                          transition={SPRING_DESKTOP}
                          aria-hidden="true"
                          className="liquid-glass-pill-active pointer-events-none absolute inset-0 rounded-full"
                        />
                      )}
                      <motion.span
                        whileTap={{ scale: 0.94 }}
                        className={`relative z-10 inline-flex items-center gap-1.5 transition-colors duration-200 ${
                          active ? 'text-[#F4F9FC]' : 'text-[#C6DCE6] hover:text-white'
                        }`}
                      >
                        {item.isScan && (
                          <QrCode
                            className={`h-3.5 w-3.5 transition-transform duration-200 ${
                              active ? 'scale-110' : 'scale-100'
                            }`}
                            strokeWidth={active ? 2.2 : 1.9}
                          />
                        )}
                        <span>{item.label}</span>
                      </motion.span>
                    </Link>
                  );
                })}
              </nav>
            </LayoutGroup>
          </div>

          <div className="flex min-w-0 items-center justify-end gap-1.5 sm:gap-2">
            <Link
              href="/dashboard/profile"
              prefetch={true}
              onClick={() => setPendingHref('/dashboard/profile')}
              title="Edit Akun Saya"
              className="min-w-0 overflow-hidden rounded-full px-1.5 py-0.5 text-right transition hover:bg-white/10 sm:px-2.5 sm:py-1"
            >
              <p className="truncate text-[11px] font-bold text-[#F4F9FC] sm:text-xs">
                {profile.full_name}
              </p>
              <span
                className={`inline-block max-w-full truncate rounded-full border px-2 py-0.5 text-[9px] font-bold sm:text-[10px] ${roleBadge.className}`}
              >
                {roleBadge.label} • Edit
              </span>
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="shrink-0 rounded-full border border-[#294959] bg-[#091720]/85 px-2.5 py-1.5 text-[11px] font-semibold text-[#C6DCE6] transition hover:bg-[#091720] hover:text-white disabled:opacity-50 sm:px-3 sm:text-xs"
            >
              {loggingOut ? '...' : 'Keluar'}
            </button>
          </div>
        </header>
      </div>

      {/* Locked Floating Mobile Bottom Dock (overlaid on top of scrolling content) */}
      <LayoutGroup id="mobile-glass-dock">
        <div className="pointer-events-none absolute inset-x-0 bottom-3 z-40 px-3 md:hidden">
          <nav
            aria-label="Navigasi Bawah Mobile"
            className="liquid-glass-bar pointer-events-auto mx-auto w-full max-w-md rounded-full p-1.5 backdrop-blur-2xl"
          >
            <div
              className={`relative grid items-center ${
                mobileTabs.length === 5 ? 'grid-cols-5' : 'grid-cols-4'
              }`}
            >
              {mobileTabs.map((tab) => {
                const Icon = tab.icon;
                const active = matchesRoute(effectivePath, tab.href, tab.matchExact);
                return (
                  <Link
                    key={tab.href}
                    href={tab.href}
                    prefetch={true}
                    onClick={() => setPendingHref(tab.href)}
                    aria-current={active ? 'page' : undefined}
                    className="relative flex flex-col items-center rounded-full py-1.5 text-[10px] font-bold"
                  >
                    {active && (
                      <motion.div
                        layoutId="mobile-glass-pill"
                        transition={SPRING_MOBILE}
                        aria-hidden="true"
                        className="liquid-glass-pill-active pointer-events-none absolute inset-0 rounded-full"
                      />
                    )}
                    <motion.span
                      whileTap={{ scale: 0.9 }}
                      animate={{ scale: active ? 1.08 : 1, y: active ? -1 : 0 }}
                      transition={SPRING_MOBILE}
                      className={`relative z-10 flex flex-col items-center transition-colors duration-200 ${
                        active ? 'text-[#F4F9FC]' : 'text-[#A5BCC8] hover:text-white'
                      }`}
                    >
                      <Icon className="h-4.5 w-4.5" strokeWidth={active ? 2.2 : 1.9} />
                      <span className="mt-0.5">{tab.label}</span>
                    </motion.span>
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </LayoutGroup>
    </div>
  );
}
