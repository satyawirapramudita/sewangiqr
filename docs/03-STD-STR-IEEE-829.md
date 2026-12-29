# Software Test Documentation & Test Report (STD / STR — IEEE 829)
## QR-Wanci v2.0 — Aplikasi Presensi QR Dinamis & ROTG Tim KKN

| Metadata | Keterangan |
| --- | --- |
| **Versi Dokumen** | 2.0.0 |
| **Standar Acuan** | IEEE 829-2008 (STD / STR) |
| **Tanggal Eksekusi** | 29 Desember 2026 |
| **Test Runner** | Vitest `5.1.2` + TypeScript `7.1.2` (`tsc --noEmit`) + Next.js `16.5.3` (`next build`) |
| **Ringkasan Hasil** | **23 / 23 PASS (100%)** dalam 592 ms • 0 Type Error • 0 Build Error |

---

## 1. Ruang Lingkup & Strategi Pengujian
Pengujian otomatis memverifikasi komponen inti bisnis dan keamanan **QR-Wanci v2.0**:
1. **Mesin Kalkulasi ROTG (`src/lib/domain/rotg-calculator.ts`)**: Toleransi 15 menit dari `actual_start_at`, tarif bertingkat `+Rp 5.000/5 menit`, plafon `Rp 20.000 (>35 menit)`, `EARLY_CHECKIN = Rp 0`, `IZIN = Rp 0`, toggle ROTG OFF, fallback konfigurasi PSDM, Live ROTG Ticker proyektor, serta rollover penagihan iuran `M+1` (`Asia/Jakarta`).
2. **Kriptografi QR Dinamis (`src/lib/domain/qr-token.ts`)**: Rotasi token ~20 detik berbasis `HMAC-SHA256`, perbandingan `crypto.timingSafeEqual`, grace 1 slot jaringan, penolakan token kedaluwarsa/masa depan/palsu, serta CSPRNG kode room 4–6 digit.
3. **Validasi & Sanitasi OWASP Top 10 (`src/lib/validation/schemas.ts`)**: Sanitasi XSS (`<`, `>`, karakter kontrol), anti-SQLi/path traversal pada kode room, validasi 3 peran RBAC (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`), dan kontrak payload API.
4. **Rate Limiter (`src/lib/server/rate-limit.ts`)**: Proteksi *brute-force* & *spam* dengan jendela geser.

---

## 2. Daftar Kasus Uji & Hasil Eksekusi (STR)

| ID Uji | File Uji | Skenario & Ekspektasi | Referensi SRS | Status |
| --- | --- | --- | --- | --- |
| `TC-ROTG-01` | `tests/unit/rotg-calculator.test.ts` | Early Check-in menghasilkan `HADIR_TEPAT_WAKTU` & `Rp 0` | FR-04, FR-06 | **PASS** |
| `TC-ROTG-02` | `tests/unit/rotg-calculator.test.ts` | Scan 15:00:30 (mulai 15:00) -> `HADIR_TEPAT_WAKTU`, `Rp 0` | FR-06 | **PASS** |
| `TC-ROTG-03` | `tests/unit/rotg-calculator.test.ts` | Scan 15:15:59 (menit ke-15) -> `HADIR_TOLERANSI`, `Rp 0` | FR-06 | **PASS** |
| `TC-ROTG-04` | `tests/unit/rotg-calculator.test.ts` | Scan 15:16:00 (menit ke-16) -> `TERLAMBAT`, `Rp 5.000` | FR-06 | **PASS** |
| `TC-ROTG-05` | `tests/unit/rotg-calculator.test.ts` | Scan 15:20 -> `Rp 5.000`; Scan 15:21 -> `Rp 10.000` | FR-06 | **PASS** |
| `TC-ROTG-06` | `tests/unit/rotg-calculator.test.ts` | Menit 26 -> `Rp 15.000`; Menit 31 -> `Rp 20.000`; Menit 55 (`>35m`) -> plafon `Rp 20.000` | FR-06 | **PASS** |
| `TC-ROTG-07` | `tests/unit/rotg-calculator.test.ts` | Status `IZIN` selalu `Rp 0` dan `lateMinutes = 0` | FR-07 | **PASS** |
| `TC-ROTG-08` | `tests/unit/rotg-calculator.test.ts` | Sesi dengan ROTG OFF mencatat `TERLAMBAT` dengan `Rp 0` | FR-05 | **PASS** |
| `TC-ROTG-09` | `tests/unit/rotg-calculator.test.ts` | Check-in pada status `SCHEDULED` dan `CLOSED` melempar `RotgDomainError` | FR-04 | **PASS** |
| `TC-ROTG-10` | `tests/unit/rotg-calculator.test.ts` | Fallback aturan ROTG PSDM, kalkulasi `ALPHA`, dan penolakan parameter ilegal | FR-05, FR-10 | **PASS** |
| `TC-ROTG-11` | `tests/unit/rotg-calculator.test.ts` | Live Projector ROTG Ticker menampilkan nada (`teal/green/rose`) & label akurat | FR-02 | **PASS** |
| `TC-ROTG-12` | `tests/unit/rotg-calculator.test.ts` | Pemetaan periode `YYYY-MM` ke tagihan `M+1` WIB termasuk Des -> Jan | FR-08 | **PASS** |
| `TC-QR-01` | `tests/unit/qr-token.test.ts` | Token QR slot aktif lolos verifikasi `HMAC-SHA256` | FR-02, FR-03 | **PASS** |
| `TC-QR-02` | `tests/unit/qr-token.test.ts` | Grace 1 slot (25s) lolos; >=2 slot (45s) ditolak `TOKEN_EXPIRED` | FR-03 | **PASS** |
| `TC-QR-03` | `tests/unit/qr-token.test.ts` | Signature yang dimodifikasi 1 karakter ditolak `SIGNATURE_MISMATCH` | NFR-SEC-02 | **PASS** |
| `TC-QR-04` | `tests/unit/qr-token.test.ts` | Slot waktu masa depan ditolak `FUTURE_SLOT` | NFR-SEC-02 | **PASS** |
| `TC-QR-05` | `tests/unit/qr-token.test.ts` | Kode Room 4–6 digit & slug aman untuk Generated Link | FR-01 | **PASS** |
| `TC-SEC-01` | `tests/unit/validation-schemas.test.ts` | `sanitizePlainText` membersihkan tag `<script>` dan karakter kontrol ASCII | NFR-SEC-01 | **PASS** |
| `TC-SEC-02` | `tests/unit/validation-schemas.test.ts` | `roomCodeParamSchema` menolak path traversal (`../`) & payload SQLi | NFR-SEC-01 | **PASS** |
| `TC-SEC-03` | `tests/unit/validation-schemas.test.ts` | `duesPaymentToggleSchema` memvalidasi UUID, bulan `YYYY-MM`, dan boolean | FR-09 | **PASS** |
| `TC-SEC-04` | `tests/unit/validation-schemas.test.ts` | `adminUpdateMemberSchema` hanya menerima 3 peran sah (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`) | FR-10 | **PASS** |
| `TC-SEC-05` | `tests/unit/validation-schemas.test.ts` | Validasi kontrak `createSession`, `lifecycle`, `manualStatus`, dan `qrCheckin` | FR-03..FR-07 | **PASS** |
| `TC-RL-01` | `tests/unit/rate-limit.test.ts` | Rate limiter mengizinkan hingga limit dan memblokir permintaan berlebih | NFR-SEC-03 | **PASS** |

---

## 3. Log Temuan & Perbaikan Cacat Selama SQA (Defect Log)

Selama audit kontrak UI-ke-API pada Fase 4, ditemukan **4 ketidaksesuaian nama field payload** antara halaman klien dan skema Zod server yang langsung diperbaiki sebelum verifikasi akhir:

| ID Cacat | Lokasi File | Deskripsi Masalah | Perbaikan & Verifikasi |
| --- | --- | --- | --- |
| `DEF-01` | `src/app/dashboard/sessions/page.tsx` | Payload buat sesi mengirim field datar `rotgEnabled` alih-alih `useDefaultRotg` & `rotgConfig` | Diperbarui sesuai `createSessionSchema` • Build & Typecheck PASS |
| `DEF-02` | `src/app/dashboard/sessions/[id]/page.tsx` | Aksi tutup manual mengirim `CLOSE_MANUAL` alih-alih `CLOSE_SESSION` | Diperbarui ke `CLOSE_SESSION` sesuai `sessionLifecycleSchema` • PASS |
| `DEF-03` | `src/app/dashboard/sessions/[id]/page.tsx` | Form Izin/Alpha mengirim `targetUserId`/`status` alih-alih `userId`/`attendanceStatus` | Diperbarui sesuai `manualAttendanceStatusSchema` • PASS |
| `DEF-04` | `src/app/dashboard/dues/page.tsx` | Toggle Lunas Bendahara mengirim `targetUserId` alih-alih `userId` | Diperbarui sesuai `duesPaymentToggleSchema` • PASS |

---

## 4. Kesimpulan Pengujian
Seluruh **23 unit test** lolos 100%, kompilasi **TypeScript ketat (`tsc --noEmit`)** bersih tanpa error, dan **Next.js 16.5 Production Build** sukses menghasilkan seluruh 16 API route, 9 halaman UI, dan `src/proxy.ts`. Aplikasi dinyatakan **LULUS** gerbang pengujian IEEE 829.
