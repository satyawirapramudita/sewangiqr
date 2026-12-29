/**
 * @fileoverview Modul kriptografi OTP 4-Digit (CSPRNG + HMAC-SHA256 + timingSafeEqual)
 * dan pengirim email verifikasi login melalui Gmail SMTP App Password (`nodemailer`).
 */

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import nodemailer from 'nodemailer';
import { getSmtpEnvOrNull } from './env';
import { logger } from './logger';

export const OTP_EXPIRY_MINUTES = 5;
export const OTP_MAX_ATTEMPTS = 5;

/**
 * Menghasilkan kode verifikasi numerik 4 digit menggunakan CSPRNG (`crypto.randomInt`).
 * @returns String 4 digit (`0000`–`9999`).
 */
export function generateFourDigitOtp(): string {
  return String(randomInt(0, 10_000)).padStart(4, '0');
}

/**
 * Menghitung hash HMAC-SHA256 dari `(challengeId, code)` memakai pepper server.
 * @param challengeId - UUID challenge OTP.
 * @param code - Kode 4 digit mentah.
 * @param masterPepper - Kunci pepper dari environment variable.
 * @returns Hash hex 64 karakter.
 */
export function hashOtpCode(challengeId: string, code: string, masterPepper: string): string {
  if (!masterPepper || masterPepper.length < 16) {
    throw new Error('APP_QR_MASTER_PEPPER tidak valid untuk hashing OTP.');
  }
  return createHmac('sha256', masterPepper).update(`login-otp:${challengeId}:${code}`).digest('hex');
}

/**
 * Memverifikasi kode OTP 4 digit secara constant-time (`crypto.timingSafeEqual`).
 * @param challengeId - UUID challenge OTP.
 * @param code - Kode 4 digit input pengguna.
 * @param expectedHash - Hash tersimpan di database.
 * @param masterPepper - Kunci pepper server.
 * @returns `true` jika cocok persis.
 */
export function verifyOtpHash(
  challengeId: string,
  code: string,
  expectedHash: string,
  masterPepper: string
): boolean {
  if (!/^[0-9]{4}$/.test(code) || !/^[a-f0-9]{64}$/i.test(expectedHash)) {
    return false;
  }
  const actualHash = hashOtpCode(challengeId, code, masterPepper);
  const actualBuf = Buffer.from(actualHash, 'hex');
  const expectedBuf = Buffer.from(expectedHash.toLowerCase(), 'hex');
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Menyamarkan alamat email untuk ditampilkan aman di layar verifikasi OTP (misal `sa***@gmail.com`).
 * @param email - Alamat email asli.
 * @returns Email tersamarkan.
 */
export function maskEmailAddress(email: string): string {
  const [local, domain] = email.split('@');
  if (!local || !domain) return '***';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}***@${domain}`;
}

/**
 * Mengirimkan kode verifikasi login 4 digit ke email anggota melalui Gmail SMTP App Password.
 * @param params - Tujuan email, nama penerima, dan kode 4 digit.
 * @throws {Error} Jika `SMTP_USER` / `SMTP_PASS` belum diatur atau pengiriman SMTP gagal.
 */
export async function sendLoginOtpEmail(params: {
  toEmail: string;
  fullName: string;
  code: string;
}): Promise<void> {
  const smtp = getSmtpEnvOrNull();
  if (!smtp) {
    throw new Error(
      'Konfigurasi email OTP (SMTP_USER & SMTP_PASS) belum diatur di environment server.'
    );
  }

  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; background: #f8fafc; border-radius: 16px;">
      <div style="background: #0f172a; color: #ffffff; padding: 20px 24px; border-radius: 12px 12px 0 0;">
        <h2 style="margin: 0; font-size: 18px; color: #2dd4bf;">Sewangi QR</h2>
        <p style="margin: 4px 0 0; font-size: 12px; color: #94a3b8;">Kode Verifikasi Login Akun KKN</p>
      </div>
      <div style="background: #ffffff; padding: 24px; border-radius: 0 0 12px 12px; border: 1px solid #e2e8f0; border-top: none;">
        <p style="margin: 0 0 12px; font-size: 14px; color: #334155;">Halo <strong>${params.fullName}</strong>,</p>
        <p style="margin: 0 0 20px; font-size: 13px; color: #475569; line-height: 1.5;">
          Gunakan kode verifikasi 4 digit berikut untuk menyelesaikan login ke akun Sewangi QR Anda:
        </p>
        <div style="text-align: center; background: #f1f5f9; border: 1px dashed #94a3b8; border-radius: 12px; padding: 18px; margin-bottom: 20px;">
          <span style="font-family: monospace; font-size: 36px; font-weight: 800; letter-spacing: 12px; color: #0f172a;">${params.code}</span>
        </div>
        <p style="margin: 0; font-size: 12px; color: #64748b; line-height: 1.5;">
          Kode berlaku selama <strong>${OTP_EXPIRY_MINUTES} menit</strong> dan hanya dapat digunakan sekali.
          Jangan bagikan kode ini kepada siapa pun. Jika Anda tidak merasa mencoba login, abaikan email ini.
        </p>
      </div>
    </div>
  `;

  try {
    await transporter.sendMail({
      from: `"${smtp.fromName}" <${smtp.user}>`,
      to: params.toEmail,
      subject: `[Sewangi QR] Kode Verifikasi Login Anda: ${params.code}`,
      text: `Halo ${params.fullName},\n\nKode verifikasi login Sewangi QR Anda adalah: ${params.code}\nBerlaku selama ${OTP_EXPIRY_MINUTES} menit. Jangan bagikan kode ini kepada siapa pun.`,
      html: htmlBody,
    });
  } catch (err) {
    logger.error('SMTP_SEND_OTP_FAILED', {
      toEmail: maskEmailAddress(params.toEmail),
      error: err instanceof Error ? err : new Error(String(err)),
    });
    throw new Error('Gagal mengirim email kode verifikasi. Periksa konfigurasi Gmail App Password.');
  }
}
