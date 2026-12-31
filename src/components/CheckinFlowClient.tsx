'use client';

/**
 * @fileoverview Komponen Check-in & Scanner Kamera HP (`CheckinFlowClient`).
 * Digunakan baik di `/dashboard/checkin` (di dalam `AppShellNav` tanpa delay transisi)
 * maupun di `/checkin` (jalur scan kamera bawaan HP `?s=...&t=...&sig=...`).
 */

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { CheckinReceiptData } from '@/app/api/attendance/checkin/route';
import { QrCameraScanner, type ScannedQrPayload } from '@/components/QrCameraScanner';
import {
  formatJakartaTimeOnly,
  formatMonthLabelId,
  formatRupiah,
  getAttendanceStatusBadge,
} from '@/lib/ui/formatters';

interface CheckinFlowClientProps {
  /** True bila sudah dibungkus oleh `AppShellNav` (header & bottom dock tampil otomatis). */
  embeddedInShell?: boolean;
}

function CheckinFlowInner({ embeddedInShell = false }: CheckinFlowClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const paramSessionId = searchParams.get('s');
  const paramSlot = searchParams.get('t');
  const paramSig = searchParams.get('sig');
  const hasDirectQrParams = Boolean(paramSessionId && paramSlot && paramSig);

  const [submitting, setSubmitting] = useState(false);
  const [receipt, setReceipt] = useState<CheckinReceiptData | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoTriggeredRef = useRef(false);

  const submitCheckin = useCallback(
    async (payload: ScannedQrPayload) => {
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/attendance/checkin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        if (res.status === 401) {
          const returnUrl = `/checkin?s=${encodeURIComponent(payload.sessionId)}&t=${encodeURIComponent(
            String(payload.slot)
          )}&sig=${encodeURIComponent(payload.signature)}`;
          router.replace(`/login?redirect=${encodeURIComponent(returnUrl)}`);
          return;
        }

        const json = (await res.json()) as {
          success: boolean;
          data?: CheckinReceiptData;
          error?: { code: string; message: string };
        };

        if (!res.ok || !json.success || !json.data) {
          setErrorMsg(json.error?.message ?? 'Gagal memverifikasi presensi.');
          return;
        }

        setReceipt(json.data);
      } catch {
        setErrorMsg('Koneksi terputus saat mengirim presensi. Silakan scan ulang QR terbaru.');
      } finally {
        setSubmitting(false);
      }
    },
    [router]
  );

  useEffect(() => {
    if (!hasDirectQrParams || autoTriggeredRef.current) return;
    const slotNum = Number.parseInt(paramSlot ?? '', 10);
    if (!paramSessionId || !paramSig || !Number.isFinite(slotNum)) return;
    autoTriggeredRef.current = true;
    void submitCheckin({ sessionId: paramSessionId, slot: slotNum, signature: paramSig });
  }, [hasDirectQrParams, paramSessionId, paramSig, paramSlot, submitCheckin]);

  return (
    <div className={embeddedInShell ? 'mx-auto max-w-md space-y-4' : 'mx-auto max-w-md px-4 py-5'}>
      {!embeddedInShell ? (
        <div className="liquid-glass-bar mb-5 flex items-center justify-between rounded-full px-4 py-2.5 backdrop-blur-2xl">
          <Link
            href="/dashboard"
            prefetch={true}
            className="rounded-full border border-[#294959] bg-[#091720]/85 px-3.5 py-1.5 text-xs font-semibold text-[#F4F9FC] transition hover:bg-[#091720]"
          >
            ← Beranda
          </Link>
          <span className="text-xs font-bold uppercase tracking-wider text-[#ECF2F5]">
            Scan QR Presensi
          </span>
        </div>
      ) : (
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#F4F9FC]">
              Scan QR Presensi
            </h1>
            <p className="text-xs text-[#A5BCC8]">
              Arahkan kamera HP ke QR dinamis di layar proyektor rapat.
            </p>
          </div>
          <Link
            href="/dashboard"
            prefetch={true}
            className="ocean-btn-secondary shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
          >
            ← Beranda
          </Link>
        </div>
      )}

      {/* Receipt View */}
      {receipt ? (
        <section className="ocean-card-1 rounded-3xl border-[#226650] p-6">
          <div className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-[#226650] bg-[#133A2E] text-2xl">
              ✅
            </div>
            <h2 className="text-xl font-extrabold tracking-[-0.02em] text-[#F4F9FC]">
              Presensi Berhasil!
            </h2>
            <p className="mt-1 text-sm font-medium text-[#A5BCC8]">{receipt.sessionTitle}</p>
            <div className="mt-3">
              <span
                className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${
                  getAttendanceStatusBadge(receipt.attendanceStatus).className
                }`}
              >
                {getAttendanceStatusBadge(receipt.attendanceStatus).label}
              </span>
            </div>
          </div>

          <dl className="mt-6 space-y-2.5 rounded-2xl border border-[#234150] bg-[#08151D] p-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-[#A5BCC8]">Jam Rapat Dimulai</dt>
              <dd className="font-semibold text-[#F4F9FC]">
                {receipt.actualStartAt ? formatJakartaTimeOnly(receipt.actualStartAt) : 'Early Check-in'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#A5BCC8]">Waktu Scan Anda</dt>
              <dd className="font-semibold text-[#F4F9FC]">{formatJakartaTimeOnly(receipt.checkedInAt)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-[#A5BCC8]">Keterlambatan</dt>
              <dd className="font-semibold text-[#F4F9FC]">
                {receipt.lateMinutes > 0 ? `${receipt.lateMinutes} menit` : '0 menit (Aman)'}
              </dd>
            </div>
            <div className="flex justify-between border-t border-[#234150] pt-2.5">
              <dt className="font-bold text-[#A5BCC8]">Denda ROTG Sesi Ini</dt>
              <dd
                className={`text-sm font-extrabold ${
                  receipt.rotgAmount > 0 ? 'text-[#FDA4AF]' : 'text-[#6EE7B7]'
                }`}
              >
                {formatRupiah(receipt.rotgAmount)}
              </dd>
            </div>
            {receipt.rotgAmount > 0 && (
              <div className="flex justify-between text-[11px] text-[#7C97A6]">
                <dt>Tagihan Iuran</dt>
                <dd className="font-semibold text-[#F4F9FC]">
                  {formatMonthLabelId(receipt.duesBillingMonth)}
                </dd>
              </div>
            )}
            <div className="flex justify-between text-[11px] text-[#7C97A6]">
              <dt>Google Sheets</dt>
              <dd className={receipt.sheetsSynced ? 'font-semibold text-[#6EE7B7]' : 'font-semibold text-[#FCD34D]'}>
                {receipt.sheetsSynced ? 'Tersinkron Otomatis' : 'Masuk Antrean Outbox'}
              </dd>
            </div>
          </dl>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Link
              href="/dashboard/dues"
              prefetch={true}
              className="ocean-btn-secondary rounded-2xl py-3 text-center text-xs font-bold transition"
            >
              Cek Denda Bulan Ini
            </Link>
            <Link
              href="/dashboard"
              prefetch={true}
              className="ocean-btn-primary rounded-2xl py-3 text-center text-xs font-bold transition"
            >
              Kembali ke Beranda
            </Link>
          </div>
        </section>
      ) : (
        <section className="space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-2xl border border-[#7A2E3F] bg-[#3D1822] p-4 text-xs font-medium text-[#FDA4AF]"
            >
              <p className="font-bold">Presensi Belum Tercatat</p>
              <p className="mt-1">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  router.replace(embeddedInShell ? '/dashboard/checkin' : '/checkin');
                }}
                className="ocean-btn-primary mt-3 rounded-xl px-3 py-1.5 text-xs font-bold"
              >
                Scan Ulang QR Terbaru
              </button>
            </div>
          )}

          {submitting ? (
            <div className="ocean-card-0 rounded-3xl p-10 text-center">
              <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-[#ECF2F5] border-t-transparent" />
              <p className="text-sm font-bold text-[#F4F9FC]">Memverifikasi Token QR...</p>
              <p className="mt-1 text-xs text-[#A5BCC8]">
                Menghitung ROTG &amp; mencatat kehadiran Anda ke database.
              </p>
            </div>
          ) : (
            <>
              <QrCameraScanner onScanSuccess={submitCheckin} paused={submitting} />
              <div className="ocean-card-2 rounded-2xl p-4 text-xs text-[#A5BCC8]">
                <p className="font-bold text-[#F4F9FC]">Tips Scan Cepat</p>
                <p className="mt-1 leading-relaxed">
                  Pastikan QR di layar Room Proyektor terlihat jelas. Karena QR berganti otomatis
                  setiap ~20 detik, arahkan kamera HP langsung tanpa menggunakan screenshot.
                </p>
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
}

/**
 * Wrapper Suspense untuk `CheckinFlowClient`.
 * @param props - Flag `embeddedInShell`.
 * @returns Komponen pemindai QR siap pakai.
 */
export function CheckinFlowClient({ embeddedInShell = false }: CheckinFlowClientProps) {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-md space-y-4">
          <div className="ocean-skeleton h-80 w-full rounded-3xl" />
          <div className="ocean-skeleton h-20 w-full rounded-2xl" />
        </div>
      }
    >
      <CheckinFlowInner embeddedInShell={embeddedInShell} />
    </Suspense>
  );
}
