'use client';

/**
 * @fileoverview Kokpit Rapat Langsung (`/dashboard/sessions/[id]`).
 * Menyediakan kontrol 3-tahap manual (Early Check-in -> Mulai/Reset Jam Mulai -> Tutup Manual),
 * pencatatan Izin (Rp 0) / Alpha, re-sync Google Sheets, dan unduh CSV backup.
 */

import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SessionDetailPayload } from '@/app/api/sessions/[id]/route';
import type { IzinType } from '@/lib/domain/types';
import {
  buildWhatsappInviteText,
  formatJakartaDateTime,
  formatJakartaTimeOnly,
  formatRupiah,
  getAttendanceStatusBadge,
  getSessionStatusBadge,
  getSyncStatusBadge,
} from '@/lib/ui/formatters';

/**
 * Halaman Kokpit Kontrol Sesi Rapat untuk Host & Admin PSDM.
 * @returns Panel kontrol siklus hidup, daftar hadir real-time, dan form Izin/Alpha.
 */
export default function SessionCockpitPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const sessionId = params?.id ?? '';

  const [detail, setDetail] = useState<SessionDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  // Manual Izin/Alpha form state
  const [targetUserId, setTargetUserId] = useState('');
  const [manualStatus, setManualStatus] = useState<'IZIN' | 'ALPHA'>('IZIN');
  const [izinType, setIzinType] = useState<IzinType>('IZIN_JAUH_HARI');
  const [notes, setNotes] = useState('');

  const loadDetail = useCallback(async () => {
    if (!sessionId) return;
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        cache: 'no-store',
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: SessionDetailPayload;
        error?: { message: string };
      };
      if (res.ok && json.success && json.data) {
        setDetail(json.data);
      } else {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Sesi tidak ditemukan.' });
      }
    } finally {
      setLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    void loadDetail();
    const timer = window.setInterval(() => {
      void loadDetail();
    }, 10000);
    return () => window.clearInterval(timer);
  }, [loadDetail]);

  /**
   * Menjalankan aksi siklus hidup rapat (`OPEN_EARLY_CHECKIN`, `START_MEETING`, `RESET_ACTUAL_START`, `CLOSE_SESSION`).
   * @param action - Jenis transisi status.
   */
  async function handleLifecycle(
    action: 'OPEN_EARLY_CHECKIN' | 'START_MEETING' | 'RESET_ACTUAL_START' | 'CLOSE_SESSION'
  ) {
    if (
      action === 'CLOSE_SESSION' &&
      !window.confirm('Tutup presensi rapat ini secara manual? QR tidak dapat di-scan lagi setelah ditutup.')
    ) {
      return;
    }
    setBusyAction(action);
    setBanner(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}/lifecycle`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { recalculatedRecords: number };
        error?: { message: string };
      };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal memperbarui status sesi.' });
        return;
      }
      const msgMap: Record<typeof action, string> = {
        OPEN_EARLY_CHECKIN: 'Early Check-in dibuka! QR aktif sekarang dengan ROTG Rp 0.',
        START_MEETING: 'Rapat resmi dimulai! Timer keterlambatan ROTG mulai berjalan dari jam sekarang.',
        RESET_ACTUAL_START: `Jam mulai digeser ke sekarang (${json.data?.recalculatedRecords ?? 0} catatan dihitung ulang).`,
        CLOSE_SESSION: 'Presensi rapat telah ditutup secara manual.',
      };
      setBanner({ tone: 'ok', text: msgMap[action] });
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  }

  /**
   * Mencatat status IZIN (Rp 0) atau ALPHA untuk anggota terpilih.
   * @param e - FormEvent submit.
   */
  async function handleManualStatus(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!targetUserId) return;
    setBusyAction('MANUAL_STATUS');
    setBanner(null);
    try {
      const res = await fetch('/api/attendance/manual-status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          userId: targetUserId,
          attendanceStatus: manualStatus,
          izinType: manualStatus === 'IZIN' ? izinType : undefined,
          notes: notes.trim() || undefined,
        }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menyimpan status.' });
        return;
      }
      setNotes('');
      setTargetUserId('');
      setBanner({ tone: 'ok', text: `Status ${manualStatus} berhasil dicatat & disinkronkan.` });
      await loadDetail();
    } catch {
      setBanner({ tone: 'err', text: 'Gagal terhubung ke server saat menyimpan status.' });
    } finally {
      setBusyAction(null);
    }
  }

  /**
   * Memicu sinkronisasi ulang Google Sheets untuk sesi ini.
   */
  async function handleResyncSheets() {
    setBusyAction('RESYNC');
    setBanner(null);
    try {
      const res = await fetch('/api/attendance/resync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { processed: number; succeeded: number; failed: number };
        error?: { message: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal re-sync Google Sheets.' });
        return;
      }
      setBanner({
        tone: 'ok',
        text: `Outbox diproses: ${json.data.succeeded} berhasil, ${json.data.failed} gagal dari ${json.data.processed} antrean.`,
      });
      await loadDetail();
    } finally {
      setBusyAction(null);
    }
  }

  /**
   * Menghapus sesi rapat ini secara permanen (khusus Admin PSDM) beserta seluruh presensi & ROTG-nya.
   */
  async function handleDeleteSession() {
    if (!detail) return;
    const confirmed = window.confirm(
      `Hapus rapat "${detail.session.title}" secara permanen?\n\nSeluruh catatan presensi dan denda ROTG anggota dari rapat ini akan ikut terhapus otomatis.`
    );
    if (!confirmed) return;

    setBusyAction('DELETE_SESSION');
    setBanner(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menghapus rapat.' });
        return;
      }
      router.replace('/dashboard/sessions');
      router.refresh();
    } catch {
      setBanner({ tone: 'err', text: 'Gagal terhubung ke server saat menghapus rapat.' });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCopyInvite() {
    if (!detail) return;
    const s = detail.session;
    const text = buildWhatsappInviteText({
      title: s.title,
      divisionScope: s.division_scope,
      scheduledStartAt: s.scheduled_start_at,
      roomCode: s.room_code,
      roomSlug: s.room_slug,
      rotgEnabled: s.rotg_enabled,
      graceMinutes: s.grace_minutes,
      intervalMinutes: s.interval_minutes,
      penaltyPerInterval: s.penalty_per_interval,
      maxPenalty: s.max_penalty,
      origin: window.location.origin,
    });
    await navigator.clipboard.writeText(text);
    setBanner({ tone: 'ok', text: 'Pesan undangan WhatsApp (Link + Kode Room) disalin!' });
  }

  if (loading) {
    return <div className="p-10 text-center text-xs text-slate-400">Memuat kokpit rapat...</div>;
  }

  if (!detail) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-8 text-center">
        <p className="text-sm font-bold text-rose-700">{banner?.text ?? 'Sesi tidak ditemukan.'}</p>
        <Link href="/dashboard/sessions" className="mt-4 inline-block text-xs font-bold text-teal-700">
          ← Kembali ke Daftar Rapat
        </Link>
      </div>
    );
  }

  const { session, canManage, canDelete, records, activeMembers } = detail;
  const statusBadge = getSessionStatusBadge(session.status);
  const presentAndIzinRecords = records.filter((r) => r.attendance_status !== 'ALPHA');
  const alphaRecords = records.filter((r) => r.attendance_status === 'ALPHA');

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link href="/dashboard/sessions" className="text-xs font-bold text-teal-700 hover:underline">
          ← Semua Sesi Rapat
        </Link>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleCopyInvite}
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
          >
            📋 Copy Undangan WA
          </button>
          <Link
            href={`/room/${session.room_slug}`}
            target="_blank"
            className="rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-teal-500"
          >
            Buka Layar Proyektor ↗
          </Link>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.tone === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-800'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Header Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">{session.title}</h1>
              <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${statusBadge.className}`}>
                {statusBadge.label}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Divisi {session.division_scope} • Host: {detail.creatorName} • Jadwal:{' '}
              {formatJakartaDateTime(session.scheduled_start_at)}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              <strong>Jam Mulai Aktual (Acuan ROTG):</strong>{' '}
              {session.actual_start_at ? formatJakartaDateTime(session.actual_start_at) : 'Belum dimulai'}
            </p>
          </div>
          <div className="rounded-xl bg-slate-900 px-4 py-2.5 text-center text-white">
            <p className="text-[10px] uppercase tracking-wider text-slate-400">Kode Room</p>
            <p className="font-mono text-2xl font-extrabold tracking-widest text-teal-300">
              {session.room_code}
            </p>
          </div>
        </div>

        {/* 3-Step Manual Control Bar */}
        {canManage && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Kontrol Manual Host / Admin PSDM
            </p>
            <div className="flex flex-wrap gap-2.5">
              {session.status === 'SCHEDULED' && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleLifecycle('OPEN_EARLY_CHECKIN')}
                  className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-teal-500 disabled:opacity-50"
                >
                  1. Buka Early Check-in (Rp 0)
                </button>
              )}

              {(session.status === 'SCHEDULED' || session.status === 'EARLY_CHECKIN') && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleLifecycle('START_MEETING')}
                  className="rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  2. Mulai Rapat Sekarang (Start Timer ROTG)
                </button>
              )}

              {session.status === 'ACTIVE' && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleLifecycle('RESET_ACTUAL_START')}
                  className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                >
                  ↻ Geser Jam Mulai ke Sekarang (Hitung Ulang ROTG)
                </button>
              )}

              {session.status !== 'CLOSED' && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => handleLifecycle('CLOSE_SESSION')}
                  className="rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  3. Tutup Presensi Manual
                </button>
              )}

              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleResyncSheets}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                {busyAction === 'RESYNC' ? 'Menyinkronkan...' : 'Sync Ulang G-Sheets'}
              </button>

              <a
                href={`/api/sessions/${encodeURIComponent(session.id)}/export-csv`}
                className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Unduh CSV Backup
              </a>

              {canDelete && (
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={handleDeleteSession}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                  <span>{busyAction === 'DELETE_SESSION' ? 'Menghapus...' : 'Hapus Rapat'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Manual Izin (Rp 0) / Alpha Recorder */}
      {canManage && (
        <form
          onSubmit={handleManualStatus}
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 className="text-sm font-extrabold text-slate-900">
            Catat Izin (ROTG Rp 0) atau Alpha Anggota
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Bukti foto/video izin tetap dikirim anggota di grup WA sesuai SOP KKN.
          </p>
          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <select
              required
              value={targetUserId}
              onChange={(e) => setTargetUserId(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs"
            >
              <option value="">-- Pilih Anggota --</option>
              {activeMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.full_name} ({m.division})
                </option>
              ))}
            </select>

            <select
              value={manualStatus}
              onChange={(e) => setManualStatus(e.target.value as 'IZIN' | 'ALPHA')}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs"
            >
              <option value="IZIN">IZIN (Bebas ROTG / Rp 0)</option>
              <option value="ALPHA">ALPHA (Tanpa Keterangan)</option>
            </select>

            {manualStatus === 'IZIN' ? (
              <select
                value={izinType}
                onChange={(e) => setIzinType(e.target.value as IzinType)}
                className="rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs"
              >
                <option value="IZIN_JAUH_HARI">Izin Jauh Hari (PC PSDM + Grup)</option>
                <option value="IZIN_MENDADAK">Izin Mendadak (Grup + Tag PSDM)</option>
              </select>
            ) : (
              <div className="flex items-center rounded-xl bg-slate-50 px-3 text-xs text-slate-500">
                Tanpa keterangan hadir
              </div>
            )}

            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Catatan singkat (opsional)"
              className="rounded-xl border border-slate-300 px-3 py-2.5 text-xs"
            />
          </div>
          <div className="mt-3 flex justify-end">
            <button
              type="submit"
              disabled={busyAction !== null || !targetUserId}
              className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              Simpan Status Anggota
            </button>
          </div>
        </form>
      )}

      {/* Attendance Records Table (Hadir & Izin) */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-extrabold text-slate-900">
            Daftar Kehadiran &amp; Izin ({presentAndIzinRecords.length} tercatat)
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Menampilkan anggota yang scan QR (Tepat Waktu, Toleransi, Terlambat) serta anggota berstatus Izin (Rp 0).
          </p>
        </div>

        {presentAndIzinRecords.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">
            Belum ada anggota yang melakukan scan QR atau dicatat izin pada sesi ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Anggota</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Jam Scan</th>
                  <th className="px-4 py-3">Telat</th>
                  <th className="px-4 py-3">ROTG</th>
                  <th className="px-4 py-3">G-Sheets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {presentAndIzinRecords.map((r) => {
                  const attBadge = getAttendanceStatusBadge(r.attendance_status);
                  const syncBadge = getSyncStatusBadge(r.sync_status);
                  return (
                    <tr key={r.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{r.memberFullName}</p>
                        <p className="text-[11px] text-slate-500">{r.memberDivision}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${attBadge.className}`}>
                          {attBadge.label}
                        </span>
                        {r.notes && <p className="mt-1 text-[10px] text-slate-500">{r.notes}</p>}
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-700">
                        {formatJakartaTimeOnly(r.checked_in_at)}
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        {r.late_minutes > 0 ? `${r.late_minutes} mnt` : '-'}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-900">
                        {formatRupiah(r.rotg_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${syncBadge.className}`}>
                          {syncBadge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Dedicated ALPHA Table (Cockpit Only — Before, During, & After Session) */}
      <section className="overflow-hidden rounded-2xl border border-rose-200 bg-white shadow-sm">
        <div className="border-b border-rose-100 bg-rose-50/60 px-5 py-4">
          <h2 className="text-sm font-extrabold text-rose-900">
            Daftar ALPHA ({alphaRecords.length} anggota)
          </h2>
          <p className="mt-0.5 text-xs text-rose-700">
            Anggota yang diberi catatan ALPHA secara manual atau tidak melakukan scan QR hingga sesi rapat ditutup. Hanya tampil di Kokpit Rapat.
          </p>
        </div>

        {alphaRecords.length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">
            Belum ada anggota berstatus ALPHA pada sesi ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3">Anggota</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3">ROTG</th>
                  <th className="px-4 py-3">G-Sheets</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {alphaRecords.map((r) => {
                  const attBadge = getAttendanceStatusBadge(r.attendance_status);
                  const syncBadge = getSyncStatusBadge(r.sync_status);
                  return (
                    <tr key={r.id} className="hover:bg-rose-50/30">
                      <td className="px-4 py-3">
                        <p className="font-bold text-slate-900">{r.memberFullName}</p>
                        <p className="text-[11px] text-slate-500">{r.memberDivision}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${attBadge.className}`}>
                          {attBadge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {r.notes ?? 'Tanpa keterangan hadir'}
                      </td>
                      <td className="px-4 py-3 font-bold text-rose-700">
                        {formatRupiah(r.rotg_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold ${syncBadge.className}`}>
                          {syncBadge.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
