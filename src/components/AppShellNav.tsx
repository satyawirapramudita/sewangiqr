'use client';

/**
 * @fileoverview Shell Navigasi Mobile-First (`AppShellNav`) dengan Floating Liquid Glass Chrome,
 * Spring Physics (`layoutId`), indikator Red Dot in-app (`Rapat` & `Denda`), dan tombol aktivasi
 * Web Push Notification (Desktop Browser & Mobile PWA).
 */

import {
  Bell,
  BellOff,
  BellRing,
  Calendar,
  ClipboardCheck,
  DollarSign,
  Home,
  QrCode,
  Shield,
} from 'lucide-react';
import { AnimatePresence, LayoutGroup, motion } from 'motion/react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProfileRow } from '@/lib/domain/types';
import { getRoleBadge } from '@/lib/ui/formatters';

interface AppShellNavProps {
  profile: ProfileRow;
  children: React.ReactNode;
}

type PushUiState = 'unsupported' | 'idle' | 'subscribed' | 'denied' | 'busy';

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
 * Mengonversi VAPID Public Key Base64URL menjadi `Uint8Array` untuk `PushManager.subscribe()`.
 * @param base64String - String Base64URL VAPID public key.
 * @returns Buffer `Uint8Array` siap pakai.
 */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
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
 * @returns Tata letak dengan Floating Liquid Glass Header, Red Dot badges, & Spring Morph Bottom Dock.
 */
export function AppShellNav({ profile, children }: AppShellNavProps) {
  const pathname = usePathname();
  const router = useRouter();
  const mainRef = useRef<HTMLElement | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);

  // State indikator Red Dot & Web Push
  const [hasSessionsDot, setHasSessionsDot] = useState(false);
  const [hasDuesDot, setHasDuesDot] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [pushState, setPushState] = useState<PushUiState>('idle');
  const [pushMenuOpen, setPushMenuOpen] = useState(false);
  const [showLoginNotifPrompt, setShowLoginNotifPrompt] = useState(false);
  const [pushToast, setPushToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const pushMenuRef = useRef<HTMLDivElement | null>(null);
  const bellBtnRef = useRef<HTMLButtonElement | null>(null);

  const showToast = useCallback((message: string) => {
    setPushToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setPushToast(null), 3500);
  }, []);

  /**
   * Memuat status Red Dot (`Rapat` & `Denda`) dan VAPID public key dari server.
   */
  const fetchBadges = useCallback(async () => {
    try {
      const res = await fetch('/api/notifications/badges', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as {
        success?: boolean;
        data?: {
          hasSessionsDot: boolean;
          hasDuesDot: boolean;
          vapidPublicKey: string | null;
        };
      };
      if (json.success && json.data) {
        const onSessionsPage = pathname.startsWith('/dashboard/sessions');
        setHasSessionsDot(onSessionsPage ? false : json.data.hasSessionsDot);
        setHasDuesDot(json.data.hasDuesDot);
        if (json.data.vapidPublicKey) {
          setVapidPublicKey(json.data.vapidPublicKey);
        }
      }
    } catch {
      // Abaikan kesalahan jaringan sementara pada polling badge
    }
  }, [pathname]);

  /**
   * Menandai halaman Rapat sudah dilihat sehingga Red Dot langsung hilang.
   */
  const markSessionsSeen = useCallback(async () => {
    setHasSessionsDot(false);
    try {
      await fetch('/api/notifications/mark-sessions-seen', { method: 'POST' });
    } catch {
      // Abaikan kesalahan sementara
    }
  }, []);

  useEffect(() => {
    setPendingHref(null);
    setPushMenuOpen(false);
    setLogoutModalOpen(false);
    mainRef.current?.scrollTo({ top: 0, behavior: 'instant' });
    if (pathname.startsWith('/dashboard/sessions')) {
      void markSessionsSeen();
    }
    void fetchBadges();
  }, [pathname, fetchBadges, markSessionsSeen]);

  // Tampilkan pop-up prompt sederhana (non-interaktif) setiap kali user baru saja login
  useEffect(() => {
    let timer: number | null = null;
    try {
      if (window.sessionStorage.getItem('sewangi_just_logged_in') === '1') {
        window.sessionStorage.removeItem('sewangi_just_logged_in');
        setShowLoginNotifPrompt(true);
        timer = window.setTimeout(() => setShowLoginNotifPrompt(false), 6500);
      }
    } catch {
      // Abaikan jika sessionStorage tidak tersedia
    }
    return () => {
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  // Tutup modal konfirmasi keluar dengan tombol Escape
  useEffect(() => {
    if (!logoutModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loggingOut) setLogoutModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [logoutModalOpen, loggingOut]);

  // Tutup popover notifikasi saat klik di luar atau tekan Escape
  useEffect(() => {
    if (!pushMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        target &&
        !pushMenuRef.current?.contains(target) &&
        !bellBtnRef.current?.contains(target)
      ) {
        setPushMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPushMenuOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [pushMenuOpen]);

  // Refresh badge saat tab kembali aktif atau setiap 60 detik
  useEffect(() => {
    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        void fetchBadges();
      }
    };
    const onSwMessage = (event: MessageEvent) => {
      if (event.data && event.data.type === 'SEWANGI_REFRESH_BADGES') {
        void fetchBadges();
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', onSwMessage);
    }

    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void fetchBadges();
      }
    }, 20_000);

    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', onSwMessage);
      }
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
      window.clearInterval(interval);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [fetchBadges]);

  // Deteksi dukungan Web Push & status langganan perangkat saat ini
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window) ||
      !('Notification' in window)
    ) {
      setPushState('unsupported');
      return;
    }

    if (Notification.permission === 'denied') {
      setPushState('denied');
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
        const existing = await reg.pushManager.getSubscription();
        if (!cancelled) {
          setPushState(existing ? 'subscribed' : 'idle');
        }
      } catch {
        if (!cancelled) setPushState('idle');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  /**
   * Mengaktifkan atau menonaktifkan Web Push Notification dari slider Liquid Glass.
   * Setiap kali diaktifkan, selalu memanggil `Notification.requestPermission()` (desktop & mobile).
   */
  async function handleTogglePush() {
    if (pushState === 'busy') return;
    if (pushState === 'unsupported') {
      showToast('Browser/perangkat ini belum mendukung Web Push Notification.');
      return;
    }

    const turningOff = pushState === 'subscribed';
    setPushState('busy');
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      const existing = await registration.pushManager.getSubscription();

      if (turningOff) {
        if (existing) {
          const endpoint = existing.endpoint;
          await existing.unsubscribe();
          await fetch('/api/notifications/subscribe', {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ endpoint }),
          });
        }
        setPushState('idle');
        showToast('Notifikasi perangkat dinonaktifkan.');
        return;
      }

      // Selalu kirim request izin notifikasi setiap kali pengguna menyalakan slider (Desktop & Mobile)
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setPushState(permission === 'denied' ? 'denied' : 'idle');
        showToast(
          permission === 'denied'
            ? 'Izin notifikasi diblokir. Aktifkan di pengaturan browser/HP Anda.'
            : 'Izin notifikasi tidak diberikan.'
        );
        return;
      }

      let publicKey = vapidPublicKey ?? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null;
      if (!publicKey) {
        const badgeRes = await fetch('/api/notifications/badges', { cache: 'no-store' });
        if (badgeRes.ok) {
          const badgeJson = (await badgeRes.json()) as {
            success?: boolean;
            data?: { vapidPublicKey?: string | null };
          };
          publicKey = badgeJson.data?.vapidPublicKey ?? null;
          if (publicKey) setVapidPublicKey(publicKey);
        }
      }

      if (!publicKey) {
        setPushState('idle');
        showToast('Konfigurasi VAPID server belum aktif.');
        return;
      }

      const subscription =
        existing ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        }));
      const json = subscription.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error('Data langganan push tidak lengkap.');
      }

      const res = await fetch('/api/notifications/subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpoint: json.endpoint,
          keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
        }),
      });
      if (!res.ok) {
        throw new Error('Gagal menyimpan langganan notifikasi ke server.');
      }

      setPushState('subscribed');
      showToast('Notifikasi perangkat aktif!');
    } catch {
      setPushState('idle');
      showToast('Gagal mengatur notifikasi perangkat. Coba lagi.');
    }
  }

  const effectivePath = pendingHref ?? pathname;
  const roleBadge = getRoleBadge(profile.role);
  const isAdmin = profile.role === 'ADMIN_PSDM';
  const canManageDues = profile.role === 'BENDAHARA';

  const navItems = [
    { href: '/dashboard', label: 'Beranda', matchExact: true, showDot: false },
    { href: '/dashboard/sessions', label: 'Rapat', matchExact: false, showDot: hasSessionsDot },
    { href: '/dashboard/dues', label: 'Denda', matchExact: true, showDot: hasDuesDot },
    ...(canManageDues
      ? [
          {
            href: '/dashboard/dues/manage',
            label: 'Kelola Denda',
            matchExact: false,
            showDot: false,
          },
        ]
      : []),
    ...(isAdmin
      ? [{ href: '/dashboard/admin', label: 'Admin PSDM', matchExact: false, showDot: false }]
      : []),
  ];

  const desktopTabs = [
    ...navItems.map((item) => ({ ...item, isScan: false })),
    {
      href: '/dashboard/checkin',
      label: 'Scan QR',
      matchExact: false,
      showDot: false,
      isScan: true,
    },
  ];

  const mobileTabs = [
    { href: '/dashboard', label: 'Beranda', icon: Home, matchExact: true, showDot: false },
    { href: '/dashboard/checkin', label: 'Scan QR', icon: QrCode, matchExact: false, showDot: false },
    {
      href: '/dashboard/sessions',
      label: 'Rapat',
      icon: Calendar,
      matchExact: false,
      showDot: hasSessionsDot,
    },
    {
      href: '/dashboard/dues',
      label: 'Denda',
      icon: DollarSign,
      matchExact: true,
      showDot: hasDuesDot,
    },
    ...(canManageDues
      ? [
          {
            href: '/dashboard/dues/manage',
            label: 'Kelola',
            icon: ClipboardCheck,
            matchExact: false,
            showDot: false,
          },
        ]
      : []),
    ...(isAdmin
      ? [{ href: '/dashboard/admin', label: 'Admin', icon: Shield, matchExact: false, showDot: false }]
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
    <div className="ocean-backdrop fixed inset-0 w-full overflow-hidden text-[#F4F9FC]">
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
                <p className="max-w-[70px] truncate text-[10px] font-medium text-[#A5BCC8] sm:max-w-none sm:text-[11px]">
                  {profile.division}
                </p>
              </div>
            </Link>

            {/* Desktop Nav with Spring Physics layoutId Glass Morph + Red Dot Indicators */}
            <LayoutGroup id="desktop-glass-nav">
              <nav className="relative hidden items-center gap-1 md:flex" aria-label="Navigasi Utama">
                {desktopTabs.map((item) => {
                  const active = matchesRoute(effectivePath, item.href, item.matchExact);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      prefetch={true}
                      onClick={() => {
                        setPendingHref(item.href);
                        if (item.href === '/dashboard/sessions') setHasSessionsDot(false);
                      }}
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
                      {item.showDot && (
                        <span
                          aria-label={`Notifikasi baru pada ${item.label}`}
                          className="pointer-events-none absolute right-0.5 top-0.5 z-20 h-2.5 w-2.5 rounded-full bg-[#FF2D20]"
                        />
                      )}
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

            {pushState !== 'unsupported' && (
              <button
                ref={bellBtnRef}
                type="button"
                onClick={() => {
                  setShowLoginNotifPrompt(false);
                  setPushMenuOpen((prev) => !prev);
                }}
                aria-expanded={pushMenuOpen}
                aria-haspopup="dialog"
                title="Pengaturan Notifikasi"
                aria-label="Buka pengaturan notifikasi"
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition ${
                  pushState === 'subscribed'
                    ? 'border-[#226650] bg-[#133A2E]/90 text-[#6EE7B7] hover:bg-[#133A2E]'
                    : pushState === 'denied'
                      ? 'border-[#7A2E3F] bg-[#3D1822]/85 text-[#FDA4AF]'
                      : 'border-[#294959] bg-[#091720]/85 text-[#C6DCE6] hover:bg-[#091720] hover:text-white'
                } ${pushMenuOpen ? 'ring-2 ring-[#7EC8E3]/50' : ''}`}
              >
                {pushState === 'subscribed' ? (
                  <BellRing className="h-3.5 w-3.5" />
                ) : pushState === 'denied' ? (
                  <BellOff className="h-3.5 w-3.5" />
                ) : (
                  <Bell className="h-3.5 w-3.5" />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setPushMenuOpen(false);
                setLogoutModalOpen(true);
              }}
              disabled={loggingOut}
              className="shrink-0 rounded-full border border-[#8F3549] bg-[#4A1C28]/90 px-2.5 py-1.5 text-[11px] font-semibold text-[#FECDD3] transition hover:bg-[#612333] hover:text-white disabled:opacity-50 sm:px-3 sm:text-xs"
            >
              {loggingOut ? '...' : 'Keluar'}
            </button>
          </div>
        </header>

        {/* Liquid Glass Notification Slider Popover */}
        <div className="mx-auto w-full max-w-6xl">
          <AnimatePresence>
            {pushMenuOpen && (
              <motion.div
                ref={pushMenuRef}
                role="dialog"
                aria-label="Pengaturan Notifikasi Perangkat"
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -8, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 460, damping: 32 }}
                className="liquid-glass-bar pointer-events-auto mt-2.5 w-full rounded-[26px] px-4 py-3.5 backdrop-blur-2xl sm:ml-auto sm:w-80"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F4F9FC]">Notifikasi Perangkat</p>
                    <p className="mt-0.5 text-[11px] leading-snug text-[#A5BCC8]">
                      {pushState === 'subscribed'
                        ? 'Aktif — rapat & denda masuk ke perangkat ini'
                        : pushState === 'busy'
                          ? 'Memproses izin notifikasi...'
                          : pushState === 'denied'
                            ? 'Izin diblokir browser/HP. Aktifkan di pengaturan.'
                            : 'Nonaktif — geser untuk izinkan notifikasi'}
                    </p>
                  </div>

                  {/* iOS-Style Liquid Glass Toggle Slider */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={pushState === 'subscribed'}
                    aria-label="Aktifkan atau nonaktifkan notifikasi perangkat"
                    disabled={pushState === 'busy'}
                    onClick={handleTogglePush}
                    className={`relative inline-flex h-8 w-14 shrink-0 cursor-pointer items-center rounded-full border p-1 transition-colors duration-200 disabled:cursor-wait disabled:opacity-60 ${
                      pushState === 'subscribed'
                        ? 'border-[#34D399]/60 bg-[#10B981]/85 shadow-[inset_0_1px_2px_rgba(255,255,255,0.35)]'
                        : 'border-white/20 bg-white/15 shadow-[inset_0_1px_3px_rgba(0,0,0,0.35)]'
                    }`}
                  >
                    <motion.span
                      layout
                      transition={{ type: 'spring', stiffness: 520, damping: 30 }}
                      className={`block h-6 w-6 rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.35)] ${
                        pushState === 'subscribed' ? 'ml-auto' : 'mr-auto'
                      }`}
                    />
                  </button>
                </div>
                <p className="mt-2.5 border-t border-white/10 pt-2.5 text-[11px] leading-relaxed text-[#A5BCC8]">
                  Aktifkan floating notification pada pengaturan perangkat untuk mendapatkan informasi
                  langsung.
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Pop-up sederhana (non-interaktif, tanpa liquid glass) dengan tail mengarah ke tombol notifikasi */}
        <AnimatePresence>
          {showLoginNotifPrompt && !pushMenuOpen && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="pointer-events-none mx-auto mt-3 flex w-full max-w-6xl justify-end"
            >
              <div className="relative w-full max-w-sm rounded-2xl border border-[#3B6B82] bg-[#0F2430] px-5 py-4 text-[#F4F9FC] shadow-2xl sm:max-w-md">
                {/* Tail mengarah tepat ke tombol lonceng di header */}
                <span
                  aria-hidden="true"
                  className="absolute -top-2 right-[82px] h-3.5 w-3.5 rotate-45 border-l border-t border-[#3B6B82] bg-[#0F2430] sm:right-[100px]"
                />
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#163647] text-[#93C5FD]">
                    <Bell className="h-5 w-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#F4F9FC]">Aktifkan Notifikasi</p>
                    <p className="mt-1 text-xs leading-relaxed text-[#C6DCE6]">
                      Tekan ikon lonceng di atas untuk menerima notifikasi jadwal rapat &amp; status
                      denda.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {pushToast && (
          <div className="pointer-events-none mx-auto mt-2 flex max-w-md justify-center">
            <div
              role="status"
              className="liquid-glass-bar pointer-events-auto rounded-full px-3.5 py-1.5 text-[11px] font-semibold text-[#F4F9FC] shadow-lg backdrop-blur-2xl"
            >
              {pushToast}
            </div>
          </div>
        )}
      </div>

      {/* Locked Floating Mobile Bottom Dock (overlaid on top of scrolling content) */}
      <LayoutGroup id="mobile-glass-dock">
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-40 px-3 md:hidden">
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
                    onClick={() => {
                      setPendingHref(tab.href);
                      if (tab.href === '/dashboard/sessions') setHasSessionsDot(false);
                    }}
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
                    {tab.showDot && (
                      <span
                        aria-label={`Notifikasi baru pada ${tab.label}`}
                        className="pointer-events-none absolute right-2 top-0.5 z-20 h-2.5 w-2.5 rounded-full bg-[#FF2D20]"
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          </nav>
        </div>
      </LayoutGroup>
      {/* Modal Konfirmasi Keluar */}
      <AnimatePresence>
        {logoutModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => {
              if (!loggingOut) setLogoutModalOpen(false);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B10]/70 px-4 backdrop-blur-sm"
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="logout-dialog-title"
              initial={{ opacity: 0, scale: 0.94, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: 'spring', stiffness: 460, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="ocean-card-0 w-full max-w-sm rounded-3xl p-6 text-[#F4F9FC] shadow-2xl"
            >
              <h2 id="logout-dialog-title" className="text-lg font-extrabold tracking-[-0.02em]">
                Keluar dari Akun?
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#A5BCC8]">
                Anda perlu masuk kembali menggunakan kata sandi dan kode verifikasi email untuk
                mengakses Sewangi QR.
              </p>
              <div className="mt-5 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={() => setLogoutModalOpen(false)}
                  className="ocean-btn-secondary rounded-xl px-4 py-2.5 text-xs font-semibold transition disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={loggingOut}
                  onClick={handleLogout}
                  className="rounded-xl border border-[#A8384F] bg-[#7F1D32] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#991B36] disabled:opacity-50"
                >
                  {loggingOut ? 'Keluar...' : 'Ya, Keluar'}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
