/**
 * @fileoverview Validator Environment Variables (.env) khusus server — nol hardcoded secret.
 */

export interface PublicSupabaseEnv {
  supabaseUrl: string;
  supabasePublishableKey: string;
  appBaseUrl: string;
}

export interface ServerSecretsEnv extends PublicSupabaseEnv {
  supabaseServiceRoleKey: string;
  qrMasterPepper: string;
  initialPsdmSetupToken: string | null;
}

export interface GoogleSheetsEnv {
  spreadsheetId: string;
  tabName: string;
  serviceAccountEmail: string;
  privateKey: string;
}

export interface SmtpEnv {
  user: string;
  pass: string;
  fromName: string;
}

export interface VapidEnv {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/**
 * Membaca variabel lingkungan publik Supabase dari `process.env`.
 * @returns Konfigurasi publik Supabase.
 * @throws {Error} Jika variabel belum disetel.
 */
export function getPublicSupabaseEnv(): PublicSupabaseEnv {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabasePublishableKey = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();
  const appBaseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ??
    (process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : 'http://localhost:3000')
  ).trim();

  if (!supabaseUrl || !supabasePublishableKey) {
    throw new Error(
      'NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY wajib diatur pada .env.'
    );
  }
  return { supabaseUrl, supabasePublishableKey, appBaseUrl };
}

/**
 * Memeriksa ketersediaan konfigurasi Supabase dasar pada runtime.
 * @returns `true` jika tersedia.
 */
export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  )?.trim();
  return Boolean(url && key);
}

/**
 * Membaca kunci rahasia khusus server (`SUPABASE_SERVICE_ROLE_KEY`, `APP_QR_MASTER_PEPPER`).
 * @returns Objek konfigurasi rahasia server.
 * @throws {Error} Jika variabel rahasia belum lengkap.
 */
export function getServerSecretsEnv(): ServerSecretsEnv {
  const pub = getPublicSupabaseEnv();
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const qrMasterPepper = process.env.APP_QR_MASTER_PEPPER?.trim();
  const initialPsdmSetupToken = process.env.INITIAL_PSDM_SETUP_TOKEN?.trim() || null;

  if (!supabaseServiceRoleKey) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY wajib diatur pada environment server.');
  }
  if (!qrMasterPepper || qrMasterPepper.length < 16) {
    throw new Error('APP_QR_MASTER_PEPPER wajib diatur minimal 16 karakter.');
  }
  return { ...pub, supabaseServiceRoleKey, qrMasterPepper, initialPsdmSetupToken };
}

/**
 * Membaca konfigurasi Google Sheets Service Account atau `null` bila belum disetel.
 * @returns Konfigurasi Google Sheets atau `null`.
 */
export function getGoogleSheetsEnvOrNull(): GoogleSheetsEnv | null {
  const spreadsheetId = process.env.GOOGLE_SPREADSHEET_ID?.trim();
  const serviceAccountEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim();
  const rawPrivateKey = process.env.GOOGLE_PRIVATE_KEY?.trim();
  const tabName = process.env.GOOGLE_SPREADSHEET_TAB_NAME?.trim() || 'Rekap_Presensi';

  if (!spreadsheetId || !serviceAccountEmail || !rawPrivateKey) return null;
  return {
    spreadsheetId,
    tabName,
    serviceAccountEmail,
    privateKey: rawPrivateKey.replace(/\\n/g, '\n'),
  };
}

/**
 * Membaca konfigurasi Gmail SMTP App Password untuk pengiriman Email OTP 4 digit.
 * @returns Konfigurasi SmtpEnv atau `null` jika belum disetel.
 */
export function getSmtpEnvOrNull(): SmtpEnv | null {
  const user = process.env.SMTP_USER?.trim();
  const rawPass = process.env.SMTP_PASS?.trim();
  const fromName = process.env.SMTP_FROM_NAME?.trim() || 'Sewangi QR';

  if (!user || !rawPass) return null;
  return {
    user,
    // Google App Password kadang ditempel dengan spasi ("abcd efgh ijkl mnop")
    pass: rawPass.replace(/\s+/g, ''),
    fromName,
  };
}

/**
 * Membaca konfigurasi VAPID Web Push dari environment server (`process.env`).
 * @returns Konfigurasi VapidEnv atau `null` jika belum disetel.
 */
export function getVapidEnvOrNull(): VapidEnv | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@sewangiqr.vercel.app';

  if (!publicKey || !privateKey) return null;
  return { publicKey, privateKey, subject };
}
