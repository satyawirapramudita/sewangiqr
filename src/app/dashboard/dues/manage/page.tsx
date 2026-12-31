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
import { ListRowsSkeleton, SkeletonBlock } from '@/components/OceanSkeleton';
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
      <div className="rounded-3xl border border-[#7A2E3F] bg-[#3D1822] p-8 text-center">
        <p className="text-sm font-bold text-[#FDA4AF]">
          Akses Ditolak (Khusus Bendahara)
        </p>
        <p className="mt-1 text-xs text-[#FECDD3]">
          Halaman Kelola Denda hanya dapat diakses oleh peran Bendahara.
        </p>
        <Link
          href="/dashboard/dues"
          className="ocean-btn-primary mt-4 inline-block rounded-2xl px-4 py-2 text-xs font-bold"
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
          <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#F4F9FC] sm:text-2xl">
            Kelola Denda &amp; Pelunasan Tim
          </h1>
          <p className="text-xs text-[#A5BCC8]">
            Rekapitulasi keseluruhan denda ROTG seluruh anggota KKN untuk tagihan iuran bulan
            berikutnya (M+1).
          </p>
        </div>

        {/* Month Quick Switcher — slot always reserved to prevent CLS */}
        <div className="flex min-h-[36px] flex-wrap items-center gap-2">
          {report ? (
            <>
              <button
                type="button"
                onClick={() => handleSwitchMonth(report.currentJakartaMonth)}
                className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  selectedMonth === report.currentJakartaMonth
                    ? 'ocean-btn-primary'
                    : 'ocean-btn-secondary'
                }`}
              >
                Bulan Ini ({formatMonthLabelId(report.currentJakartaMonth)})
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMonth(report.previousJakartaMonth)}
                className={`rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  selectedMonth === report.previousJakartaMonth
                    ? 'border border-[#664B1F] bg-[#3A2B12] text-[#FCD34D]'
                    : 'ocean-btn-secondary'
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
                className="ocean-input rounded-full px-3 py-1.5 text-xs font-semibold"
              />
            </>
          ) : (
            <>
              <SkeletonBlock className="h-8 w-36 rounded-full" />
              <SkeletonBlock className="h-8 w-40 rounded-full" />
              <SkeletonBlock className="h-8 w-28 rounded-full" />
            </>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-xs font-semibold ${
            feedback.tone === 'ok'
              ? 'border-[#226650] bg-[#133A2E] text-[#6EE7B7]'
              : 'border-[#7A2E3F] bg-[#3D1822] text-[#FDA4AF]'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Team KPI Summary Cards — always mounted with fixed min-height to guarantee CLS = 0 */}
      <section className="grid gap-3 sm:grid-cols-3">
        <div className="ocean-card-1 flex min-h-[106px] flex-col justify-between rounded-2xl p-4">
          <p className="text-xs font-semibold text-[#A5BCC8]">
            Total Denda Tim ({report ? formatMonthLabelId(report.selectedPeriodMonth) : '...'})
          </p>
          {loading || !report ? (
            <SkeletonBlock className="my-1 h-8 w-32 rounded-lg" />
          ) : (
            <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-[#ECF2F5]">
              {formatRupiah(report.teamTotalRotgAmount)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-[#7C97A6]">
            {report ? (
              <>
                Dari {report.totalSessionsInMonth} sesi • Tagihan iuran{' '}
                <strong className="text-[#F4F9FC]">{formatMonthLabelId(report.duesBillingMonth)}</strong>
              </>
            ) : (
              'Memuat periode tagihan...'
            )}
          </p>
        </div>

        <div className="ocean-card-1 flex min-h-[106px] flex-col justify-between rounded-2xl p-4">
          <p className="text-xs font-semibold text-[#A5BCC8]">Sudah Lunas (Bendahara)</p>
          {loading || !report ? (
            <SkeletonBlock className="my-1 h-8 w-28 rounded-lg" />
          ) : (
            <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-[#6EE7B7]">
              {formatRupiah(report.totalPaidAmount)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-[#7C97A6]">Terkonfirmasi masuk kas KKN</p>
        </div>

        <div className="ocean-card-1 flex min-h-[106px] flex-col justify-between rounded-2xl p-4">
          <p className="text-xs font-semibold text-[#A5BCC8]">Belum Lunas</p>
          {loading || !report ? (
            <SkeletonBlock className="my-1 h-8 w-28 rounded-lg" />
          ) : (
            <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-[#FDA4AF]">
              {formatRupiah(report.totalUnpaidAmount)}
            </p>
          )}
          <p className="mt-1 text-[11px] text-[#7C97A6]">Menunggu pelunasan iuran berikutnya</p>
        </div>
      </section>

      {/* Full Team Table + Bendahara Toggle (Tier 2) — always mounted */}
      <section className="ocean-card-2 overflow-hidden rounded-3xl">
        <div className="space-y-3 border-b border-[#2E5263] px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-[#F4F9FC]">
                Rekap Denda Seluruh Anggota KKN
              </h2>
              <p className="text-xs text-[#A5BCC8]">
                Mode Bendahara aktif: klik tombol status untuk menandai LUNAS atau BELUM LUNAS.
              </p>
            </div>
            <Link
              href="/dashboard/dues"
              className="text-xs font-bold text-[#93C5FD] hover:underline"
            >
              Lihat Denda Pribadi Saya →
            </Link>
          </div>

          {/* Live Instant Search Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[220px] flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#7C97A6]"
                strokeWidth={2}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama anggota atau divisi..."
                aria-label="Cari anggota pada tabel rekap denda"
                className="ocean-input w-full rounded-xl py-2 pl-9 pr-9 text-xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Hapus pencarian"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-0.5 text-[#7C97A6] hover:bg-[#1D3B4A] hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
            {report && searchQuery.trim() && (
              <span className="text-[11px] font-semibold text-[#A5BCC8]">
                Menampilkan {filteredMembers.length} dari {report.membersSummary.length} anggota
              </span>
            )}
          </div>
        </div>

        {loading || !report ? (
          <div className="p-4">
            <ListRowsSkeleton rows={5} />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#091720] text-[11px] uppercase text-[#7C97A6]">
                <tr>
                  <th className="sticky left-0 z-20 min-w-[148px] bg-[#091720] px-4 py-3 shadow-[4px_0_12px_-4px_rgba(4,10,16,0.7)]">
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
              <tbody className="divide-y divide-[#234150] bg-[#08151D]">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-[#A5BCC8]">
                      Tidak ada anggota yang cocok dengan &ldquo;{searchQuery.trim()}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => {
                    const hasDues = m.totalRotgAmount > 0;
                    const busy = togglingUserId === m.userId;
                    return (
                      <tr key={m.userId} className="group hover:bg-[#152E3B]/70">
                        <td className="sticky left-0 z-10 min-w-[148px] bg-[#08151D] px-4 py-3 shadow-[4px_0_12px_-4px_rgba(4,10,16,0.7)] group-hover:bg-[#152E3B]">
                          <p className="font-bold text-[#F4F9FC]">{m.fullName}</p>
                          <p className="text-[11px] text-[#7C97A6]">{m.division}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-[#A5BCC8]">
                          {m.totalHadir}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-[#FDA4AF]">
                          {m.totalTerlambat}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-[#93C5FD]">
                          {m.totalIzin}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center font-medium text-[#A5BCC8]">
                          {m.totalAlpha}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-extrabold text-[#ECF2F5]">
                          {formatRupiah(m.totalRotgAmount)}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-center">
                          {!hasDues ? (
                            <span className="rounded-full border border-[#226650] bg-[#133A2E] px-2.5 py-0.5 text-[10px] font-semibold text-[#6EE7B7]">
                              Rp 0 (Aman)
                            </span>
                          ) : m.isPaid ? (
                            <span className="rounded-full border border-[#226650] bg-[#133A2E] px-2.5 py-0.5 text-[10px] font-bold text-[#6EE7B7]">
                              ✓ LUNAS
                            </span>
                          ) : (
                            <span className="rounded-full border border-[#7A2E3F] bg-[#3D1822] px-2.5 py-0.5 text-[10px] font-bold text-[#FDA4AF]">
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
                                m.isPaid ? 'ocean-btn-secondary' : 'ocean-btn-primary'
                              }`}
                            >
                              {busy ? '...' : m.isPaid ? 'Batalkan Lunas' : 'Tandai LUNAS'}
                            </button>
                          ) : (
                            <span className="text-[11px] text-[#7C97A6]">-</span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
