'use client';

/**
 * @fileoverview Halaman Landing Publik (`/`) — Mobile-First tanpa login.
 * Menyediakan 2 jalur utama:
 * 1. Buka Layar Room QR (input Kode 4-6 digit)
 * 2. Masuk / Daftar Akun Anggota untuk scan kamera HP & pantau Denda Bulan Ini
 */

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';

/**
 * Halaman utama publik QR-Wanci.
 * @returns Komponen Landing Page.
 */
export default function PublicLandingPage() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Jika dibuka dari aplikasi PWA ter-install (standalone), langsung arahkan ke /dashboard
  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (isStandalone) {
      router.replace('/dashboard');
    }
  }, [router]);

  /**
   * Memvalidasi kode 4-6 digit dan mengarahkan langsung ke layar Room QR publik.
   * @param e - FormEvent submit.
   */
  function handleOpenRoom(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const cleaned = roomCode.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(cleaned)) {
      setErrorMsg('Masukkan kode presensi 4 digit.');
      return;
    }
    setErrorMsg(null);
    router.push(`/room/${encodeURIComponent(cleaned)}`);
  }

  return (
    <main className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 text-white">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-4 py-6 sm:px-6 lg:px-8">
        {/* Top Header */}
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 text-lg font-bold text-teal-300 ring-1 ring-teal-400/30">
              SQ
            </div>
            <div>
              <p className="text-base font-bold tracking-tight text-white">Sewangi QR</p>
              <p className="text-xs text-slate-400">Presensi &amp; ROTG Tim KKN</p>
            </div>
          </div>
          <Link
            href="/login"
            className="rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2 text-sm font-medium text-slate-100 transition hover:border-teal-400/50 hover:bg-slate-800"
          >
            Masuk Akun
          </Link>
        </header>

        {/* Hero + 2 Primary Actions */}
        <section className="my-10 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-teal-500/30 bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-300">
              <span className="h-2 w-2 rounded-full bg-teal-400" />
              QR Dinamis 20 Detik • Anti-Titip Absen
            </span>
            <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Presensi Rapat KKN Cepat, Transparan, &amp; Ter-rekap Otomatis.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              Buka layar Room QR di proyektor atau klik link undangan WhatsApp tanpa perlu login,
              lalu anggota scan langsung pakai kamera HP. Keterlambatan (ROTG) dihitung otomatis
              dari jam rapat dimulai dan tersinkron ke Google Sheets.
            </p>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {/* Action 1: Open Public Room Display */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/90 p-5 shadow-2xl sm:p-6">
              <div className="mb-4 flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">1. Buka Layar Room QR</h2>
                  <p className="text-xs text-slate-400">
                    Tanpa login • Masukkan kode 4 digit dari Host / PSDM
                  </p>
                </div>
                <span className="rounded-lg bg-slate-800 px-2.5 py-1 font-mono text-xs text-teal-300">
                  PROYEKTOR
                </span>
              </div>

              <form onSubmit={handleOpenRoom} className="space-y-3">
                <label htmlFor="room-code-input" className="sr-only">
                  Kode Presensi 4 Digit
                </label>
                <div className="flex flex-col gap-2.5 sm:flex-row">
                  <input
                    id="room-code-input"
                    type="text"
                    inputMode="numeric"
                    maxLength={4}
                    autoComplete="off"
                    value={roomCode}
                    onChange={(e) => {
                      setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="Contoh: 4829"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-4 py-3.5 text-center font-mono text-xl font-bold tracking-[0.25em] text-white placeholder:tracking-normal placeholder:text-slate-600 focus:border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-xl bg-teal-500 px-6 py-3.5 text-sm font-bold text-slate-950 transition hover:bg-teal-400 active:scale-[0.99]"
                  >
                    Tampilkan QR →
                  </button>
                </div>
                {errorMsg && (
                  <p role="alert" className="text-xs font-medium text-rose-400">
                    {errorMsg}
                  </p>
                )}
              </form>
            </div>

            {/* Action 2: Member Mobile Login */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">2. Masuk Akun Anggota</h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Scan QR kamera HP, cek Denda Bulan Ini, kelola rapat, atau toggle Lunas (Bendahara).
                  </p>
                </div>
                <Link
                  href="/login"
                  className="inline-flex shrink-0 items-center justify-center rounded-xl bg-indigo-500 px-5 py-3 text-sm font-bold text-white transition hover:bg-indigo-400"
                >
                  Masuk / Daftar
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Summary Strip */}
        <footer className="grid gap-3 border-t border-slate-800/80 pt-6 text-xs text-slate-400 sm:grid-cols-3">
          <div className="rounded-xl bg-slate-900/50 p-3.5">
            <p className="font-semibold text-slate-200">Aturan ROTG Otomatis</p>
            <p className="mt-1">
              Toleransi 15 mnt pertama Rp 0, lalu +Rp 5.000/5 mnt (maks Rp 20.000 &gt;35 mnt) dari jam
              rapat dimulai.
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/50 p-3.5">
            <p className="font-semibold text-slate-200">Wajib Scan Kamera HP</p>
            <p className="mt-1">
              QR berganti tiap ~20 detik (HMAC-SHA256). Anggota wajib login di HP sendiri untuk check-in.
            </p>
          </div>
          <div className="rounded-xl bg-slate-900/50 p-3.5">
            <p className="font-semibold text-slate-200">Rekap Sheets &amp; Iuran M+1</p>
            <p className="mt-1">
              Rekap per sesi langsung masuk Google Sheets; status Lunas denda dikelola Bendahara di web.
            </p>
          </div>
        </footer>
      </div>
    </main>
  );
}
