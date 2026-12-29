'use client';

/**
 * @fileoverview Halaman Check-in & Scanner Kamera HP (`/checkin`).
 * Mendukung 2 jalur mulus:
 * 1. Scan via Kamera Bawaan HP (URL langsung membawa `?s=...&t=...&sig=...`)
 * 2. Scan langsung di dalam aplikasi via tombol "Scan QR Presensi" (membuka `QrCameraScanner`)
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

function CheckinFlowContent() {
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

  /**
   * Mengirim payload token QR ke POST `/api/attendance/checkin`.
   * @param payload - `{ sessionId, slot, signature }` dari QR proyektor.
   */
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

  // Jika pengguna masuk lewat kamera bawaan HP (?s=...&t=...&sig=...), langsung submit otomatis
  useEffect(() => {
    if (!hasDirectQrParams || autoTriggeredRef.current) return;
    const slotNum = Number.parseInt(paramSlot ?? '', 10);
    if (!paramSessionId || !paramSig || !Number.isFinite(slotNum)) return;
    autoTriggeredRef.current = true;
    void submitCheckin({ sessionId: paramSessionId, slot: slotNum, signature: paramSig });
  }, [hasDirectQrParams, paramSessionId, paramSig, paramSlot, submitCheckin]);

  return (
    <div className="mx-auto max-w-md px-4 py-6">
      <div className="mb-5 flex items-center justify-between">
        <Link
          href="/dashboard"
          className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          ← Beranda
        </Link>
        <span className="text-xs font-bold uppercase tracking-wider text-teal-700">
          Scan QR Presensi
        </span>
      </div>

      {/* Receipt View */}
      {receipt ? (
        <section className="rounded-3xl border border-emerald-200 bg-white p-6 shadow-xl">
          <div className="text-center">
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-2xl">
              ✅
            </div>
            <h1 className="text-xl font-extrabold text-slate-900">Presensi Berhasil!</h1>
            <p className="mt-1 text-sm font-medium text-slate-600">{receipt.sessionTitle}</p>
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

          <dl className="mt-6 space-y-2.5 rounded-2xl bg-slate-50 p-4 text-xs">
            <div className="flex justify-between">
              <dt className="text-slate-500">Jam Rapat Dimulai</dt>
              <dd className="font-semibold text-slate-900">
                {receipt.actualStartAt ? formatJakartaTimeOnly(receipt.actualStartAt) : 'Early Check-in'}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Waktu Scan Anda</dt>
              <dd className="font-semibold text-slate-900">{formatJakartaTimeOnly(receipt.checkedInAt)}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-slate-500">Keterlambatan</dt>
              <dd className="font-semibold text-slate-900">
                {receipt.lateMinutes > 0 ? `${receipt.lateMinutes} menit` : '0 menit (Aman)'}
              </dd>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2.5">
              <dt className="font-bold text-slate-700">Denda ROTG Sesi Ini</dt>
              <dd
                className={`text-sm font-extrabold ${
                  receipt.rotgAmount > 0 ? 'text-rose-600' : 'text-emerald-600'
                }`}
              >
                {formatRupiah(receipt.rotgAmount)}
              </dd>
            </div>
            {receipt.rotgAmount > 0 && (
              <div className="flex justify-between text-[11px] text-slate-500">
                <dt>Tagihan Iuran</dt>
                <dd className="font-semibold text-slate-700">
                  {formatMonthLabelId(receipt.duesBillingMonth)}
                </dd>
              </div>
            )}
            <div className="flex justify-between text-[11px] text-slate-500">
              <dt>Google Sheets</dt>
              <dd className={receipt.sheetsSynced ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                {receipt.sheetsSynced ? 'Tersinkron Otomatis' : 'Masuk Antrean Outbox'}
              </dd>
            </div>
          </dl>

          <div className="mt-6 grid grid-cols-2 gap-3">
            <Link
              href="/dashboard/dues"
              className="rounded-xl border border-slate-200 py-3 text-center text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              Cek Denda Bulan Ini
            </Link>
            <Link
              href="/dashboard"
              className="rounded-xl bg-slate-900 py-3 text-center text-xs font-bold text-white hover:bg-slate-800"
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
              className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-medium text-rose-800"
            >
              <p className="font-bold">Presensi Belum Tercatat</p>
              <p className="mt-1">{errorMsg}</p>
              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null);
                  router.replace('/checkin');
                }}
                className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white"
              >
                Scan Ulang QR Terbaru
              </button>
            </div>
          )}

          {submitting ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-10 text-center shadow-sm">
              <div className="mx-auto mb-3 h-10 w-10 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
              <p className="text-sm font-bold text-slate-900">Memverifikasi Token QR...</p>
              <p className="mt-1 text-xs text-slate-500">
                Menghitung ROTG &amp; mencatat kehadiran Anda ke database.
              </p>
            </div>
          ) : (
            <>
              <QrCameraScanner onScanSuccess={submitCheckin} paused={submitting} />
              <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600">
                <p className="font-bold text-slate-900">Tips Scan Cepat</p>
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
 * Halaman Check-in Mobile dengan Suspense boundary.
 * @returns Wrapper halaman `/checkin`.
 */
export default function CheckinPage() {
  return (
    <main className="min-h-screen bg-slate-100">
      <Suspense
        fallback={
          <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
            Menyiapkan pemindai QR...
          </div>
        }
      >
        <CheckinFlowContent />
      </Suspense>
    </main>
  );
}
