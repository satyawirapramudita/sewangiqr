'use client';

/**
 * @fileoverview Halaman Kelola Denda Tim (`/dashboard/dues/manage`) — Khusus Bendahara & Admin PSDM.
 * Menampilkan rekap keseluruhan denda seluruh anggota KKN beserta tombol 1-klik
 * `Tandai LUNAS` / `Batalkan Lunas`.
 */

import { Search, X } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { MonthlyRotgReportPayload } from '@/app/api/reports/monthly-rotg/route';
import { formatMonthLabelId, formatRupiah } from '@/lib/ui/formatters';

/**
 * Halaman Kelola Denda Seluruh Anggota untuk peran Bendahara dan Admin PSDM.
 * @returns KPI keseluruhan tim dan tabel pelunasan seluruh anggota.
 */
export default function ManageDuesPage() {
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [report, setReport] = useState<MonthlyRotgReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const filteredMembers = useMemo(() => {
    const list = report?.membersSummary ?? [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;

    return list
      .filter(
        (m) =>
          m.fullName.toLowerCase().includes(q) ||
          m.division.toLowerCase().includes(q) ||
          m.username.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const aName = a.fullName.toLowerCase();
        const bName = b.fullName.toLowerCase();
        const aStarts = aName.startsWith(q) ? 0 : 1;
        const bStarts = bName.startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        return aName.localeCompare(bName, 'id');
      });
  }, [report?.membersSummary, searchQuery]);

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
        setFeedback({ tone: 'err', text: json.error?.message ?? 'Gagal memuat laporan denda tim.' });
      }
    } catch {
      setFeedback({ tone: 'err', text: 'Gagal terhubung ke server.' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  /**
   * Mengubah periode bulan yang ditampilkan.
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
    } catch {
      setFeedback({ tone: 'err', text: 'Gagal terhubung ke server.' });
    } finally {
      setTogglingUserId(null);
    }
  }

  if (!loading && report && !report.canTogglePayment) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm font-bold text-rose-800">
          Akses Ditolak (Khusus Bendahara)
        </p>
        <p className="mt-1 text-xs text-rose-700">
          Halaman Kelola Denda hanya dapat diakses oleh peran Bendahara.
        </p>
        <Link
          href="/dashboard/dues"
          className="mt-4 inline-block rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white"
        >
          ← Kembali ke Denda Saya
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">
            Kelola Denda &amp; Pelunasan Tim
          </h1>
          <p className="text-xs text-slate-500">
            Rekapitulasi keseluruhan denda ROTG seluruh anggota KKN untuk tagihan iuran bulan
            berikutnya (M+1).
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
          Memuat rekap denda seluruh anggota...
        </div>
      ) : (
        <>
          {/* Team KPI Summary Cards */}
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

          {/* Full Team Table + Bendahara Toggle */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="space-y-3 border-b border-slate-100 px-5 py-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">
                    Rekap Denda Seluruh Anggota KKN
                  </h2>
                  <p className="text-xs text-slate-500">
                    Mode Bendahara aktif: klik tombol status untuk menandai LUNAS atau BELUM LUNAS.
                  </p>
                </div>
                <Link
                  href="/dashboard/dues"
                  className="text-xs font-bold text-teal-700 hover:underline"
                >
                  Lihat Denda Pribadi Saya →
                </Link>
              </div>

              {/* Live Instant Search Bar */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
                    strokeWidth={2}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama anggota atau divisi..."
                    aria-label="Cari anggota pada tabel rekap denda"
                    className="w-full rounded-xl border border-slate-300 bg-slate-50 py-2 pl-9 pr-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-teal-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Hapus pencarian"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                {searchQuery.trim() && (
                  <span className="text-[11px] font-semibold text-slate-500">
                    Menampilkan {filteredMembers.length} dari {report.membersSummary.length} anggota
                  </span>
                )}
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                  <tr>
                    <th className="sticky left-0 z-20 min-w-[148px] bg-slate-50 px-4 py-3 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)]">
                      Anggota
                    </th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Hadir</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Telat</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Izin</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Alpha</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Total ROTG</th>
                    <th className="whitespace-nowrap px-4 py-3 text-center">Status Pelunasan</th>
                    <th className="whitespace-nowrap px-4 py-3 text-right">Aksi Bendahara</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredMembers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                        Tidak ada anggota yang cocok dengan &ldquo;{searchQuery.trim()}&rdquo;.
                      </td>
                    </tr>
                  ) : (
                    filteredMembers.map((m) => {
                    const hasDues = m.totalRotgAmount > 0;
                    const busy = togglingUserId === m.userId;
                    return (
                      <tr key={m.userId} className="group hover:bg-slate-50/70">
                        <td className="sticky left-0 z-10 min-w-[148px] bg-white px-4 py-3 shadow-[4px_0_8px_-4px_rgba(15,23,42,0.12)] group-hover:bg-slate-50">
                          <p className="font-bold text-slate-900">{m.fullName}</p>
                          <p className="text-[11px] text-slate-500">{m.division}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-slate-700">
                          {m.totalHadir}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-rose-700">
                          {m.totalTerlambat}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-sky-700">
                          {m.totalIzin}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-slate-600">
                          {m.totalAlpha}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-extrabold text-slate-900">
                          {formatRupiah(m.totalRotgAmount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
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
                        <td className="whitespace-nowrap px-4 py-3 text-right">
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
                      </tr>
                    );
                  }))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
