'use client';

/**
 * @fileoverview Halaman Denda Bulan Ini & Toggle Lunas Bendahara (`/dashboard/dues`).
 * Menampilkan rekap ROTG bulanan pribadi & seluruh tim untuk tagihan iuran bulan berikutnya (M+1).
 * Khusus peran `BENDAHARA` dan `ADMIN_PSDM`, tersedia tombol toggle 1-klik `LUNAS / BELUM LUNAS`.
 */

import { useCallback, useEffect, useState } from 'react';
import type { MonthlyRotgReportPayload } from '@/app/api/reports/monthly-rotg/route';
import {
  formatJakartaDateTime,
  formatMonthLabelId,
  formatRupiah,
  getAttendanceStatusBadge,
} from '@/lib/ui/formatters';

/**
 * Halaman Rekap Denda Bulanan & Panel Pelunasan Bendahara.
 * @returns Tampilan KPI bulanan, rincian pribadi, dan tabel tim dengan toggle Lunas.
 */
export default function MonthlyDuesPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [report, setReport] = useState<MonthlyRotgReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const loadReport = useCallback(async (monthParam?: string) => {
    setLoading(true);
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
        setFeedback({ tone: 'err', text: json.error?.message ?? 'Gagal memuat laporan bulanan.' });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  /**
   * Mengubah bulan laporan yang ditampilkan.
   * @param nextMonth - Periode `YYYY-MM`.
   */
  function handleSwitchMonth(nextMonth: string) {
    setSelectedMonth(nextMonth);
    setFeedback(null);
    void loadReport(nextMonth);
  }

  /**
   * Toggle status pelunasan `LUNAS / BELUM LUNAS` di web (khusus Bendahara & Admin PSDM).
   * @param userId - UUID anggota.
   * @param nextPaid - Status baru (`true` = LUNAS, `false` = BELUM LUNAS).
   */
  async function handleTogglePayment(userId: string, nextPaid: boolean) {
    if (!report) return;
    setTogglingUserId(userId);
    setFeedback(null);
    try {
      const res = await fetch('/api/dues/payment-status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          periodMonth: report.selectedPeriodMonth,
          isPaid: nextPaid,
        }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setFeedback({ tone: 'err', text: json.error?.message ?? 'Gagal mengubah status pelunasan.' });
        return;
      }
      setFeedback({
        tone: 'ok',
        text: nextPaid ? 'Status ditandai LUNAS.' : 'Status dikembalikan ke BELUM LUNAS.',
      });
      await loadReport(report.selectedPeriodMonth);
    } finally {
      setTogglingUserId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Denda ROTG &amp; Status Iuran
          </h1>
          <p className="text-xs text-slate-500">
            Akumulasi ROTG bulan rapat ditagihkan bersama iuran bulan berikutnya (M+1). Status Lunas
            dikelola langsung oleh Bendahara di web ini.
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

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {loading || !report ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
          Memuat rekap denda bulanan...
        </div>
      ) : (
        <>
          {/* KPI Summary Cards */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="text-xs font-semibold text-slate-500">
                Total Denda Tim ({formatMonthLabelId(report.selectedPeriodMonth)})
              </p>
              <p className="mt-1 text-2xl font-extrabold text-slate-900">
                {formatRupiah(report.teamTotalRotgAmount)}
              </p>
              <p className="mt-1 text-[11px] text-slate-500">
                Dari {report.totalSessionsInMonth} sesi • Tagihan iuran{' '}
                <strong>{formatMonthLabelId(report.duesBillingMonth)}</strong>
              </p>
            </div>

            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 shadow-sm">
              <p className="text-xs font-semibold text-emerald-800">Sudah Lunas (Bendahara)</p>
              <p className="mt-1 text-2xl font-extrabold text-emerald-900">
                {formatRupiah(report.totalPaidAmount)}
              </p>
              <p className="mt-1 text-[11px] text-emerald-700">Terkonfirmasi masuk kas KKN</p>
            </div>

            <div className="rounded-2xl border border-rose-200 bg-rose-50/60 p-4 shadow-sm">
              <p className="text-xs font-semibold text-rose-800">Belum Lunas</p>
              <p className="mt-1 text-2xl font-extrabold text-rose-900">
                {formatRupiah(report.totalUnpaidAmount)}
              </p>
              <p className="mt-1 text-[11px] text-rose-700">Menunggu pelunasan iuran berikutnya</p>
            </div>
          </section>

          {/* Personal Breakdown */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Rincian Pribadi Anda ({report.mySummary.fullName})
                </h2>
                <p className="text-xs text-slate-500">
                  Total Denda: <strong className="text-slate-900">{formatRupiah(report.mySummary.totalRotgAmount)}</strong>{' '}
                  • Hadir {report.mySummary.totalHadir}x • Terlambat {report.mySummary.totalTerlambat}x • Izin{' '}
                  {report.mySummary.totalIzin}x
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${
                  report.mySummary.totalRotgAmount === 0
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : report.mySummary.isPaid
                    ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {report.mySummary.totalRotgAmount === 0
                  ? 'Bebas Denda'
                  : report.mySummary.isPaid
                  ? '✓ LUNAS'
                  : 'BELUM LUNAS'}
              </span>
            </div>

            {report.mySessionBreakdown.length > 0 && (
              <div className="mt-3 divide-y divide-slate-100 border-t border-slate-100">
                {report.mySessionBreakdown.map((item) => {
                  const badge = getAttendanceStatusBadge(item.attendanceStatus);
                  return (
                    <div key={item.sessionId} className="flex items-center justify-between py-2.5 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{item.sessionTitle}</p>
                        <p className="text-[11px] text-slate-500">
                          {formatJakartaDateTime(item.scheduledStartAt)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>
                          {badge.label}
                        </span>
                        <span className="font-bold text-slate-900">{formatRupiah(item.rotgAmount)}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Full Team Table + Bendahara Toggle */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Rekap Denda Seluruh Anggota KKN
                </h2>
                <p className="text-xs text-slate-500">
                  {report.canTogglePayment
                    ? 'Mode Bendahara / PSDM aktif: klik tombol status untuk menandai LUNAS atau BELUM LUNAS.'
                    : 'Transparansi denda tim KKN. Perubahan status Lunas hanya dilakukan oleh Bendahara / PSDM.'}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Anggota</th>
                    <th className="px-4 py-3 text-center">Hadir</th>
                    <th className="px-4 py-3 text-center">Telat</th>
                    <th className="px-4 py-3 text-center">Izin</th>
                    <th className="px-4 py-3 text-right">Total ROTG</th>
                    <th className="px-4 py-3 text-center">Status Pelunasan</th>
                    {report.canTogglePayment && <th className="px-4 py-3 text-right">Aksi Bendahara</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.membersSummary.map((m) => {
                    const hasDues = m.totalRotgAmount > 0;
                    const busy = togglingUserId === m.userId;
                    return (
                      <tr key={m.userId} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-bold text-slate-900">{m.fullName}</p>
                          <p className="text-[11px] text-slate-500">{m.division}</p>
                        </td>
                        <td className="px-4 py-3 text-center font-medium text-slate-700">{m.totalHadir}</td>
                        <td className="px-4 py-3 text-center font-medium text-rose-700">{m.totalTerlambat}</td>
                        <td className="px-4 py-3 text-center font-medium text-sky-700">{m.totalIzin}</td>
                        <td className="px-4 py-3 text-right font-extrabold text-slate-900">
                          {formatRupiah(m.totalRotgAmount)}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {!hasDues ? (
                            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              Rp 0 (Aman)
                            </span>
                          ) : m.isPaid ? (
                            <span className="rounded-full border border-emerald-200 bg-emerald-100 px-2.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              ✓ LUNAS
                            </span>
                          ) : (
                            <span className="rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[10px] font-bold text-rose-700">
                              BELUM LUNAS
                            </span>
                          )}
                        </td>
                        {report.canTogglePayment && (
                          <td className="px-4 py-3 text-right">
                            {hasDues ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleTogglePayment(m.userId, !m.isPaid)}
                                className={`rounded-xl px-3 py-1.5 text-[11px] font-bold transition disabled:opacity-50 ${
                                  m.isPaid
                                    ? 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                                    : 'bg-emerald-600 text-white hover:bg-emerald-500'
                                }`}
                              >
                                {busy ? '...' : m.isPaid ? 'Batalkan Lunas' : 'Tandai LUNAS'}
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400">-</span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
