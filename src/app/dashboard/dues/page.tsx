'use client';

/**
 * @fileoverview Halaman Denda Pribadi (`/dashboard/dues`).
 * Menampilkan rekap denda ROTG khusus akun yang sedang login (Anggota, Bendahara, dan Admin PSDM).
 * Terpisah dari halaman Kelola Denda (`/dashboard/dues/manage`) milik Bendahara & Admin PSDM.
 */

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import type { MonthlyRotgReportPayload } from '@/app/api/reports/monthly-rotg/route';
import { KpiGridSkeleton, ListRowsSkeleton, SkeletonBlock } from '@/components/OceanSkeleton';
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
          <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#F4F9FC] sm:text-2xl">Denda Saya</h1>
          <p className="text-xs text-[#A5BCC8]">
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
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#7A2E3F] bg-[#3D1822] px-4 py-2.5 text-xs font-semibold text-[#FDA4AF]">
          {errorMsg}
        </div>
      )}

      {loading || !report ? (
        <div className="space-y-5">
          <KpiGridSkeleton count={3} />
          <section className="ocean-card-2 space-y-3 rounded-3xl p-5">
            <div className="space-y-1.5 border-b border-[#2E5263] pb-3">
              <SkeletonBlock className="h-4 w-48 rounded-md" />
              <SkeletonBlock className="h-3 w-64 max-w-full rounded-md" />
            </div>
            <ListRowsSkeleton rows={4} />
          </section>
        </div>
      ) : (
        <>
          {/* Personal KPI Cards (Tier 1) */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="ocean-card-1 rounded-2xl p-4">
              <p className="text-xs font-semibold text-[#A5BCC8]">
                Total Denda Saya ({formatMonthLabelId(report.selectedPeriodMonth)})
              </p>
              <p className="mt-1 text-2xl font-extrabold tracking-[-0.02em] text-[#ECF2F5]">
                {formatRupiah(report.mySummary.totalRotgAmount)}
              </p>
              <p className="mt-1 text-[11px] text-[#7C97A6]">
                Tagihan iuran <strong className="text-[#F4F9FC]">{formatMonthLabelId(report.duesBillingMonth)}</strong>
              </p>
            </div>

            <div className="ocean-card-1 rounded-2xl p-4">
              <p className="text-xs font-semibold text-[#A5BCC8]">Status Pelunasan</p>
              <div className="mt-2">
                <span
                  className={`inline-block rounded-full border px-3 py-1 text-xs font-bold ${
                    report.mySummary.totalRotgAmount === 0
                      ? 'border-[#226650] bg-[#133A2E] text-[#6EE7B7]'
                      : report.mySummary.isPaid
                      ? 'border-[#226650] bg-[#133A2E] text-[#6EE7B7]'
                      : 'border-[#7A2E3F] bg-[#3D1822] text-[#FDA4AF]'
                  }`}
                >
                  {report.mySummary.totalRotgAmount === 0
                    ? 'Bebas Denda (Rp 0)'
                    : report.mySummary.isPaid
                    ? '✓ LUNAS'
                    : 'BELUM LUNAS'}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] text-[#7C97A6]">
                Dikonfirmasi oleh Bendahara
              </p>
            </div>

            <div className="ocean-card-1 rounded-2xl p-4">
              <p className="text-xs font-semibold text-[#A5BCC8]">Ringkasan Kehadiran Saya</p>
              <p className="mt-1.5 text-sm font-bold text-[#F4F9FC]">
                Hadir {report.mySummary.totalHadir}x • Telat {report.mySummary.totalTerlambat}x •
                Izin {report.mySummary.totalIzin}x • Alpha {report.mySummary.totalAlpha}x
              </p>
              {report.canTogglePayment && (
                <Link
                  href="/dashboard/dues/manage"
                  className="mt-2 inline-block text-xs font-bold text-[#93C5FD] hover:underline"
                >
                  Buka Kelola Denda Tim →
                </Link>
              )}
            </div>
          </section>

          {/* Personal Session Breakdown (Tier 2) */}
          <section className="ocean-card-2 rounded-3xl p-5">
            <div className="mb-3 border-b border-[#2E5263] pb-3">
              <h2 className="text-sm font-extrabold text-[#F4F9FC]">
                Rincian Sesi Rapat Anda ({report.mySummary.fullName})
              </h2>
              <p className="text-xs text-[#A5BCC8]">
                Daftar riwayat presensi &amp; nominal ROTG per rapat pada bulan{' '}
                {formatMonthLabelId(report.selectedPeriodMonth)}.
              </p>
            </div>

            {report.mySessionBreakdown.length === 0 ? (
              <p className="py-8 text-center text-xs text-[#A5BCC8]">
                Belum ada catatan presensi untuk akun Anda pada bulan ini.
              </p>
            ) : (
              <div className="space-y-2.5">
                {report.mySessionBreakdown.map((item) => {
                  const badge = getAttendanceStatusBadge(item.attendanceStatus);
                  return (
                    <div
                      key={item.sessionId}
                      className="flex items-center justify-between gap-3 rounded-2xl border border-[#234150] bg-[#08151D] px-4 py-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-[#F4F9FC]">{item.sessionTitle}</p>
                        <p className="text-[11px] text-[#7C97A6]">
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
                        <span className="font-bold text-[#ECF2F5]">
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
