'use client';

/**
 * @fileoverview Halaman Edit Akun Pribadi (`/dashboard/profile`) — Tersedia untuk semua peran
 * (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`). Pengguna dapat memperbarui nama, username, email aktif,
 * divisi, serta mengganti password dengan verifikasi password lama.
 */

import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { SkeletonBlock } from '@/components/OceanSkeleton';
import { KKN_DIVISIONS, type ProfileRow } from '@/lib/domain/types';
import { getRoleBadge } from '@/lib/ui/formatters';

/**
 * Halaman Pengaturan & Edit Akun Pribadi.
 * @returns Formulir edit profil pribadi dan ganti password.
 */
export default function AccountProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [division, setDivision] = useState<string>(KKN_DIVISIONS[0]);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  useEffect(() => {
    let mounted = true;
    async function loadProfile() {
      try {
        const res = await fetch('/api/account/profile', { cache: 'no-store' });
        const json = (await res.json()) as {
          success: boolean;
          data?: ProfileRow;
          error?: { message: string };
        };
        if (!mounted) return;
        if (res.ok && json.success && json.data) {
          const p = json.data;
          setProfile(p);
          setFullName(p.full_name);
          setUsername(p.username);
          setEmail(p.email);
          setDivision(p.division);
        } else {
          setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal memuat profil akun.' });
        }
      } catch {
        if (mounted) setBanner({ tone: 'err', text: 'Gagal terhubung ke server.' });
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void loadProfile();
    return () => {
      mounted = false;
    };
  }, []);

  /**
   * Menyimpan perubahan profil pribadi ke PATCH `/api/account/profile`.
   * @param e - FormEvent submit.
   */
  async function handleSave(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSaving(true);
    setBanner(null);
    try {
      const res = await fetch('/api/account/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          division: division.trim(),
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: ProfileRow;
        error?: { message: string };
      };
      if (!res.ok || !json.success || !json.data) {
        setBanner({ tone: 'err', text: json.error?.message ?? 'Gagal menyimpan perubahan akun.' });
        return;
      }
      setProfile(json.data);
      setCurrentPassword('');
      setNewPassword('');
      setBanner({ tone: 'ok', text: 'Perubahan akun Anda berhasil disimpan!' });
      router.refresh();
    } catch {
      setBanner({ tone: 'err', text: 'Gagal terhubung ke server.' });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl space-y-5" aria-busy="true">
        <div>
          <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#F4F9FC] sm:text-2xl">
            Edit Akun Saya
          </h1>
          <p className="text-xs text-[#A5BCC8]">
            Perbarui identitas akun, email aktif untuk kode verifikasi 2FA, divisi, atau kata sandi
            Anda.
          </p>
        </div>
        <div className="ocean-card-0 space-y-4 rounded-3xl p-5 sm:p-6">
          <SkeletonBlock className="h-10 w-full rounded-xl" />
          <div className="grid gap-4 sm:grid-cols-2">
            <SkeletonBlock className="h-10 w-full rounded-xl" />
            <SkeletonBlock className="h-10 w-full rounded-xl" />
          </div>
          <SkeletonBlock className="h-10 w-full rounded-xl" />
          <SkeletonBlock className="h-24 w-full rounded-2xl" />
        </div>
      </div>
    );
  }

  const roleBadge = profile ? getRoleBadge(profile.role) : null;
  const divisionOptions = KKN_DIVISIONS.includes(division as (typeof KKN_DIVISIONS)[number])
    ? [...KKN_DIVISIONS]
    : [division, ...KKN_DIVISIONS];

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-extrabold tracking-[-0.02em] text-[#F4F9FC] sm:text-2xl">Edit Akun Saya</h1>
          <p className="text-xs text-[#A5BCC8]">
            Perbarui identitas akun, email aktif untuk kode verifikasi 2FA, divisi, atau kata sandi
            Anda.
          </p>
        </div>
        {roleBadge && (
          <span
            className={`rounded-full border px-3 py-1 text-xs font-bold ${roleBadge.className}`}
          >
            Peran: {roleBadge.label}
          </span>
        )}
      </div>

      {banner && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-semibold ${
            banner.tone === 'ok'
              ? 'border-[#226650] bg-[#133A2E] text-[#6EE7B7]'
              : 'border-[#7A2E3F] bg-[#3D1822] text-[#FDA4AF]'
          }`}
        >
          {banner.text}
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="ocean-card-0 space-y-5 rounded-3xl p-5 sm:p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="prof-name" className="mb-1 block text-xs font-semibold text-[#A5BCC8]">
              Nama Lengkap
            </label>
            <input
              id="prof-name"
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="ocean-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-user" className="mb-1 block text-xs font-semibold text-[#A5BCC8]">
              Username
            </label>
            <input
              id="prof-user"
              type="text"
              required
              value={username}
              onChange={(e) =>
                setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))
              }
              className="ocean-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-div" className="mb-1 block text-xs font-semibold text-[#A5BCC8]">
              Divisi
            </label>
            <select
              id="prof-div"
              required
              value={division}
              onChange={(e) => setDivision(e.target.value)}
              className="ocean-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            >
              {divisionOptions.map((div) => (
                <option key={div} value={div}>
                  {div}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="prof-email" className="mb-1 block text-xs font-semibold text-[#A5BCC8]">
              Email Aktif (tujuan pengiriman kode OTP 4 digit saat login)
            </label>
            <input
              id="prof-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="ocean-input w-full rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        {/* Optional Password Change */}
        <div className="ocean-card-1 space-y-3 rounded-2xl p-4">
          <p className="text-xs font-bold text-[#F4F9FC]">
            Ganti Password (Opsional — kosongkan jika tidak ingin mengubah)
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prof-cur-pw"
                className="mb-1 block text-[11px] font-semibold text-[#A5BCC8]"
              >
                Password Saat Ini
              </label>
              <input
                id="prof-cur-pw"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Wajib jika ganti password"
                className="ocean-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="prof-new-pw"
                className="mb-1 block text-[11px] font-semibold text-[#A5BCC8]"
              >
                Password Baru (min. 8 karakter)
              </label>
              <input
                id="prof-new-pw"
                type="password"
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="ocean-input w-full rounded-xl px-3 py-2 text-xs"
              />
            </div>
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="ocean-btn-primary rounded-2xl px-5 py-2.5 text-xs font-bold transition disabled:opacity-60"
          >
            {saving ? 'Menyimpan...' : 'Simpan Perubahan Akun'}
          </button>
        </div>
      </form>
    </div>
  );
}
