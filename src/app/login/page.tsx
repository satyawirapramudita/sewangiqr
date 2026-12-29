'use client';

/**
 * @fileoverview Halaman Login 2FA (Password + Kode Email 4 Digit) & Registrasi Anggota (`/login`).
 * Mendukung login via Username atau Email + Password dilanjutkan verifikasi OTP 4 digit via email,
 * serta pendaftaran mandiri menggunakan Kode Undangan Tim dari Admin PSDM.
 */

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { KKN_DIVISIONS } from '@/lib/domain/types';

/**
 * Memastikan path redirect aman (hanya path internal diawali satu `/`, cegah Open Redirect).
 * @param raw - Nilai query parameter `redirect`.
 * @returns Path internal yang aman atau `/dashboard`.
 */
function sanitizeInternalRedirect(raw: string | null): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) {
    return '/dashboard';
  }
  return raw;
}

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = sanitizeInternalRedirect(searchParams.get('redirect'));

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Login Step 1 state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Login Step 2 (2FA Email OTP 4-Digit) state
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [otpMaskedEmail, setOtpMaskedEmail] = useState<string>('');
  const [otpCode, setOtpCode] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);

  // Register state
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [division, setDivision] = useState<string>(KKN_DIVISIONS[0]);
  const [inviteCode, setInviteCode] = useState('');
  const [regPassword, setRegPassword] = useState('');

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [resendCooldown]);

  /**
   * Tahap 1 Login: memverifikasi kredensial password lalu meminta kode OTP 4 digit ke email.
   * @param e - FormEvent submit.
   */
  async function handleLogin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const json = (await res.json()) as {
        success: boolean;
        data?: { requiresOtp?: boolean; challengeId?: string; maskedEmail?: string };
        error?: { message: string };
      };
      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message ?? 'Login gagal. Periksa kembali kredensial Anda.');
        return;
      }

      if (json.data?.requiresOtp && json.data.challengeId) {
        setOtpChallengeId(json.data.challengeId);
        setOtpMaskedEmail(json.data.maskedEmail ?? 'email akun Anda');
        setOtpCode('');
        setResendCooldown(60);
        setInfoMsg(`Kode verifikasi 4 digit telah dikirim ke ${json.data.maskedEmail ?? 'email Anda'}.`);
        return;
      }

      router.replace(redirectTarget);
      router.refresh();
    } catch {
      setErrorMsg('Gagal terhubung ke server. Periksa koneksi internet Anda.');
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Tahap 2 Login: memverifikasi kode 4 digit OTP dari email untuk mengaktifkan sesi login.
   * @param e - FormEvent submit.
   */
  async function handleVerifyOtp(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!otpChallengeId) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: otpChallengeId, code: otpCode.trim() }),
      });
      const json = (await res.json()) as {
        success: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message ?? 'Kode verifikasi salah atau kedaluwarsa.');
        return;
      }
      setInfoMsg('Verifikasi berhasil! Mengarahkan ke dashboard...');
      router.replace(redirectTarget);
      router.refresh();
    } catch {
      setErrorMsg('Gagal terhubung ke server saat verifikasi kode.');
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Meminta pengiriman ulang kode OTP 4 digit baru ke email.
   */
  async function handleResendOtp() {
    if (!otpChallengeId || resendCooldown > 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ challengeId: otpChallengeId }),
      });
      const json = (await res.json()) as { success: boolean; error?: { message: string } };
      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message ?? 'Gagal mengirim ulang kode.');
        return;
      }
      setResendCooldown(60);
      setOtpCode('');
      setInfoMsg(`Kode verifikasi 4 digit baru telah dikirim ke ${otpMaskedEmail}.`);
    } catch {
      setErrorMsg('Gagal terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  }

  /**
   * Mengirim registrasi akun baru ke POST `/api/auth/register`.
   * @param e - FormEvent submit.
   */
  async function handleRegister(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          username: username.trim().toLowerCase(),
          email: email.trim().toLowerCase(),
          division: division.trim() || KKN_DIVISIONS[0],
          inviteCode: inviteCode.trim(),
          password: regPassword,
        }),
      });
      const json = (await res.json()) as {
        success: boolean;
        error?: { message: string };
      };
      if (!res.ok || !json.success) {
        setErrorMsg(json.error?.message ?? 'Registrasi gagal. Periksa data dan Kode Tim.');
        return;
      }
      setInfoMsg('Akun berhasil dibuat! Mengarahkan ke halaman Anda...');
      router.replace(redirectTarget);
      router.refresh();
    } catch {
      setErrorMsg('Gagal terhubung ke server. Coba lagi beberapa saat.');
    } finally {
      setSubmitting(false);
    }
  }

  // Tampilan Tahap 2: Input Kode OTP 4 Digit dari Email
  if (mode === 'login' && otpChallengeId) {
    return (
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
        <button
          type="button"
          onClick={() => {
            setOtpChallengeId(null);
            setOtpCode('');
            setErrorMsg(null);
            setInfoMsg(null);
          }}
          className="text-xs font-semibold text-teal-600 hover:text-teal-700"
        >
          ← Kembali ke Login
        </button>

        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
          Verifikasi Email
        </h1>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Masukkan kode verifikasi <strong>4 digit</strong> yang telah dikirim ke{' '}
          <strong className="text-slate-800">{otpMaskedEmail}</strong> (berlaku 5 menit).
        </p>

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {errorMsg}
          </div>
        )}
        {infoMsg && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleVerifyOtp} className="mt-5 space-y-4">
          <div>
            <label htmlFor="otp-input" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Kode Verifikasi 4 Digit
            </label>
            <input
              id="otp-input"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={4}
              required
              autoFocus
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
              placeholder="••••"
              className="w-full rounded-xl border border-slate-300 px-4 py-3.5 text-center font-mono text-3xl font-extrabold tracking-[0.5em] text-slate-900 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || otpCode.length !== 4}
            className="w-full rounded-xl bg-slate-900 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting ? 'Memverifikasi...' : 'Verifikasi & Masuk'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-xs">
          <span className="text-slate-500">Tidak menerima email? Cek folder Spam.</span>
          <button
            type="button"
            disabled={submitting || resendCooldown > 0}
            onClick={handleResendOtp}
            className="font-bold text-teal-700 hover:underline disabled:text-slate-400 disabled:no-underline"
          >
            {resendCooldown > 0 ? `Kirim Ulang (${resendCooldown}s)` : 'Kirim Ulang Kode'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl sm:p-8">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <Link href="/" className="text-xs font-semibold text-teal-600 hover:text-teal-700">
            ← Kembali ke Beranda Publik
          </Link>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-slate-900">
            {mode === 'login' ? 'Masuk Akun KKN' : 'Daftar Anggota KKN'}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {redirectTarget.startsWith('/checkin')
              ? 'Masuk dulu untuk menyelesaikan scan presensi QR Anda.'
              : 'Dilengkapi verifikasi 4 digit ke email akun untuk keamanan login.'}
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="mb-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setErrorMsg(null);
          }}
          className={`rounded-lg py-2 text-sm font-semibold transition ${
            mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Masuk
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('register');
            setErrorMsg(null);
          }}
          className={`rounded-lg py-2 text-sm font-semibold transition ${
            mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          Daftar Kode Tim
        </button>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
        >
          {errorMsg}
        </div>
      )}
      {infoMsg && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
          {infoMsg}
        </div>
      )}

      {mode === 'login' ? (
        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label htmlFor="login-id" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Username atau Email
            </label>
            <input
              id="login-id"
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="misal: budi_psdm atau budi@gmail.com"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <div>
            <label htmlFor="login-pw" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Password
            </label>
            <input
              id="login-pw"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-3 text-sm focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-slate-900 py-3.5 text-sm font-bold text-white transition hover:bg-slate-800 disabled:opacity-60"
          >
            {submitting ? 'Mengirim Kode ke Email...' : 'Lanjut & Kirim Kode Verifikasi'}
          </button>
        </form>
      ) : (
        <form onSubmit={handleRegister} className="space-y-3.5">
          <div>
            <label htmlFor="reg-name" className="mb-1 block text-xs font-semibold text-slate-700">
              Nama Lengkap
            </label>
            <input
              id="reg-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Contoh: Siti Aisyah"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-user" className="mb-1 block text-xs font-semibold text-slate-700">
                Username
              </label>
              <input
                id="reg-user"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''))}
                placeholder="siti_aisyah"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="reg-div" className="mb-1 block text-xs font-semibold text-slate-700">
                Divisi
              </label>
              <select
                id="reg-div"
                required
                value={division}
                onChange={(e) => setDivision(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
              >
                {KKN_DIVISIONS.map((div) => (
                  <option key={div} value={div}>
                    {div}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="reg-email" className="mb-1 block text-xs font-semibold text-slate-700">
              Email Aktif (untuk menerima kode verifikasi login)
            </label>
            <input
              id="reg-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@gmail.com"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-pw" className="mb-1 block text-xs font-semibold text-slate-700">
              Password (min. 8 karakter)
            </label>
            <input
              id="reg-pw"
              type="password"
              required
              minLength={8}
              value={regPassword}
              onChange={(e) => setRegPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="reg-invite" className="mb-1 block text-xs font-semibold text-slate-700">
              Kode Undangan Tim KKN (dari PSDM)
            </label>
            <input
              id="reg-invite"
              type="text"
              required
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value)}
              placeholder="Minta ke Admin PSDM"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-teal-600 py-3.5 text-sm font-bold text-white transition hover:bg-teal-500 disabled:opacity-60"
          >
            {submitting ? 'Mendaftarkan Akun...' : 'Buat Akun & Masuk'}
          </button>
        </form>
      )}
    </div>
  );
}

/**
 * Wrapper halaman Login dengan Suspense boundary untuk `useSearchParams()`.
 * @returns Halaman Login terpusat.
 */
export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-10">
      <Suspense
        fallback={
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Memuat halaman masuk...
          </div>
        }
      >
        <LoginFormContent />
      </Suspense>
    </main>
  );
}
