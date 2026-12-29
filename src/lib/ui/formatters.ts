/**
 * @fileoverview Utilitas format tampilan UI (Rupiah, WIB, Bulan Indonesia, Badge Status, & Pesan WA).
 */

import type { AttendanceStatus, SessionStatus, SyncStatus, UserRole } from '@/lib/domain/types';

const ID_MONTH_NAMES = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

/**
 * Memformat angka nominal ke format mata uang Rupiah Indonesia.
 * @param amount - Nominal rupiah (bilangan bulat non-negatif).
 * @returns String terformat, misal `Rp 15.000`.
 */
export function formatRupiah(amount: number): string {
  return `Rp ${Math.max(0, Math.round(amount)).toLocaleString('id-ID')}`;
}

/**
 * Mengubah periode `YYYY-MM` menjadi label bulan berbahasa Indonesia (misal `Mei 2026`).
 * @param ym - String periode `YYYY-MM`.
 * @returns Label bulan dan tahun dalam Bahasa Indonesia.
 */
export function formatMonthLabelId(ym: string): string {
  const [yearStr, monthStr] = ym.split('-');
  const monthIdx = Number.parseInt(monthStr ?? '1', 10) - 1;
  const monthName = ID_MONTH_NAMES[monthIdx] ?? monthStr ?? '';
  return `${monthName} ${yearStr ?? ''}`.trim();
}

/**
 * Memformat timestamp ISO ke format tanggal & jam WIB (`Asia/Jakarta`).
 * @param iso - String ISO 8601 atau null.
 * @returns String tanggal-jam WIB atau `-`.
 */
export function formatJakartaDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' WIB'
  );
}

/**
 * Memformat timestamp ISO menjadi jam WIB ringkas (`HH:mm WIB`).
 * @param iso - String ISO 8601 atau null.
 * @returns Jam WIB atau `-`.
 */
export function formatJakartaTimeOnly(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return (
    new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(d) + ' WIB'
  );
}

/**
 * Mengembalikan label dan kelas warna Tailwind untuk status sesi rapat.
 * @param status - Status siklus hidup sesi.
 * @returns Objek `{ label, className }`.
 */
export function getSessionStatusBadge(status: SessionStatus): { label: string; className: string } {
  switch (status) {
    case 'EARLY_CHECKIN':
      return {
        label: 'Early Check-in (Rp 0)',
        className: 'bg-teal-100 text-teal-800 border-teal-200',
      };
    case 'ACTIVE':
      return {
        label: 'Rapat Berlangsung',
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'CLOSED':
      return {
        label: 'Ditutup',
        className: 'bg-slate-200 text-slate-700 border-slate-300',
      };
    case 'SCHEDULED':
    default:
      return {
        label: 'Terjadwal',
        className: 'bg-amber-100 text-amber-800 border-amber-200',
      };
  }
}

/**
 * Mengembalikan label dan kelas warna Tailwind untuk status kehadiran anggota.
 * @param status - Status kehadiran.
 * @returns Objek `{ label, className }`.
 */
export function getAttendanceStatusBadge(
  status: AttendanceStatus
): { label: string; className: string } {
  switch (status) {
    case 'HADIR_TEPAT_WAKTU':
      return {
        label: 'Tepat Waktu',
        className: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      };
    case 'HADIR_TOLERANSI':
      return {
        label: 'Hadir (Toleransi)',
        className: 'bg-teal-100 text-teal-800 border-teal-200',
      };
    case 'TERLAMBAT':
      return {
        label: 'Terlambat (ROTG)',
        className: 'bg-rose-100 text-rose-800 border-rose-200',
      };
    case 'IZIN':
      return {
        label: 'Izin (Rp 0)',
        className: 'bg-sky-100 text-sky-800 border-sky-200',
      };
    case 'ALPHA':
    default:
      return {
        label: 'Alpha',
        className: 'bg-slate-200 text-slate-700 border-slate-300',
      };
  }
}

/**
 * Mengembalikan label peran berbahasa Indonesia dan warna badge untuk 3 peran terautentikasi.
 * @param role - Peran pengguna (`MEMBER` | `BENDAHARA` | `ADMIN_PSDM`).
 * @returns Objek `{ label, className }`.
 */
export function getRoleBadge(role: UserRole): { label: string; className: string } {
  switch (role) {
    case 'ADMIN_PSDM':
      return {
        label: 'Admin PSDM',
        className: 'bg-indigo-100 text-indigo-800 border-indigo-200',
      };
    case 'BENDAHARA':
      return {
        label: 'Bendahara',
        className: 'bg-amber-100 text-amber-800 border-amber-200',
      };
    case 'MEMBER':
    default:
      return {
        label: 'Anggota KKN',
        className: 'bg-slate-100 text-slate-700 border-slate-200',
      };
  }
}

/**
 * Mengembalikan label dan gaya badge untuk status sinkronisasi Google Sheets.
 * @param syncStatus - Status outbox sinkronisasi.
 * @returns Objek `{ label, className }`.
 */
export function getSyncStatusBadge(syncStatus: SyncStatus): { label: string; className: string } {
  switch (syncStatus) {
    case 'SYNCED':
      return { label: 'Tersinkron', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'FAILED':
      return { label: 'Gagal Sync', className: 'bg-rose-50 text-rose-700 border-rose-200' };
    case 'PENDING':
    default:
      return { label: 'Menunggu Sync', className: 'bg-amber-50 text-amber-700 border-amber-200' };
  }
}

/**
 * Menyusun template pesan undangan WhatsApp siap salin dengan Generated Link & Kode Room 4-6 digit.
 * @param params - Informasi rapat dan base URL aplikasi.
 * @returns Teks pesan WhatsApp terformat.
 */
export function buildWhatsappInviteText(params: {
  title: string;
  divisionScope: string;
  scheduledStartAt: string;
  roomCode: string;
  roomSlug: string;
  rotgEnabled: boolean;
  graceMinutes: number;
  intervalMinutes: number;
  penaltyPerInterval: number;
  maxPenalty: number;
  origin: string;
}): string {
  const roomUrl = `${params.origin.replace(/\/$/, '')}/room/${params.roomSlug}`;
  const rotgInfo = params.rotgEnabled
    ? `ROTG Aktif (Toleransi ${params.graceMinutes} mnt, +${formatRupiah(params.penaltyPerInterval)}/${params.intervalMinutes} mnt, maks ${formatRupiah(params.maxPenalty)} dihitung dari jam rapat dimulai)`
    : 'ROTG Nonaktif (Bebas Denda)';

  return [
    `📢 *PRESENSI RAPAT KKN — ${params.title}*`,
    `📌 Divisi: ${params.divisionScope}`,
    `🗓️ Jadwal: ${formatJakartaDateTime(params.scheduledStartAt)}`,
    `⚖️ Aturan: ${rotgInfo}`,
    '',
    `🔗 *Link Layar QR Room:*`,
    roomUrl,
    `🔑 *Kode Room:* \`${params.roomCode}\``,
    '',
    `📱 Cara Presensi: Buka layar Room di laptop/proyektor atau klik link di atas, lalu scan QR dinamis (~20 detik) menggunakan kamera HP dari akun Sewangi QR Anda.`,
  ].join('\n');
}
