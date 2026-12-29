'use client';

/**
 * @fileoverview Halaman Denda Pribadi (`/dashboard/dues`).
 * Menampilkan rekap denda ROTG khusus akun yang sedang login (Anggota, Bendahara, dan Admin PSDM).
 * Terpisah dari halaman Kelola Denda (`/dashboard/dues/manage`) milik Bendahara & Admin PSDM.
 */

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { MonthlyRotgReportPayload } from '@/app/api/reports/monthly-rotg/route';
import {
  formatJakartaDateTime,
  formatMonthLabelId,
  formatRupiah,
  getAttendanceStatusBadge,
} from '@/lib/ui/formatters';

/**
 * Halaman Rekap Denda Pribadi masing-masing akun.
 * @returns Tampilan ringkasan denda pribadi, status pelunasan, dan riwayat rapat pribadi.
 */
export default function PersonalDuesPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [report, setReport] = useState<MonthlyRotgReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadReport = useCallback(async (monthParam?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const qs = monthParam ? `?month=${encodeURIComponent(monthParam)}` : '';
      const res = await fetch(`/api/reports/monthly-rotg${qs}`, { cache: 'no-store' });
      const json = (await res.json()) as {
        success: boolean;
        data?: MonthlyRotgReportPayload;
        error?: { message: string };
      };
      if (res.ok && json.success && json.data) {
        setReport(json.data);
        if (!monthParam) setSelectedMonth(json.data.selectedPeriodMonth);
      } else {
        setErrorMsg(json.error?.message ?? 'Gagal memuat rekap denda pribadi.');
      }
    } catch {
      setErrorMsg('Gagal terhubung ke server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  /**
   * Mengubah periode bulan laporan denda pribadi.
   * @param nextMonth - Periode `YYYY-MM`.
   */
  function handleSwitchMonth(nextMonth: string) {
    setSelectedMonth(nextMonth);
    void loadReport(nextMonth);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Denda Saya</h1>
          <p className="text-xs text-slate-500">
            Rekapitulasi denda ROTG pribadi akun Anda. Akumulasi bulan ini ditagihkan bersama iuran
            bulan berikutnya (M+1).
          </p>
        </div>

        {/* Month Quick Switcher */}
        {report && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSwitchMonth(report.currentJakartaMonth)}
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                selectedMonth === report.currentJakartaMonth
                  ? 'bg-slate-900 text-white'
                  : 'border border-slate-200 bg-white text-slate-700'
              }`}
            >
              Bulan Ini ({formatMonthLabelId(report.currentJakartaMonth)})
            </button>
            <button
              type="button"
              onClick={() => handleSwitchMonth(report.previousJakartaMonth)}
              className={`rounded-xl px-3 py-2 text-xs font-bold ${
                selectedMonth === report.previousJakartaMonth
                  ? 'bg-amber-600 text-white'
                  : 'border border-amber-200 bg-amber-50 text-amber-900'
              }`}
            >
              Tagihan Saat Ini ({formatMonthLabelId(report.previousJakartaMonth)})
            </button>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => {
                if (e.target.value) handleSwitchMonth(e.target.value);
              }}
              aria-label="Pilih Periode Bulan"
              className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold"
            />
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800">
          {errorMsg}
        </div>
      )}

      {loading || !report ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
          Memuat rekap denda pribadi...
        </div>
      ) : (
        <>
          {/* Personal KPI Cards */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">
                Total Denda Saya ({formatMonthLabelId(report.selectedPeriodMonth)})
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {formatRupiah(report.mySummary.totalRotgAmount)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Tagihan iuran <strong>{formatMonthLabelId(report.duesBillingMonth)}</strong>
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">Status Pelunasan</p>
              <div className="mt-2">
                <span
                  className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${
                    report.mySummary.totalRotgAmount === 0
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                      : report.mySummary.isPaid
                      ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                      : 'border-rose-200 bg-rose-50 text-rose-700'
                  }`}
                >
                  {report.mySummary.totalRotgAmount === 0
                    ? 'Bebas Denda (Rp 0)'
                    : report.mySummary.isPaid
                    ? '✓ LUNAS'
                    : 'BELUM LUNAS'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                Dikonfirmasi oleh Bendahara / PSDM
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">Ringkasan Kehadiran Saya</p>
              <p className="mt-1.5 text-sm font-bold text-slate-900">
                Hadir {report.mySummary.totalHadir}x • Telat {report.mySummary.totalTerlambat}x •
                Izin {report.mySummary.totalIzin}x • Alpha {report.mySummary.totalAlpha}x
              </p>
              {report.canTogglePayment && (
                <Link
                  href="/dashboard/dues/manage"
                  className="mt-2 inline-block text-xs font-bold text-teal-700 hover:underline"
                >
                  Buka Kelola Denda Tim →
                </Link>
              )}
            </div>
          </section>

          {/* Personal Session Breakdown */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-3 border-b border-slate-100 pb-3">
              <h2 className="text-sm font-extrabold text-slate-900">
                Rincian Sesi Rapat Anda ({report.mySummary.fullName})
              </h2>
              <p className="text-xs text-slate-500">
                Daftar riwayat presensi &amp; nominal ROTG per rapat pada bulan{' '}
                {formatMonthLabelId(report.selectedPeriodMonth)}.
              </p>
            </div>

            {report.mySessionBreakdown.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-400">
                Belum ada catatan presensi untuk akun Anda pada bulan ini.
              </p>
            ) : (
              <div className="divide-y divide-slate-100">
                {report.mySessionBreakdown.map((item) => {
                  const badge = getAttendanceStatusBadge(item.attendanceStatus);
                  return (
                    <div
                      key={item.sessionId}
                      className="flex items-center justify-between gap-3 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{item.sessionTitle}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatJakartaDateTime(item.scheduledStartAt)}
                          {item.lateMinutes > 0 && item.attendanceStatus === 'TERLAMBAT'
                            ? ` • Terlambat ${item.lateMinutes} menit`
                            : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatRupiah(item.rotgAmount)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
