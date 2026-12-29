'use client';

/**
 * @fileoverview Halaman Layar Room QR Publik (`/room/[codeOrSlug]`) — Tanpa Login.
 * Dapat diakses lewat input Kode 4–6 digit dari `/` maupun klik langsung Generated Link.
 * Menampilkan QR Dinamis (~20 detik), Live ROTG Status Ticker, dan counter kehadiran real-time.
 */

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import type { PublicQrTokenResponse } from '@/app/api/rooms/[code]/qr-token/route';
import type { PublicRoomMetadata } from '@/app/api/rooms/[code]/route';
import {
  formatJakartaDateTime,
  formatJakartaTimeOnly,
  formatRupiah,
  getAttendanceStatusBadge,
  getSessionStatusBadge,
} from '@/lib/ui/formatters';

/**
 * Mengembalikan kelas warna Tailwind untuk Live ROTG Ticker di layar proyektor.
 * @param tone - Warna nada ticker dari server.
 * @returns Kelas CSS Tailwind.
 */
function getTickerToneClass(tone: 'teal' | 'green' | 'amber' | 'rose' | 'slate'): string {
  switch (tone) {
    case 'teal':
      return 'border-teal-400/40 bg-teal-500/15 text-teal-200';
    case 'green':
      return 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200';
    case 'amber':
      return 'border-amber-400/40 bg-amber-500/20 text-amber-200';
    case 'rose':
      return 'border-rose-400/50 bg-rose-500/20 text-rose-200';
    case 'slate':
    default:
      return 'border-slate-600 bg-slate-800/80 text-slate-300';
  }
}

/**
 * Halaman Proyektor / Room QR Publik.
 * @returns Tampilan layar penuh kontras tinggi untuk proyektor dan mobile preview.
 */
export default function PublicRoomDisplayPage() {
  const params = useParams<{ codeOrSlug: string }>();
  const codeOrSlug = params?.codeOrSlug ?? '';

  const [room, setRoom] = useState<PublicRoomMetadata | null>(null);
  const [qrData, setQrData] = useState<PublicQrTokenResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number>(20);
  const [copiedLink, setCopiedLink] = useState(false);

  /**
   * Memuat metadata publik room berdasarkan kode atau slug.
   */
  const fetchRoomMeta = useCallback(async () => {
    if (!codeOrSlug) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(codeOrSlug)}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: PublicRoomMetadata;
        error?: { message: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setErrorMsg(json.error?.message ?? 'Room presensi tidak ditemukan.');
        setRoom(null);
        return;
      }
      setRoom(json.data);
      setErrorMsg(null);
    } catch {
      setErrorMsg('Gagal menghubungi server. Memeriksa koneksi...');
    } finally {
      setLoading(false);
    }
  }, [codeOrSlug]);

  /**
   * Meminta gambar QR Dinamis terbaru + Live ROTG Ticker + counter kehadiran.
   */
  const fetchQrToken = useCallback(async () => {
    if (!codeOrSlug) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(codeOrSlug)}/qr-token`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: PublicQrTokenResponse;
      };
      if (res.ok && json.success && json.data) {
        setQrData(json.data);
        if (json.data.remainingSeconds !== null) {
          setCountdown(json.data.remainingSeconds);
        }
      }
    } catch {
      // Tetap pertahankan state terakhir saat gangguan jaringan sementara
    }
  }, [codeOrSlug]);

  useEffect(() => {
    void fetchRoomMeta();
    void fetchQrToken();

    // Poll QR & status setiap 5 detik untuk menjaga transisi Early -> Active -> Closed selalu responsif
    const pollInterval = window.setInterval(() => {
      void fetchQrToken();
    }, 5000);

    // Hitung mundur 1 detik untuk progress bar rotasi QR 20 detik
    const tickInterval = window.setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    return () => {
      window.clearInterval(pollInterval);
      window.clearInterval(tickInterval);
    };
  }, [fetchRoomMeta, fetchQrToken]);

  /**
   * Menyalin URL Generated Link halaman ini ke clipboard.
   */
  async function handleCopyRoomLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Abaikan jika browser memblokir clipboard
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-300">
        <div className="text-center">
          <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-teal-400 border-t-transparent" />
          <p className="text-sm font-medium">Memuat Layar Room Presensi...</p>
        </div>
      </main>
    );
  }

  if (errorMsg || !room) {
    return (
      <main className="flex min-h-screen flex-col items-center justify-center bg-slate-950 px-4 text-center text-white">
        <div className="max-w-md rounded-2xl border border-slate-800 bg-slate-900 p-8">
          <p className="font-mono text-xs uppercase tracking-widest text-rose-400">Room Tidak Ditemukan</p>
          <h1 className="mt-2 text-2xl font-bold">{errorMsg ?? 'Kode Room tidak valid.'}</h1>
          <p className="mt-2 text-sm text-slate-400">
            Pastikan Kode Presensi 4–6 digit atau link undangan dari Host/PSDM sudah benar.
          </p>
          <Link
            href="/"
            className="mt-6 inline-block rounded-xl bg-teal-500 px-5 py-3 text-sm font-bold text-slate-950 hover:bg-teal-400"
          >
            ← Kembali Masukkan Kode
          </Link>
        </div>
      </main>
    );
  }

  const activeStatus = qrData?.status ?? room.status;
  const activeStartAt = qrData?.actualStartAt ?? room.actualStartAt;
  const attendeeCount = qrData?.attendeeCount ?? room.attendeeCount;
  const izinCount = qrData?.izinCount ?? room.izinCount;
  const attendees = qrData?.attendees ?? [];
  const ticker = qrData?.liveRotgTicker ?? room.liveRotgTicker;
  const statusBadge = getSessionStatusBadge(activeStatus);
  const rotationTotal = qrData?.rotationSeconds ?? 20;
  const progressPct = Math.min(100, Math.max(0, (countdown / rotationTotal) * 100));

  return (
    <main className="min-h-screen bg-slate-950 text-white">
      <div className="mx-auto flex min-h-screen max-w-6xl flex-col justify-between px-4 py-5 sm:px-6 lg:px-8">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 pb-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-500/20 font-bold text-teal-300 ring-1 ring-teal-400/30"
            >
              QR
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight sm:text-xl">{room.title}</h1>
                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold ${statusBadge.className}`}>
                  {statusBadge.label}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Divisi {room.divisionScope} • Host: {room.creatorName} • Jadwal:{' '}
                {formatJakartaDateTime(room.scheduledStartAt)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyRoomLink}
              className="rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 transition hover:border-teal-400/50"
            >
              {copiedLink ? '✓ Link Disalin' : 'Salin Link Room'}
            </button>
            <Link
              href="/checkin"
              className="rounded-xl bg-indigo-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-indigo-400"
            >
              Buka Scanner HP
            </Link>
          </div>
        </header>

        {/* Main 16:9 Stage */}
        <section className="my-6 grid gap-6 lg:grid-cols-12 lg:items-center">
          {/* Left: Dynamic QR Frame */}
          <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl lg:col-span-7">
            {/* Live ROTG Ticker Pill */}
            <div
              className={`mb-5 inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-bold sm:text-sm ${getTickerToneClass(
                ticker.tone
              )}`}
            >
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-current" />
              {ticker.label}
            </div>

            {qrData?.qrActive && qrData.qrDataUrl ? (
              <>
                <div className="rounded-3xl bg-white p-4 shadow-xl ring-4 ring-teal-400/20">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrData.qrDataUrl}
                    alt={`QR Dinamis Presensi ${room.title}`}
                    className="h-64 w-64 sm:h-80 sm:w-80"
                  />
                </div>
                <div className="mt-5 w-full max-w-xs space-y-2">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span>QR berganti otomatis tiap {rotationTotal} dtk</span>
                    <span className="font-mono font-bold text-teal-300">{countdown}s</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className="h-full rounded-full bg-teal-400 transition-all duration-1000"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              </>
            ) : activeStatus === 'SCHEDULED' ? (
              <div className="my-10 max-w-sm text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-3xl">
                  ⏳
                </div>
                <h2 className="text-xl font-bold text-white">Menunggu Presensi Dibuka</h2>
                <p className="mt-2 text-sm text-slate-400">
                  QR akan aktif otomatis pada <strong className="text-slate-200">{formatJakartaDateTime(room.scheduledStartAt)}</strong>,
                  atau lebih awal jika Host menekan tombol <strong className="text-teal-300">Early Check-in</strong>.
                </p>
              </div>
            ) : (
              <div className="my-10 max-w-sm text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-800 text-3xl">
                  🔒
                </div>
                <h2 className="text-xl font-bold text-white">Presensi Telah Ditutup</h2>
                <p className="mt-2 text-sm text-slate-400">
                  Sesi ditutup manual oleh Host/PSDM. Rekap kehadiran dan denda ROTG sudah tersimpan
                  di sistem dan Google Sheets.
                </p>
              </div>
            )}
          </div>

          {/* Right: Info & Live Stats */}
          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Kode Akses Room
              </p>
              <p className="mt-1 font-mono text-4xl font-extrabold tracking-[0.2em] text-teal-300">
                {room.roomCode}
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Arahkan kamera HP Anda ke QR di sebelah kiri. Wajib menggunakan akun QR-Wanci masing-masing.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <p className="text-xs text-slate-400">Sudah Hadir</p>
                <p className="mt-1 text-3xl font-extrabold text-emerald-300">{attendeeCount}</p>
                <p className="text-[11px] text-slate-500">anggota tercatat</p>
              </div>
              <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
                <p className="text-xs text-slate-400">Tercatat Izin</p>
                <p className="mt-1 text-3xl font-extrabold text-sky-300">{izinCount}</p>
                <p className="text-[11px] text-slate-500">ROTG Rp 0</p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 text-xs text-slate-300">
              <p className="font-bold text-white">Ketentuan ROTG Rapat Ini</p>
              <ul className="mt-2.5 space-y-1.5 text-slate-300">
                <li>
                  • <strong>Jam Mulai Aktual:</strong>{' '}
                  {activeStartAt ? formatJakartaTimeOnly(activeStartAt) : 'Belum dimulai (Timer belum jalan)'}
                </li>
                {room.rotgEnabled ? (
                  <>
                    <li>• <strong>Toleransi:</strong> {room.graceMinutes} menit pertama gratis (Rp 0)</li>
                    <li>
                      • <strong>Tarif ROTG:</strong> +{formatRupiah(room.penaltyPerInterval)} per{' '}
                      {room.intervalMinutes} menit
                    </li>
                    <li>• <strong>Batas Maksimal:</strong> {formatRupiah(room.maxPenalty)}</li>
                  </>
                ) : (
                  <li>• <strong>Status ROTG:</strong> Nonaktif (Bebas Denda)</li>
                )}
              </ul>
            </div>
          </div>
        </section>

        {/* Live Attendee Table */}
        <section className="mb-6 overflow-hidden rounded-3xl border border-slate-800 bg-slate-900/75 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4">
            <div>
              <h2 className="text-sm font-extrabold text-white sm:text-base">
                Daftar Anggota yang Sudah Presensi ({attendees.length})
              </h2>
              <p className="text-xs text-slate-400">
                Diperbarui otomatis setiap 5 detik saat anggota selesai scan QR atau dicatat izin.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              Live Auto-Update
            </span>
          </div>

          {attendees.length === 0 ? (
            <p className="px-5 py-8 text-center text-xs text-slate-400">
              Belum ada anggota yang tercatat presensi pada sesi ini.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-950/60 text-[11px] uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="px-4 py-3 w-12 text-center">#</th>
                    <th className="px-4 py-3">Nama Anggota</th>
                    <th className="px-4 py-3">Divisi</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Waktu Presensi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {attendees.map((item, idx) => {
                    const attBadge = getAttendanceStatusBadge(item.attendanceStatus);
                    return (
                      <tr key={item.id} className="hover:bg-slate-800/40">
                        <td className="px-4 py-3 text-center font-mono text-slate-500">
                          {attendees.length - idx}
                        </td>
                        <td className="px-4 py-3 font-bold text-white">{item.fullName}</td>
                        <td className="px-4 py-3 text-slate-300">{item.division}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${attBadge.className}`}
                          >
                            {attBadge.label}
                          </span>
                          {item.lateMinutes > 0 && item.attendanceStatus === 'TERLAMBAT' && (
                            <span className="ml-2 text-[11px] text-rose-300">
                              +{item.lateMinutes} mnt
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-slate-300">
                          {item.checkedInAt ? formatJakartaTimeOnly(item.checkedInAt) : 'Izin (Manual)'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-3 text-xs text-slate-500">
          <span>Sewangi QR • Presensi Dinamis Anti-Titip Absen</span>
          <span>Layar Proyektor Publik (Auto-Refresh Aktif)</span>
        </footer>
      </div>
    </main>
  );
}
