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
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-800">
          {errorMsg}
        </div>
      )}

      {/* Giant Mobile-First Primary CTA */}
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-teal-950 p-5 text-white shadow-lg sm:p-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-300">
              Presensi Cepat Kamera HP
            </p>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Siap Presensi Rapat?
            </h1>
            <p className="max-w-md text-xs leading-relaxed text-slate-300 sm:text-sm">
              Arahkan kamera HP ke QR Dinamis (~20 detik) di layar proyektor atau link Room untuk
              check-in instan.
            </p>
          </div>
          <Link
            href="/checkin"
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-teal-400 px-6 py-4 text-base font-extrabold text-slate-950 shadow-lg transition hover:bg-teal-300 active:scale-[0.98]"
          >
            <QrCode className="h-5 w-5" strokeWidth={2.2} />
            <span>Scan QR Presensi</span>
          </Link>
        </div>
      </section>

      {/* Personal Monthly ROTG Card + Quick Actions */}
      <section className="grid gap-4 md:grid-cols-12">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-7">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold text-slate-500">
                Denda ROTG Saya •{' '}
                {report ? formatMonthLabelId(report.selectedPeriodMonth) : 'Bulan Ini'}
              </p>
              <p className="mt-1.5 text-3xl font-extrabold tracking-tight text-slate-900">
                {loading ? '...' : formatRupiah(myDues?.totalRotgAmount ?? 0)}
              </p>
            </div>
            {!loading && (
              <span
                className={`rounded-full border px-3 py-1 text-xs font-bold ${
                  !hasFine
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : myDues?.isPaid
                    ? 'border-emerald-200 bg-emerald-100 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {!hasFine ? 'Bebas Denda' : myDues?.isPaid ? '✓ LUNAS' : 'BELUM LUNAS'}
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
            <span>
              Ditagihkan bersama iuran{' '}
              <strong className="text-slate-700">
                {report ? formatMonthLabelId(report.duesBillingMonth) : 'Bulan Berikutnya'}
              </strong>
            </span>
            <Link href="/dashboard/dues" className="font-bold text-teal-700 hover:text-teal-800">
              Lihat Rincian Denda Saya →
            </Link>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:col-span-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
              {canCreateSession ? 'Aksi Cepat Admin PSDM' : 'Aksi Cepat'}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {canCreateSession
                ? 'Buat jadwal presensi rapat baru, buka layar proyektor, atau kelola sesi aktif.'
                : 'Pantau jadwal rapat tim KKN, layar QR proyektor, dan rekap denda Anda.'}
            </p>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <Link
              href="/dashboard/sessions"
              className="rounded-xl bg-slate-900 px-3 py-2.5 text-center text-xs font-bold text-white transition hover:bg-slate-800"
            >
              {canCreateSession ? '+ Buat Rapat' : 'Lihat Rapat'}
            </Link>
            <Link
              href={report?.canTogglePayment ? '/dashboard/dues/manage' : '/dashboard/dues'}
              className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-center text-xs font-bold text-slate-700 transition hover:bg-slate-100"
            >
              {report?.canTogglePayment ? 'Kelola Denda' : 'Denda Saya'}
            </Link>
          </div>
        </div>
      </section>

      {/* Active & Upcoming Meetings */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Rapat Aktif &amp; Mendatang</h2>
            <p className="text-xs text-slate-500">
              Buka layar Proyektor atau kelola kontrol Early Check-in &amp; Mulai Rapat.
            </p>
          </div>
          <Link href="/dashboard/sessions" className="text-xs font-bold text-teal-700 hover:underline">
            Semua Rapat →
          </Link>
        </div>

        {loading ? (
          <p className="py-6 text-center text-xs text-slate-400">Memuat daftar rapat...</p>
        ) : openSessions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            Belum ada rapat aktif atau terjadwal saat ini.
            {canCreateSession && (
              <>
                {' '}
                <Link href="/dashboard/sessions" className="font-bold text-teal-700 underline">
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
                  className="flex flex-col gap-3 rounded-2xl border border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{s.title}</span>
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Divisi {s.division_scope} • {formatJakartaDateTime(s.scheduled_start_at)} • Kode:{' '}
                      <span className="font-mono font-bold text-slate-800">{s.room_code}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      href={`/room/${s.room_slug}`}
                      target="_blank"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Layar QR
                    </Link>
                    <Link
                      href={`/dashboard/sessions/${s.id}`}
                      className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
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
      <section className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs text-sky-900">
        <p className="font-bold">📌 SOP Izin Rapat Tim KKN (Bebas ROTG / Rp 0)</p>
        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sky-800">
          <li>
            <strong>Izin Jauh Hari:</strong> PC PSDM sebelumnya, lalu tetap lapor di grup WA pada hari-H
            beserta bukti (foto/video).
          </li>
          <li>
            <strong>Izin Mendadak:</strong> Chat langsung di grup WA beserta bukti dan tag PSDM. Host/PSDM
            akan menandai status <strong>IZIN (Rp 0)</strong> di kokpit rapat.
          </li>
        </ul>
      </section>
    </div>
  );
}
