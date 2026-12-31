/**
 * @fileoverview Skema validasi dan sanitasi input server-side berbasis Zod v4
 * untuk mitigasi OWASP Top 10 (XSS, Injection, Parameter Tampering).
 */

import { z } from 'zod';

/**
 * Membersihkan karakter kontrol ASCII dan tag HTML (`<`, `>`) dari teks input bebas.
 *
 * @param raw - String input mentah.
 * @returns String bersih hasil sanitasi.
 */
export function sanitizePlainText(raw: string): string {
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').replace(/[<>]/g, '').trim();
}

const sanitizedText = (min: number, max: number, label: string) =>
  z
    .string({ error: `${label} wajib diisi.` })
    .transform(sanitizePlainText)
    .pipe(
      z
        .string()
        .min(min, `${label} minimal ${min} karakter.`)
        .max(max, `${label} maksimal ${max} karakter.`)
    );

export const loginSchema = z.object({
  identifier: sanitizedText(3, 120, 'Email atau Username'),
  password: z
    .string({ error: 'Kata sandi wajib diisi.' })
    .min(8, 'Kata sandi minimal 8 karakter.')
    .max(128, 'Kata sandi terlalu panjang.'),
});

export const verifyLoginOtpSchema = z.object({
  challengeId: z.string().uuid('ID verifikasi OTP tidak valid.'),
  code: z
    .string({ error: 'Kode verifikasi 4 digit wajib diisi.' })
    .trim()
    .regex(/^[0-9]{4}$/, 'Kode verifikasi harus berupa 4 digit angka.'),
});

export const resendLoginOtpSchema = z.object({
  challengeId: z.string().uuid('ID verifikasi OTP tidak valid.'),
});

export const registerMemberSchema = z.object({
  fullName: sanitizedText(2, 120, 'Nama lengkap'),
  username: z
    .string({ error: 'Username wajib diisi.' })
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,32}$/, 'Username hanya boleh huruf kecil, angka, titik, _, atau - (3-32).'),
  email: z
    .string({ error: 'Email wajib diisi.' })
    .trim()
    .toLowerCase()
    .email('Format email tidak valid.')
    .max(160),
  division: sanitizedText(2, 60, 'Divisi'),
  password: z.string({ error: 'Kata sandi wajib diisi.' }).min(8).max(128),
  inviteCode: sanitizedText(4, 64, 'Kode Undangan Tim KKN'),
});

export const roomCodeParamSchema = z
  .string()
  .trim()
  .min(4, 'Kode atau slug room minimal 4 karakter.')
  .max(80)
  .regex(/^[a-zA-Z0-9-]+$/, 'Kode presensi hanya boleh huruf, angka, atau tanda hubung.');

export const rotgConfigInputSchema = z
  .object({
    enabled: z.boolean().optional(),
    graceMinutes: z.number().int().min(0).max(120).optional(),
    intervalMinutes: z.number().int().min(1).max(60).optional(),
    penaltyPerInterval: z.number().int().min(0).max(500000).optional(),
    maxPenalty: z.number().int().min(0).max(1000000).optional(),
  })
  .optional();

export const createSessionSchema = z.object({
  title: sanitizedText(3, 160, 'Nama sesi presensi'),
  description: z
    .string()
    .transform(sanitizePlainText)
    .pipe(z.string().max(400))
    .optional()
    .nullable(),
  divisionScope: sanitizedText(2, 80, 'Divisi / Lingkup Rapat').default('UMUM'),
  scheduledStartAt: z
    .string({ error: 'Waktu jadwal rapat wajib diisi.' })
    .refine((v) => Number.isFinite(new Date(v).getTime()), 'Format waktu jadwal tidak valid.'),
  customRoomCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{4}$/, 'Kode presensi kustom wajib 4 karakter.')
    .optional()
    .or(z.literal('')),
  codeLength: z.number().int().min(4).max(4).default(4),
  useDefaultRotg: z.boolean().default(true),
  rotgConfig: rotgConfigInputSchema,
});

export const sessionLifecycleSchema = z.object({
  action: z.enum([
    'OPEN_EARLY_CHECKIN',
    'START_MEETING',
    'RESET_ACTUAL_START',
    'CLOSE_SESSION',
  ]),
});

export const qrCheckinSchema = z.object({
  sessionId: z.string().uuid('ID sesi tidak valid.'),
  slot: z.coerce.number().int().positive('Slot waktu QR tidak valid.'),
  signature: z.string().trim().regex(/^[a-fA-F0-9]{64}$/, 'Tanda tangan QR tidak valid.'),
});

export const manualAttendanceStatusSchema = z.object({
  sessionId: z.string().uuid('ID sesi tidak valid.'),
  userId: z.string().uuid('ID anggota tidak valid.'),
  attendanceStatus: z.enum(['IZIN', 'ALPHA']),
  izinType: z.enum(['IZIN_JAUH_HARI', 'IZIN_MENDADAK']).optional().nullable(),
  notes: z
    .string()
    .transform(sanitizePlainText)
    .pipe(z.string().max(400))
    .optional()
    .nullable(),
});

export const duesPaymentToggleSchema = z.object({
  userId: z.string().uuid('ID anggota tidak valid.'),
  periodMonth: z
    .string()
    .regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/, 'Format periode bulan wajib YYYY-MM.'),
  isPaid: z.boolean(),
});

export const resyncOutboxSchema = z.object({
  sessionId: z.string().uuid('ID sesi tidak valid.').optional(),
});

export const monthlyReportQuerySchema = z.object({
  month: z
    .string()
    .regex(/^[0-9]{4}-(0[1-9]|1[0-2])$/, 'Format bulan wajib YYYY-MM.')
    .optional(),
});

export const adminCreateMemberSchema = z.object({
  fullName: sanitizedText(2, 120, 'Nama lengkap'),
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9_.-]{3,32}$/),
  email: z.string().trim().toLowerCase().email().max(160),
  division: sanitizedText(2, 60, 'Divisi'),
  role: z.enum(['ADMIN_PSDM', 'BENDAHARA', 'MEMBER']).default('MEMBER'),
  password: z.string().min(8).max(128),
});

export const adminUpdateMemberSchema = z.object({
  userId: z.string().uuid('ID anggota tidak valid.'),
  fullName: sanitizedText(2, 120, 'Nama lengkap').optional(),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,32}$/, 'Username hanya boleh huruf kecil, angka, titik, _, atau - (3-32).')
    .optional(),
  email: z.string().trim().toLowerCase().email('Format email tidak valid.').max(160).optional(),
  role: z.enum(['ADMIN_PSDM', 'BENDAHARA', 'MEMBER']).optional(),
  division: sanitizedText(2, 60, 'Divisi').optional(),
  isActive: z.boolean().optional(),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(128).optional().or(z.literal('')),
});

export const selfUpdateProfileSchema = z.object({
  fullName: sanitizedText(2, 120, 'Nama lengkap'),
  username: z
    .string({ error: 'Username wajib diisi.' })
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9_.-]{3,32}$/, 'Username hanya boleh huruf kecil, angka, titik, _, atau - (3-32).'),
  email: z.string({ error: 'Email wajib diisi.' }).trim().toLowerCase().email('Format email tidak valid.').max(160),
  division: sanitizedText(2, 60, 'Divisi'),
  currentPassword: z.string().max(128).optional().or(z.literal('')),
  newPassword: z.string().min(8, 'Kata sandi baru minimal 8 karakter.').max(128).optional().or(z.literal('')),
});

export const adminDeleteMemberSchema = z.object({
  userId: z.string().uuid('ID anggota tidak valid.'),
});

export const adminOrgSettingsSchema = z.object({
  teamName: sanitizedText(2, 100, 'Nama Tim KKN'),
  inviteEnabled: z.boolean(),
  newInviteCode: z.string().trim().min(4).max(64).optional().or(z.literal('')),
  defaultRotgEnabled: z.boolean(),
  defaultGraceMinutes: z.number().int().min(0).max(120),
  defaultIntervalMinutes: z.number().int().min(1).max(60),
  defaultPenaltyPerInterval: z.number().int().min(0).max(500000),
  defaultMaxPenalty: z.number().int().min(0).max(1000000),
});

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string({ error: 'Endpoint push wajib diisi.' })
    .trim()
    .url('Format endpoint push tidak valid.')
    .refine((v) => v.startsWith('https://'), 'Endpoint push wajib menggunakan HTTPS.'),
  keys: z.object({
    p256dh: z.string({ error: 'Kunci p256dh wajib diisi.' }).trim().min(16).max(512),
    auth: z.string({ error: 'Kunci auth wajib diisi.' }).trim().min(8).max(256),
  }),
});

export const pushUnsubscribeSchema = z.object({
  endpoint: z
    .string({ error: 'Endpoint push wajib diisi.' })
    .trim()
    .url('Format endpoint push tidak valid.'),
});
