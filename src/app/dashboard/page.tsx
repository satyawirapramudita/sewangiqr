'use client';

/**
 * @fileoverview Mobile Home (`/dashboard`) — Halaman utama pasca-login untuk semua peran.
 * Dirancang mobile-first: CTA besar Scan QR Presensi, kartu Denda Bulan Ini + Status Lunas,
 * daftar Rapat Aktif/Mendatang, serta pengingat SOP Izin WA KKN.
 */

import { QrCode } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { MonthlyRotgReportPayload } from '@/app/api/reports/monthly-rotg/route';
import type { SessionListItem, SessionsListPayload } from '@/app/api/sessions/route';
import { ListRowsSkeleton, SkeletonBlock } from '@/components/OceanSkeleton';
import {
  formatJakartaDateTime,
  formatMonthLabelId,
  formatRupiah,
  getSessionStatusBadge,
} from '@/lib/ui/formatters';

/**
 * Halaman Mobile Home QR-Wanci.
 * @returns Komponen dashboard ringkas untuk anggota, bendahara, dan admin PSDM.
 */
export default function DashboardHomePage() {
  const [report, setReport] = useState<MonthlyRotgReportPayload | null>(null);
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [canCreateSession, setCanCreateSession] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadHomeData() {
      try {
        const [repRes, sessRes] = await Promise.all([
          fetch('/api/reports/monthly-rotg', { cache: 'no-store' }),
          fetch('/api/sessions', { cache: 'no-store' }),
        ]);
        const repJson = (await repRes.json()) as {
          success: boolean;
          data?: MonthlyRotgReportPayload;
        };
        const sessJson = (await sessRes.json()) as {
          success: boolean;
          data?: SessionsListPayload;
        };
        if (!mounted) return;
        if (repRes.ok && repJson.success && repJson.data) setReport(repJson.data);
        if (sessRes.ok && sessJson.success && Array.isArray(sessJson.data?.sessions)) {
          setSessions(sessJson.data.sessions);
          setCanCreateSession(Boolean(sessJson.data.canCreateSession));
        }
      } catch {
        if (mounted) setErrorMsg('Sebagian data gagal dimuat. Tarik untuk muat ulang.');
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void loadHomeData();
    return () => {
      mounted = false;
    };
  }, []);

  const openSessions = sessions.filter((s) => s.status !== 'CLOSED').slice(0, 5);
  const myDues = report?.mySummary;
  const hasFine = (myDues?.totalRotgAmount ?? 0) > 0;

  return (
    <div className="space-y-5">
      {errorMsg && (
        <div className="rounded-xl border border-[#664B1F] bg-[#3A2B12] px-4 py-2.5 text-xs font-medium text-[#FCD34D]">
          {errorMsg}
        </div>
      )}

      {/* Giant Mobile-First Primary CTA (Tier 0) */}
      <section className="ocean-card-0 overflow-hidden rounded-3xl p-5 text-[#F4F9FC] sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#6EE7B7]">
              Presensi Cepat Kamera HP
            </p>
            <h1 className="text-2xl font-extrabold tracking-[-0.02em] sm:text-3xl">
              Siap Presensi Rapat?
            </h1>
            <p className="max-w-md text-xs leading-relaxed text-[#A5BCC8] sm:text-sm">
              Arahkan kamera HP ke QR Dinamis (~20 detik) di layar proyektor atau link Room untuk
              check-in instan.
            </p>
          </div>
          <Link
            href="/dashboard/checkin"
            prefetch={true}
            className="ocean-btn-primary inline-flex items-center justify-center gap-2 rounded-2xl px-6 py-4 text-base font-extrabold shadow-lg transition active:scale-[0.98]"
          >
            <QrCode className="h-5 w-5" strokeWidth={2.2} />
            <span>Scan QR Presensi</span>
          </Link>
        </div>
      </section>

      {/* Personal Monthly ROTG Card + Quick Actions (Tier 1) */}
      <section className="grid gap-4 md:grid-cols-12">
        <div className="ocean-card-1 rounded-3xl p-5 md:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-[#A5BCC8]">
                Denda ROTG Saya •{' '}
                {report ? formatMonthLabelId(report.selectedPeriodMonth) : 'Bulan Ini'}
              </p>
              <div className="mt-1.5">
                {loading ? (
                  <SkeletonBlock className="h-9 w-36 rounded-lg" />
                ) : (
                  <p className="text-3xl font-extrabold tracking-[-0.02em] text-[#ECF2F5]">
                    {formatRupiah(myDues?.totalRotgAmount ?? 0)}
                  </p>
                )}
              </div>
            </div>
            {loading ? (
              <SkeletonBlock className="h-6 w-24 rounded-full" />
            ) : (
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${
                  !hasFine
                    ? 'border-[#226650] bg-[#133A2E] text-[#6EE7B7]'
                    : myDues?.isPaid
                    ? 'border-[#226650] bg-[#133A2E] text-[#6EE7B7]'
                    : 'border-[#7A2E3F] bg-[#3D1822] text-[#FDA4AF]'
                }`}
              >
                {!hasFine ? 'Bebas Denda' : myDues?.isPaid ? '✓ LUNAS' : 'BELUM LUNAS'}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#2E5263] pt-3 text-xs text-[#A5BCC8]">
            <span>
              Ditagihkan bersama iuran{' '}
              <strong className="text-[#F4F9FC]">
                {report ? formatMonthLabelId(report.duesBillingMonth) : 'Bulan Berikutnya'}
              </strong>
            </span>
            <Link href="/dashboard/dues" className="font-bold text-[#93C5FD] hover:underline">
              Lihat Rincian Denda Saya →
            </Link>
          </div>
        </div>

        <div className="ocean-card-1 flex flex-col justify-between rounded-3xl p-5 md:col-span-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#7C97A6]">
              {canCreateSession ? 'Aksi Cepat Admin PSDM' : 'Aksi Cepat'}
            </p>
            <p className="mt-1 text-xs text-[#A5BCC8]">
              {canCreateSession
                ? 'Buat jadwal presensi rapat baru, buka layar proyektor, atau kelola sesi aktif.'
                : 'Pantau jadwal rapat tim KKN, layar QR proyektor, dan rekap denda Anda.'}
            </p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Link
              href="/dashboard/sessions"
              className="ocean-btn-primary rounded-2xl px-3 py-2.5 text-center text-xs font-bold transition"
            >
              {canCreateSession ? '+ Buat Rapat' : 'Lihat Rapat'}
            </Link>
            <Link
              href={report?.canTogglePayment ? '/dashboard/dues/manage' : '/dashboard/dues'}
              className="ocean-btn-secondary rounded-2xl px-3 py-2.5 text-center text-xs font-bold transition"
            >
              {report?.canTogglePayment ? 'Kelola Denda' : 'Denda Saya'}
            </Link>
          </div>
        </div>
      </section>

      {/* Active & Upcoming Meetings (Tier 2) */}
      <section className="ocean-card-2 rounded-3xl p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-[#F4F9FC]">Rapat Aktif &amp; Mendatang</h2>
            <p className="text-xs text-[#A5BCC8]">
              Buka layar Proyektor atau kelola kontrol Early Check-in &amp; Mulai Rapat.
            </p>
          </div>
          <Link href="/dashboard/sessions" className="text-xs font-bold text-[#93C5FD] hover:underline">
            Semua Rapat →
          </Link>
        </div>

        {loading ? (
          <ListRowsSkeleton rows={3} />
        ) : openSessions.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#355C6E] bg-[#08151D] p-6 text-center text-xs text-[#A5BCC8]">
            Belum ada rapat aktif atau terjadwal saat ini.
            {canCreateSession && (
              <>
                {' '}
                <Link href="/dashboard/sessions" className="font-bold text-[#93C5FD] underline">
                  Buat jadwal rapat baru
                </Link>
                .
              </>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {openSessions.map((s) => {
              const badge = getSessionStatusBadge(s.status);
              return (
                <div
                  key={s.id}
                  className="flex flex-col gap-3 rounded-2xl border border-[#234150] bg-[#08151D] p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-[#F4F9FC]">{s.title}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-[#A5BCC8]">
                      Divisi {s.division_scope} • {formatJakartaDateTime(s.scheduled_start_at)} • Kode:{' '}
                      <span className="font-mono font-bold text-[#ECF2F5]">{s.room_code}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/room/${s.room_slug}`}
                      target="_blank"
                      className="ocean-btn-secondary rounded-xl px-3 py-2 text-xs font-semibold transition"
                    >
                      Layar QR
                    </Link>
                    <Link
                      href={`/dashboard/sessions/${s.id}`}
                      className="ocean-btn-primary rounded-xl px-3.5 py-2 text-xs font-bold transition"
                    >
                      Buka Kokpit
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* SOP Izin KKN */}
      <section className="rounded-3xl border border-[#2C5E7A] bg-[#102938] p-4 text-xs text-[#C6DCE6]">
        <p className="font-bold text-[#93C5FD]">📌 SOP Izin Rapat Tim KKN (Bebas ROTG / Rp 0)</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#A5BCC8]">
          <li>
            <strong className="text-[#F4F9FC]">Izin Jauh Hari:</strong> PC PSDM sebelumnya, lalu tetap lapor di grup WA pada hari-H
            beserta bukti (foto/video).
          </li>
          <li>
            <strong className="text-[#F4F9FC]">Izin Mendadak:</strong> Chat langsung di grup WA beserta bukti dan tag PSDM. Host/PSDM
            akan menandai status <strong className="text-[#F4F9FC]">IZIN (Rp 0)</strong> di kokpit rapat.
          </li>
        </ul>
      </section>
    </div>
  );
}
