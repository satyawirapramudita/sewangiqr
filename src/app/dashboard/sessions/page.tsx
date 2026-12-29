'use client';

/**
 * @fileoverview Halaman Daftar & Pembuatan Rapat (`/dashboard/sessions`).
 * Setiap anggota terautentikasi dapat membuat jadwal presensi rapat dalam 30 detik,
 * mengatur ROTG ON/OFF atau kustom (fallback default PSDM), dan 1-Tap Copy Pesan WA.
 */

import { Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SessionListItem, SessionsListPayload } from '@/app/api/sessions/route';
import type { AttendanceSessionRow } from '@/lib/domain/types';
import {
  buildWhatsappInviteText,
  formatJakartaDateTime,
  formatRupiah,
  getSessionStatusBadge,
} from '@/lib/ui/formatters';

/**
 * Menghasilkan nilai awal input `datetime-local` (30 menit dari sekarang dalam waktu lokal).
 * @returns String format `YYYY-MM-DDTHH:mm`.
 */
function getDefaultLocalDateTime(): string {
  const d = new Date(Date.now() + 30 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

/**
 * Halaman Kelola & Buat Rapat QR-Wanci.
 * @returns Form buat rapat + daftar sesi dengan tombol salin WA & buka layar QR.
 */
export default function SessionsPage() {
  const router = useRouter();
  const [sessions, setSessions] = useState<SessionListItem[]>([]);
  const [canCreateSession, setCanCreateSession] = useState(false);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'ALL' | 'OPEN' | 'CLOSED'>('ALL');
  const [showCreateForm, setShowCreateForm] = useState(false);

  // Create form state
  const [title, setTitle] = useState('');
  const [divisionScope, setDivisionScope] = useState('Semua Divisi');
  const [scheduledLocal, setScheduledLocal] = useState(getDefaultLocalDateTime);
  const [customRoomCode, setCustomRoomCode] = useState('');
  const [rotgEnabled, setRotgEnabled] = useState(true);
  const [useCustomRotg, setUseCustomRotg] = useState(false);
  const [graceMinutes, setGraceMinutes] = useState(15);
  const [intervalMinutes, setIntervalMinutes] = useState(5);
  const [penaltyPerInterval, setPenaltyPerInterval] = useState(5000);
  const [maxPenalty, setMaxPenalty] = useState(20000);

  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    try {
      const res = await fetch('/api/sessions', { cache: 'no-store' });
      const json = (await res.json()) as {
        success: boolean;
        data?: SessionsListPayload;
      };
      if (res.ok && json.success && Array.isArray(json.data?.sessions)) {
        setSessions(json.data.sessions);
        setCanCreateSession(Boolean(json.data.canCreateSession));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  /**
   * Membuat sesi rapat baru melalui POST `/api/sessions`.
   * @param e - FormEvent submit.
   */
  async function handleCreateSession(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const isoDate = new Date(scheduledLocal).toISOString();
      const payload: Record<string, unknown> = {
        title: title.trim(),
        divisionScope: divisionScope.trim() || 'Semua Divisi',
        scheduledStartAt: isoDate,
        useDefaultRotg: rotgEnabled && !useCustomRotg,
      };
      if (customRoomCode.trim().length >= 4) {
        payload.customRoomCode = customRoomCode.trim().toUpperCase();
      }
      if (!rotgEnabled) {
        payload.rotgConfig = { enabled: false };
      } else if (useCustomRotg) {
        payload.rotgConfig = {
          enabled: true,
          graceMinutes,
          intervalMinutes,
          penaltyPerInterval,
          maxPenalty,
        };
      }

      const res = await fetch('/api/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: AttendanceSessionRow;
        error?: { message: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setErrorMsg(json.error?.message ?? 'Gagal membuat jadwal rapat.');
        return;
      }

      setTitle('');
      setCustomRoomCode('');
      setShowCreateForm(false);
      router.push(`/dashboard/sessions/${json.data.id}`);
    } catch {
      setErrorMsg('Gagal menghubungi server.');
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Menyalin pesan undangan WhatsApp lengkap dengan Generated Link & Kode 4-6 digit.
   * @param s - Baris sesi rapat.
   */
  async function handleCopyWaInvite(s: AttendanceSessionRow) {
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
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(s.id);
      window.setTimeout(() => setCopiedId(null), 2500);
    } catch {
      setErrorMsg('Browser memblokir clipboard. Silakan salin link dari halaman Room.');
    }
  }

  /**
   * Menghapus sesi rapat secara permanen (khusus Admin PSDM) beserta seluruh presensi & ROTG-nya.
   * @param s - Baris sesi rapat.
   */
  async function handleDeleteSession(s: SessionListItem) {
    const confirmed = window.confirm(
      `Hapus rapat "${s.title}" secara permanen?\n\nSeluruh catatan presensi dan denda ROTG anggota dari rapat ini akan ikut terhapus otomatis.`
    );
    if (!confirmed) return;

    setDeletingId(s.id);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/sessions/${encodeURIComponent(s.id)}`, {
        method: 'DELETE',
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message ?? 'Gagal menghapus rapat.');
        return;
      }
      await loadSessions();
    } catch {
      setErrorMsg('Gagal terhubung ke server saat menghapus rapat.');
    } finally {
      setDeletingId(null);
    }
  }

  const filtered = sessions.filter((s) => {
    if (filter === 'OPEN') return s.status !== 'CLOSED';
    if (filter === 'CLOSED') return s.status === 'CLOSED';
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Jadwal &amp; Sesi Rapat</h1>
          <p className="text-xs text-slate-500">
            {canCreateSession
              ? 'Buat room presensi rapat, bagikan link ke WhatsApp, lalu kendalikan Early Check-in & Tutup Manual.'
              : 'Lihat daftar jadwal rapat tim KKN, buka layar QR proyektor, dan cek detail kehadiran.'}
          </p>
        </div>
        {canCreateSession && (
          <button
            type="button"
            onClick={() => setShowCreateForm((v) => !v)}
            className="rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm transition hover:bg-teal-500"
          >
            {showCreateForm ? 'Tutup Form' : '+ Buat Rapat Baru'}
          </button>
        )}
      </div>

      {/* 30-Second Quick Create Meeting Form (Admin PSDM Only) */}
      {canCreateSession && showCreateForm && (
        <form
          onSubmit={handleCreateSession}
          className="space-y-4 rounded-2xl border border-teal-200 bg-white p-5 shadow-md"
        >
          <h2 className="text-base font-extrabold text-slate-900">Buat Jadwal Presensi Baru</h2>
          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          <div className="grid gap-3.5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="sess-title" className="mb-1 block text-xs font-semibold text-slate-700">
                Nama Rapat / Kegiatan
              </label>
              <input
                id="sess-title"
                type="text"
                required
                minLength={3}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Contoh: Rapat Pleno Mingguan KKN #4"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sess-div" className="mb-1 block text-xs font-semibold text-slate-700">
                Cakupan Divisi
              </label>
              <input
                id="sess-div"
                type="text"
                value={divisionScope}
                onChange={(e) => setDivisionScope(e.target.value)}
                placeholder="Semua Divisi / Divisi PDD"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sess-sched" className="mb-1 block text-xs font-semibold text-slate-700">
                Jadwal Rapat (WIB)
              </label>
              <input
                id="sess-sched"
                type="datetime-local"
                required
                value={scheduledLocal}
                onChange={(e) => setScheduledLocal(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="sess-code" className="mb-1 block text-xs font-semibold text-slate-700">
                Kode Room 4 Digit (Opsional, kosongkan = otomatis)
              </label>
              <input
                id="sess-code"
                type="text"
                maxLength={4}
                value={customRoomCode}
                onChange={(e) =>
                  setCustomRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                }
                placeholder="Auto 4 digit"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-bold text-slate-800">Aktifkan Denda ROTG?</p>
                <p className="text-[11px] text-slate-500">Default PSDM: 15 mnt gratis, +5k/5 mnt, maks 20k</p>
              </div>
              <input
                type="checkbox"
                checked={rotgEnabled}
                onChange={(e) => setRotgEnabled(e.target.checked)}
                className="h-5 w-5 accent-teal-600"
              />
            </div>
          </div>

          {rotgEnabled && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={useCustomRotg}
                  onChange={(e) => setUseCustomRotg(e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
                Kustomisasi aturan ROTG khusus rapat ini (kosongkan = pakai default PSDM)
              </label>

              {useCustomRotg && (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Toleransi (mnt)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={120}
                      value={graceMinutes}
                      onChange={(e) => setGraceMinutes(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Interval (mnt)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={intervalMinutes}
                      onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Denda/Interval (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={penaltyPerInterval}
                      onChange={(e) => setPenaltyPerInterval(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                      Maksimal (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={1000}
                      value={maxPenalty}
                      onChange={(e) => setMaxPenalty(Number(e.target.value))}
                      className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-600"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
            >
              {submitting ? 'Menyimpan...' : 'Simpan & Generate Link Room'}
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs */}
      <div className="flex gap-2">
        {(
          [
            { key: 'ALL', label: 'Semua' },
            { key: 'OPEN', label: 'Aktif & Terjadwal' },
            { key: 'CLOSED', label: 'Selesai' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setFilter(tab.key)}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition ${
              filter === tab.key
                ? 'bg-slate-900 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sessions List */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-400">
          Memuat daftar sesi rapat...
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500">
          Tidak ada rapat pada kategori ini.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((s) => {
            const badge = getSessionStatusBadge(s.status);
            return (
              <article
                key={s.id}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-base font-extrabold text-slate-900">{s.title}</h3>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      Divisi {s.division_scope} • Jadwal: {formatJakartaDateTime(s.scheduled_start_at)}
                    </p>
                    <p className="text-xs text-slate-500">
                      Kode Room:{' '}
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono font-bold text-slate-900">
                        {s.room_code}
                      </span>{' '}
                      •{' '}
                      {s.rotg_enabled
                        ? `ROTG: Toleransi ${s.grace_minutes} mnt, +${formatRupiah(
                            s.penalty_per_interval
                          )}/${s.interval_minutes} mnt (maks ${formatRupiah(s.max_penalty)})`
                        : 'ROTG Nonaktif'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopyWaInvite(s)}
                      className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
                    >
                      {copiedId === s.id ? '✓ Tersalin ke WA!' : '📋 Copy Undangan WA'}
                    </button>
                    <Link
                      href={`/room/${s.room_slug}`}
                      target="_blank"
                      className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      Layar QR ↗
                    </Link>
                    <Link
                      href={`/dashboard/sessions/${s.id}`}
                      className="rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-slate-800"
                    >
                      Kokpit Rapat
                    </Link>
                    {canCreateSession && (
                      <button
                        type="button"
                        disabled={deletingId === s.id}
                        onClick={() => handleDeleteSession(s)}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>{deletingId === s.id ? '...' : 'Hapus'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
