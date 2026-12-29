'use client';

/**
 * @fileoverview Konsol Admin Divisi PSDM (`/dashboard/admin`).
 * Mengelola akun anggota & penetapan peran (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`),
 * rotasi Kode Undangan Tim, aturan default fallback ROTG, serta Global Re-Sync Google Sheets.
 */

import { Pencil, Trash2, X } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { SafeOrgSettingsData } from '@/app/api/admin/settings/route';
import { KKN_DIVISIONS, type ProfileRow, type UserRole } from '@/lib/domain/types';

/**
 * Halaman Konsol Administrasi Divisi PSDM.
 * @returns Panel manajemen anggota, pengaturan organisasi, dan outbox Google Sheets.
 */
export default function AdminPsdmConsolePage() {
  const [members, setMembers] = useState<ProfileRow[]>([]);
  const [settings, setSettings] = useState<SafeOrgSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // New Member form
  const [newFullName, setNewFullName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newDivision, setNewDivision] = useState<string>(KKN_DIVISIONS[0]);
  const [newRole, setNewRole] = useState<UserRole>('MEMBER');
  const [newPassword, setNewPassword] = useState('');

  // Edit Member modal state
  const [editingMember, setEditingMember] = useState<ProfileRow | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDivision, setEditDivision] = useState<string>(KKN_DIVISIONS[0]);
  const [editRole, setEditRole] = useState<UserRole>('MEMBER');
  const [editIsActive, setEditIsActive] = useState(true);
  const [editNewPassword, setEditNewPassword] = useState('');

  // Settings form
  const [teamName, setTeamName] = useState('Tim KKN');
  const [inviteEnabled, setInviteEnabled] = useState(true);
  const [newInviteCode, setNewInviteCode] = useState('');
  const [defaultRotgEnabled, setDefaultRotgEnabled] = useState(true);
  const [defaultGrace, setDefaultGrace] = useState(15);
  const [defaultInterval, setDefaultInterval] = useState(5);
  const [defaultPenalty, setDefaultPenalty] = useState(5000);
  const [defaultMax, setDefaultMax] = useState(20000);

  const loadAdminData = useCallback(async () => {
    try {
      const [mRes, sRes] = await Promise.all([
        fetch('/api/admin/members', { cache: 'no-store' }),
        fetch('/api/admin/settings', { cache: 'no-store' }),
      ]);
      if (mRes.status === 403 || sRes.status === 403) {
        setForbidden(true);
        return;
      }
      const mJson = (await mRes.json()) as { success: boolean; data?: ProfileRow[] };
      const sJson = (await sRes.json()) as { success: boolean; data?: SafeOrgSettingsData };
      if (mRes.ok && mJson.success && mJson.data) setMembers(mJson.data);
      if (sRes.ok && sJson.success && sJson.data) {
        const s = sJson.data;
        setSettings(s);
        setTeamName(s.teamName);
        setInviteEnabled(s.inviteEnabled);
        setDefaultRotgEnabled(s.defaultRotgEnabled);
        setDefaultGrace(s.defaultGraceMinutes);
        setDefaultInterval(s.defaultIntervalMinutes);
        setDefaultPenalty(s.defaultPenaltyPerInterval);
        setDefaultMax(s.defaultMaxPenalty);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  /**
   * Membuat akun anggota baru oleh Admin PSDM.
   * @param e - FormEvent submit.
   */
  async function handleAddMember(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: newFullName.trim(),
          username: newUsername.trim().toLowerCase(),
          email: newEmail.trim().toLowerCase(),
          division: newDivision.trim() || 'Umum',
          role: newRole,
          password: newPassword,
        }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menambah anggota.' });
        return;
      }
      setNewFullName('');
      setNewUsername('');
      setNewEmail('');
      setNewPassword('');
      setBanner({ tone: 'ok', text: 'Akun anggota baru berhasil ditambahkan.' });
      await loadAdminData();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Mengubah peran atau status aktif anggota.
   * @param userId - UUID anggota.
   * @param patch - Bidang yang diubah.
   */
  async function handleUpdateMember(
    userId: string,
    patch: { role?: UserRole; isActive?: boolean }
  ) {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/members', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId, ...patch }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal memperbarui anggota.' });
        return;
      }
      setBanner({ tone: 'ok', text: 'Data anggota berhasil diperbarui.' });
      await loadAdminData();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Membuka modal edit untuk mengubah seluruh detail akun anggota.
   * @param member - Baris profil anggota terpilih.
   */
  function openEditModal(member: ProfileRow) {
    setEditingMember(member);
    setEditFullName(member.full_name);
    setEditUsername(member.username);
    setEditEmail(member.email);
    setEditDivision(member.division);
    setEditRole(member.role);
    setEditIsActive(member.is_active);
    setEditNewPassword('');
    setBanner(null);
  }

  /**
   * Menyimpan seluruh perubahan detail akun anggota dari modal Edit PSDM.
   * @param e - FormEvent submit.
   */
  async function handleSaveEditedMember(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!editingMember) return;
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/members', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: editingMember.id,
          fullName: editFullName.trim(),
          username: editUsername.trim().toLowerCase(),
          email: editEmail.trim().toLowerCase(),
          division: editDivision.trim(),
          role: editRole,
          isActive: editIsActive,
          newPassword: editNewPassword || undefined,
        }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal memperbarui akun.' });
        return;
      }
      setEditingMember(null);
      setBanner({ tone: 'ok', text: `Akun ${editFullName.trim()} berhasil diperbarui.` });
      await loadAdminData();
    } catch {
      setBanner({ tone: 'err', text: 'Gagal terhubung ke server.' });
    } finally {
      setBusy(false);
    }
  }

  /**
   * Menghapus akun anggota secara permanen setelah konfirmasi Admin PSDM.
   * @param member - Baris profil anggota yang akan dihapus.
   */
  async function handleDeleteMember(member: ProfileRow) {
    const confirmed = window.confirm(
      `Hapus akun "${member.full_name}" (@${member.username}) secara permanen?\n\nRiwayat presensi milik akun ini akan ikut terhapus dan tindakan tidak dapat dibatalkan.`
    );
    if (!confirmed) return;

    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/members', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: member.id }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menghapus akun.' });
        return;
      }
      setBanner({ tone: 'ok', text: `Akun ${member.full_name} berhasil dihapus.` });
      await loadAdminData();
    } catch {
      setBanner({ tone: 'err', text: 'Gagal terhubung ke server saat menghapus akun.' });
    } finally {
      setBusy(false);
    }
  }

  /**
   * Menyimpan pengaturan default ROTG dan/atau memutar Kode Undangan Tim.
   * @param e - FormEvent submit.
   */
  async function handleSaveSettings(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          teamName: teamName.trim(),
          inviteEnabled,
          newInviteCode: newInviteCode.trim() || undefined,
          defaultRotgEnabled,
          defaultGraceMinutes: defaultGrace,
          defaultIntervalMinutes: defaultInterval,
          defaultPenaltyPerInterval: defaultPenalty,
          defaultMaxPenalty: defaultMax,
        }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menyimpan pengaturan.' });
        return;
      }
      setNewInviteCode('');
      setBanner({ tone: 'ok', text: 'Pengaturan organisasi & default ROTG tersimpan.' });
      await loadAdminData();
    } finally {
      setBusy(false);
    }
  }

  /**
   * Memicu global re-sync antrean Outbox Google Sheets untuk seluruh sesi.
   */
  async function handleGlobalResync() {
    setBusy(true);
    setBanner(null);
    try {
      const res = await fetch('/api/attendance/resync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { processed: number; succeeded: number; failed: number };
        error?: { message: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menjalankan global re-sync.' });
        return;
      }
      setBanner({
        tone: 'ok',
        text: `Global Outbox selesai: ${json.data.succeeded} berhasil, ${json.data.failed} gagal dari ${json.data.processed} catatan.`,
      });
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <div className="p-10 text-center text-xs text-slate-400">Memuat konsol Admin PSDM...</div>;
  }

  if (forbidden) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm font-bold text-rose-800">Akses Ditolak (Khusus Admin Divisi PSDM)</p>
        <p className="mt-1 text-xs text-rose-700">
          Halaman ini hanya dapat diakses oleh pengguna dengan peran ADMIN_PSDM.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">Konsol Admin PSDM</h1>
          <p className="text-xs text-slate-500">
            Kelola akun &amp; peran (Anggota / Bendahara / PSDM), Kode Undangan Tim, Default ROTG,
            dan Outbox Google Sheets.
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={handleGlobalResync}
          className="rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          ↻ Global Re-Sync Google Sheets
        </button>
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

      {/* Organization Settings + Default ROTG */}
      <form
        onSubmit={handleSaveSettings}
        className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-slate-900">
            Pengaturan Tim, Kode Undangan &amp; Default ROTG
          </h2>
          {settings && (
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                settings.googleSheetsConfigured
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              G-Sheets: {settings.googleSheetsConfigured ? `Aktif (${settings.googleSpreadsheetTab})` : 'Belum Dikonfigurasi (.env)'}
            </span>
          )}
        </div>

        <div className="grid gap-3.5 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Tim KKN</label>
            <input
              type="text"
              required
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Putar Kode Undangan Tim Baru (Opsional)
            </label>
            <input
              type="text"
              value={newInviteCode}
              onChange={(e) => setNewInviteCode(e.target.value)}
              placeholder={settings?.hasInviteCodeConfigured ? 'Sudah diatur (isi untuk ganti)' : 'Buat kode minimal 4 karakter'}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-xs"
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <span className="text-xs font-semibold text-slate-700">Izinkan Daftar via Kode Tim</span>
            <input
              type="checkbox"
              checked={inviteEnabled}
              onChange={(e) => setInviteEnabled(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-3.5 sm:grid-cols-5">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <input
              type="checkbox"
              checked={defaultRotgEnabled}
              onChange={(e) => setDefaultRotgEnabled(e.target.checked)}
              className="h-4 w-4 accent-indigo-600"
            />
            Default ROTG ON
          </label>
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">Toleransi (mnt)</label>
            <input
              type="number"
              min={0}
              value={defaultGrace}
              onChange={(e) => setDefaultGrace(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">Interval (mnt)</label>
            <input
              type="number"
              min={1}
              value={defaultInterval}
              onChange={(e) => setDefaultInterval(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">Denda/Interval (Rp)</label>
            <input
              type="number"
              min={0}
              step={1000}
              value={defaultPenalty}
              onChange={(e) => setDefaultPenalty(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-slate-600">Maksimal (Rp)</label>
            <input
              type="number"
              min={0}
              step={1000}
              value={defaultMax}
              onChange={(e) => setDefaultMax(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Simpan Pengaturan
          </button>
        </div>
      </form>

      {/* Add New Member Form */}
      <form
        onSubmit={handleAddMember}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <h2 className="text-sm font-extrabold text-slate-900">Tambah Akun Anggota Langsung</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <input
            type="text"
            required
            value={newFullName}
            onChange={(e) => setNewFullName(e.target.value)}
            placeholder="Nama Lengkap"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="text"
            required
            value={newUsername}
            onChange={(e) => setNewUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
            placeholder="username"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <input
            type="email"
            required
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder="email@kkn.id"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
          <select
            required
            value={newDivision}
            onChange={(e) => setNewDivision(e.target.value)}
            aria-label="Pilih Divisi"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            {KKN_DIVISIONS.map((div) => (
              <option key={div} value={div}>
                Divisi: {div}
              </option>
            ))}
          </select>
          <select
            value={newRole}
            onChange={(e) => setNewRole(e.target.value as UserRole)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="MEMBER">Anggota (MEMBER)</option>
            <option value="BENDAHARA">Bendahara (BENDAHARA)</option>
            <option value="ADMIN_PSDM">Admin PSDM (ADMIN_PSDM)</option>
          </select>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="Password awal (min 8 karakter)"
            className="rounded-xl border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-500 disabled:opacity-50"
          >
            + Tambahkan Anggota
          </button>
        </div>
      </form>

      {/* Member Roster Table */}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4">
          <h2 className="text-sm font-extrabold text-slate-900">
            Daftar Akun Anggota Tim ({members.length})
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-[11px] uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Nama &amp; Email</th>
                <th className="px-4 py-3">Divisi</th>
                <th className="px-4 py-3">Peran (RBAC)</th>
                <th className="px-4 py-3 text-center">Status Akun</th>
                <th className="px-4 py-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {members.map((m) => (
                <tr key={m.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-bold text-slate-900">{m.full_name}</p>
                    <p className="text-[11px] text-slate-500">
                      @{m.username} • {m.email}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-700">{m.division}</td>
                  <td className="px-4 py-3">
                    <select
                      value={m.role}
                      disabled={busy}
                      onChange={(e) => handleUpdateMember(m.id, { role: e.target.value as UserRole })}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold"
                    >
                      <option value="MEMBER">Anggota (MEMBER)</option>
                      <option value="BENDAHARA">Bendahara (BENDAHARA)</option>
                      <option value="ADMIN_PSDM">Admin PSDM (ADMIN_PSDM)</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-center">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleUpdateMember(m.id, { isActive: !m.is_active })}
                      className={`rounded-full px-3 py-1 text-[10px] font-bold ${
                        m.is_active
                          ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                          : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                      }`}
                    >
                      {m.is_active ? 'Aktif' : 'Nonaktif'}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditModal(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-50"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleDeleteMember(m)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-bold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Edit Member Modal */}
      {editingMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Edit Akun ${editingMember.full_name}`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSaveEditedMember}
            className="w-full max-w-lg space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-slate-900">Edit Akun Anggota</h3>
                <p className="text-xs text-slate-500">@{editingMember.username}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label="Tutup modal edit"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">Nama Lengkap</label>
                <input
                  type="text"
                  required
                  value={editFullName}
                  onChange={(e) => setEditFullName(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Username</label>
                <input
                  type="text"
                  required
                  value={editUsername}
                  onChange={(e) =>
                    setEditUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
                  }
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Divisi</label>
                <select
                  required
                  value={editDivision}
                  onChange={(e) => setEditDivision(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  {(!KKN_DIVISIONS.includes(editDivision as (typeof KKN_DIVISIONS)[number])
                    ? [editDivision, ...KKN_DIVISIONS]
                    : [...KKN_DIVISIONS]
                  ).map((div) => (
                    <option key={div} value={div}>
                      {div}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Email Aktif (tujuan OTP 2FA)
                </label>
                <input
                  type="email"
                  required
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">Peran (RBAC)</label>
                <select
                  value={editRole}
                  onChange={(e) => setEditRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="MEMBER">Anggota (MEMBER)</option>
                  <option value="BENDAHARA">Bendahara (BENDAHARA)</option>
                  <option value="ADMIN_PSDM">Admin PSDM (ADMIN_PSDM)</option>
                </select>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <span className="text-xs font-semibold text-slate-700">Status Akun Aktif</span>
                <input
                  type="checkbox"
                  checked={editIsActive}
                  onChange={(e) => setEditIsActive(e.target.checked)}
                  className="h-4 w-4 accent-teal-600"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Reset Password Baru (Opsional — kosongkan jika tidak ganti)
                </label>
                <input
                  type="password"
                  minLength={8}
                  value={editNewPassword}
                  onChange={(e) => setEditNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
