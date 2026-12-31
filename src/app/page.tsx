'use client';

/**
 * @fileoverview Halaman Landing Publik (`/`) — Mobile-First tanpa login.
 * Menyediakan 2 jalur utama:
 * 1. Buka Layar Room QR (input Kode 4-6 digit)
 * 2. Masuk / Daftar Akun Anggota untuk scan kamera HP & pantau Denda Bulan Ini
 */

import Image from 'next/image';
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
    <main className="min-h-screen text-[#F4F9FC]">
      <div className="mx-auto flex min-h-screen max-w-5xl flex-col justify-between px-4 py-5 sm:px-6 lg:px-8">
        {/* Floating Liquid Glass Top Header */}
        <header className="liquid-glass-bar flex items-center justify-between rounded-full px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[#4D768A] bg-[#091720] p-0.5">
              <Image
                src="/sewangi-logo.png"
                alt="Logo Sewangi Wanci"
                width={36}
                height={36}
                priority
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <p className="text-sm font-extrabold tracking-tight text-[#F4F9FC]">Sewangi QR</p>
              <p className="text-[11px] font-medium text-[#A5BCC8]">Presensi &amp; ROTG Tim KKN</p>
            </div>
          </div>
          <Link
            href="/login"
            className="ocean-btn-primary rounded-full px-4 py-2 text-xs font-bold transition"
          >
            Masuk Akun
          </Link>
        </header>

        {/* Hero + 2 Primary Actions */}
        <section className="my-10 grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-6">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#226650] bg-[#133A2E] px-3 py-1 text-xs font-semibold text-[#6EE7B7]">
              <span className="h-2 w-2 rounded-full bg-[#6EE7B7]" />
              QR Dinamis 20 Detik • Anti-Titip Absen
            </span>
            <h1 className="text-3xl font-extrabold tracking-[-0.02em] text-[#F4F9FC] sm:text-4xl lg:text-5xl">
              Presensi Rapat KKN Cepat, Transparan, &amp; Ter-rekap Otomatis.
            </h1>
            <p className="text-sm leading-relaxed text-[#A5BCC8] sm:text-base">
              Buka layar Room QR di proyektor atau klik link undangan WhatsApp tanpa perlu login,
              lalu anggota scan langsung pakai kamera HP. Keterlambatan (ROTG) dihitung otomatis
              dari jam rapat dimulai dan tersinkron ke Google Sheets.
            </p>
          </div>

          <div className="space-y-4 lg:col-span-6">
            {/* Action 1: Open Public Room Display */}
            <div className="ocean-card-0 rounded-3xl p-5 sm:p-6">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-[#F4F9FC]">1. Buka Layar Room QR</h2>
                  <p className="text-xs text-[#A5BCC8]">
                    Tanpa login • Masukkan kode 4 digit dari Host / PSDM
                  </p>
                </div>
                <span className="rounded-full border border-[#2E5263] bg-[#152E3B] px-2.5 py-1 font-mono text-[11px] font-bold text-[#93C5FD]">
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
                    className="ocean-input w-full rounded-2xl px-4 py-3.5 text-center font-mono text-xl font-extrabold tracking-[0.25em] placeholder:tracking-normal"
                  />
                  <button
                    type="submit"
                    className="ocean-btn-primary shrink-0 rounded-2xl px-6 py-3.5 text-sm font-bold transition active:scale-[0.99]"
                  >
                    Tampilkan QR →
                  </button>
                </div>
                {errorMsg && (
                  <p role="alert" className="text-xs font-medium text-[#FDA4AF]">
                    {errorMsg}
                  </p>
                )}
              </form>
            </div>

            {/* Action 2: Member Mobile Login */}
            <div className="ocean-card-1 rounded-3xl p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-bold tracking-tight text-[#F4F9FC]">2. Masuk Akun Anggota</h2>
                  <p className="mt-0.5 text-xs text-[#A5BCC8]">
                    Scan QR kamera HP, cek Denda Bulan Ini, kelola rapat, atau toggle Lunas (Bendahara).
                  </p>
                </div>
                <Link
                  href="/login"
                  className="ocean-btn-secondary inline-flex shrink-0 items-center justify-center rounded-2xl px-5 py-3 text-sm font-bold transition"
                >
                  Masuk / Daftar
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Summary Strip */}
        <footer className="grid gap-3 pt-4 text-xs text-[#A5BCC8] sm:grid-cols-3">
          <div className="ocean-card-2 rounded-2xl p-4">
            <p className="font-bold text-[#F4F9FC]">Aturan ROTG Otomatis</p>
            <p className="mt-1">
              Toleransi 15 mnt pertama Rp 0, lalu +Rp 5.000/5 mnt (maks Rp 20.000 &gt;35 mnt) dari jam
              rapat dimulai.
            </p>
          </div>
          <div className="ocean-card-2 rounded-2xl p-4">
            <p className="font-bold text-[#F4F9FC]">Wajib Scan Kamera HP</p>
            <p className="mt-1">
              QR berganti tiap ~20 detik (HMAC-SHA256). Anggota wajib login di HP sendiri untuk check-in.
            </p>
          </div>
          <div className="ocean-card-2 rounded-2xl p-4">
            <p className="font-bold text-[#F4F9FC]">Rekap Sheets &amp; Iuran M+1</p>
            <p className="mt-1">
              Rekap per sesi langsung masuk Google Sheets; status Lunas denda dikelola Bendahara di web.
            </p>
          </div>
        </footer>
      </div>
    </main>
  );
}
