/**
 * @fileoverview Layanan Fault-Tolerant Outbox Sync ke Google Sheets API v4 (OAuth2 JWT RSA-SHA256).
 * Fokus khusus merekap daftar presensi per sesi rapat (17 kolom siap filter) tanpa mencampur
 * status pelunasan Bendahara agar spreadsheet tetap bersih.
 */

import { createSign } from 'node:crypto';
import { metric } from '@vercel/functions';
import {
  deriveJakartaBillingPeriods,
  formatJakartaTimestamp,
} from '@/lib/domain/rotg-calculator';
import type {
  AttendanceRecordRow,
  AttendanceSessionRow,
  ProfileRow,
} from '@/lib/domain/types';
import { getGoogleSheetsEnvOrNull, type GoogleSheetsEnv } from './env';
import { logger } from './logger';
import { createSupabaseAdminClient } from './supabase-server';

let cachedToken: { accessToken: string; expiresAtMs: number } | null = null;
let headerReadyKey: string | null = null;

const SHEET_HEADERS: readonly string[] = [
  'ID Presensi',
  'Periode Bulan Rapat',
  'Periode Tagihan Iuran',
  'Tanggal Rapat',
  'Nama Sesi Presensi',
  'Divisi / Pembuat',
  'Waktu Jadwal',
  'Jam Rapat Dimulai (Aktual)',
  'Waktu Presensi',
  'Nama Anggota',
  'Username / NIM',
  'Divisi Anggota',
  'Status Kehadiran',
  'Menit Terlambat',
  'ROTG Sesi',
  'Nominal ROTG (Rp)',
  'Keterangan / Bukti Izin',
];

function toBase64Url(input: string | Buffer): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function getAccessToken(config: GoogleSheetsEnv): Promise<string> {
  const nowMs = Date.now();
  if (cachedToken && cachedToken.expiresAtMs - nowMs > 60_000) return cachedToken.accessToken;

  const nowSec = Math.floor(nowMs / 1000);
  const unsigned = `${toBase64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${toBase64Url(
    JSON.stringify({
      iss: config.serviceAccountEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSec,
      exp: nowSec + 3600,
    })
  )}`;

  const signer = createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${toBase64Url(signer.sign(config.privateKey))}`;

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Google OAuth2 gagal (HTTP ${res.status})`);
  const json = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!json.access_token) throw new Error('Token akses Google tidak ditemukan.');

  cachedToken = {
    accessToken: json.access_token,
    expiresAtMs: nowMs + (json.expires_in ?? 3600) * 1000,
  };
  return cachedToken.accessToken;
}

async function ensureHeaders(config: GoogleSheetsEnv, token: string): Promise<void> {
  const key = `${config.spreadsheetId}:${config.tabName}`;
  if (headerReadyKey === key) return;
  const range = encodeURIComponent(`${config.tabName}!A1:Q1`);
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${config.spreadsheetId}/values/${range}`;
  const getRes = await fetch(base, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(8_000),
  });
  if (!getRes.ok) throw new Error(`Gagal baca tab '${config.tabName}' (HTTP ${getRes.status})`);
  const data = (await getRes.json()) as { values?: string[][] };
  if (!data.values?.length) {
    const putRes = await fetch(`${base}?valueInputOption=RAW`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: [SHEET_HEADERS] }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!putRes.ok) throw new Error(`Gagal menulis header Sheet (HTTP ${putRes.status})`);
  }
  headerReadyKey = key;
}

function parseRowNumber(updatedRange?: string): number | null {
  if (!updatedRange) return null;
  const match = /![A-Z]+(\d+)/i.exec(updatedRange);
  const num = match?.[1] ? Number.parseInt(match[1], 10) : NaN;
  return Number.isInteger(num) && num >= 2 ? num : null;
}

export interface SingleSyncResult {
  recordId: string;
  synced: boolean;
  skipped: boolean;
  sheetRowNumber: number | null;
  errorMessage?: string;
}

/**
 * Menyinkronkan satu baris kehadiran ke Google Sheets (Append baru atau Upsert baris lama).
 *
 * @param recordId - UUID catatan kehadiran.
 * @returns Ringkasan hasil sinkronisasi tanpa menggagalkan transaksi presensi utama.
 */
export async function syncAttendanceRecordToSheets(recordId: string): Promise<SingleSyncResult> {
  const startedAt = performance.now();
  const sheetsConfig = getGoogleSheetsEnvOrNull();
  if (!sheetsConfig) {
    metric('sheets.sync', 1, { outcome: 'skipped' });
    return {
      recordId,
      synced: false,
      skipped: true,
      sheetRowNumber: null,
      errorMessage: 'Kredensial Google Sheets belum diatur pada .env.',
    };
  }

  const admin = createSupabaseAdminClient();
  try {
    const { data: record, error: recErr } = await admin
      .from('attendance_records')
      .select('*')
      .eq('id', recordId)
      .single<AttendanceRecordRow>();
    if (recErr || !record) throw new Error('Data presensi tidak ditemukan.');

    const [{ data: session }, { data: member }] = await Promise.all([
      admin.from('attendance_sessions').select('*').eq('id', record.session_id).single<AttendanceSessionRow>(),
      admin.from('profiles').select('*').eq('id', record.user_id).single<ProfileRow>(),
    ]);
    if (!session || !member) throw new Error('Relasi sesi/anggota tidak ditemukan.');

    const { data: creator } = await admin
      .from('profiles')
      .select('full_name')
      .eq('id', session.created_by)
      .maybeSingle<{ full_name: string }>();

    const pInfo = deriveJakartaBillingPeriods(session.actual_start_at ?? session.scheduled_start_at);
    const notes = [
      record.izin_type === 'IZIN_JAUH_HARI'
        ? 'Izin Jauh Hari'
        : record.izin_type === 'IZIN_MENDADAK'
          ? 'Izin Mendadak'
          : null,
      record.notes,
    ]
      .filter(Boolean)
      .join(' | ');

    const rowValues: (string | number)[] = [
      record.id,
      session.period_month || pInfo.periodMonth,
      session.dues_billing_month || pInfo.duesBillingMonth,
      pInfo.jakartaDate,
      session.title,
      creator ? `${session.division_scope} - ${creator.full_name}` : session.division_scope,
      formatJakartaTimestamp(session.scheduled_start_at, true),
      formatJakartaTimestamp(session.actual_start_at, true),
      formatJakartaTimestamp(record.checked_in_at, false),
      member.full_name,
      member.username,
      member.division,
      record.attendance_status,
      record.late_minutes,
      session.rotg_enabled ? 'AKTIF' : 'NONAKTIF',
      record.rotg_amount,
      notes || '-',
    ];

    const token = await getAccessToken(sheetsConfig);
    await ensureHeaders(sheetsConfig, token);

    let rowNum = record.sheet_row_number;
    if (rowNum && rowNum >= 2) {
      const range = encodeURIComponent(`${sheetsConfig.tabName}!A${rowNum}:Q${rowNum}`);
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheetsConfig.spreadsheetId}/values/${range}?valueInputOption=USER_ENTERED`,
        {
          method: 'PUT',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: [rowValues] }),
          signal: AbortSignal.timeout(10_000),
        }
      );
      if (!res.ok) throw new Error(`Sheets PUT gagal (HTTP ${res.status})`);
    } else {
      const range = encodeURIComponent(`${sheetsConfig.tabName}!A:Q`);
      const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${sheetsConfig.spreadsheetId}/values/${range}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ values: [rowValues] }),
          signal: AbortSignal.timeout(10_000),
        }
      );
      if (!res.ok) throw new Error(`Sheets APPEND gagal (HTTP ${res.status})`);
      const json = (await res.json()) as { updates?: { updatedRange?: string } };
      rowNum = parseRowNumber(json.updates?.updatedRange);
    }

    await admin
      .from('attendance_records')
      .update({
        sync_status: 'SYNCED',
        sheet_row_number: rowNum,
        sync_attempts: (record.sync_attempts ?? 0) + 1,
        last_sync_error: null,
        synced_at: new Date().toISOString(),
      })
      .eq('id', record.id);

    metric('sheets.sync', 1, { outcome: 'success' });
    return { recordId: record.id, synced: true, skipped: false, sheetRowNumber: rowNum };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await admin
      .from('attendance_records')
      .update({ sync_status: 'FAILED', last_sync_error: msg.slice(0, 350) })
      .eq('id', recordId);
    metric('sheets.sync', 1, { outcome: 'error' });
    logger.warn('SHEETS_SYNC_FAILED_OUTBOX', { recordId, reason: msg });
    return { recordId, synced: false, skipped: false, sheetRowNumber: null, errorMessage: msg };
  } finally {
    metric('sheets.sync_duration_ms', Math.round(performance.now() - startedAt));
  }
}

export interface BatchOutboxSyncSummary {
  totalProcessed: number;
  syncedCount: number;
  failedCount: number;
  skippedCount: number;
}

/**
 * Mengirim ulang seluruh baris Outbox yang tertunda ke Google Sheets.
 * @param sessionId - Filter sesi opsional.
 * @param limit - Maksimum baris per batch.
 * @returns Ringkasan jumlah sinkronisasi.
 */
export async function retryPendingOutboxRecords(
  sessionId?: string,
  limit = 40
): Promise<BatchOutboxSyncSummary> {
  const admin = createSupabaseAdminClient();
  let query = admin
    .from('attendance_records')
    .select('id')
    .neq('sync_status', 'SYNCED')
    .order('created_at', { ascending: true })
    .limit(limit);
  if (sessionId) query = query.eq('session_id', sessionId);

  const { data: rows, error } = await query;
  if (error) throw new Error(`Gagal baca Outbox: ${error.message}`);

  let syncedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  for (const r of rows ?? []) {
    const res = await syncAttendanceRecordToSheets(r.id as string);
    if (res.synced) syncedCount += 1;
    else if (res.skipped) skippedCount += 1;
    else failedCount += 1;
  }

  metric('sheets.outbox_batch_size', (rows ?? []).length);
  return { totalProcessed: (rows ?? []).length, syncedCount, failedCount, skippedCount };
}
