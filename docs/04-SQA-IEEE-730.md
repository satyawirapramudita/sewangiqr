# Laporan Software Quality Assurance (SQA — IEEE 730 & ISO/IEC 25010)
## QR-Wanci v2.0 — Aplikasi Presensi QR Dinamis & ROTG Tim KKN

| Metadata | Keterangan |
| --- | --- |
| **Versi Dokumen** | 2.0.0 |
| **Standar Acuan** | IEEE 730 (SQA), ISO/IEC 12207, ISO/IEC 25010 |
| **Status Rilis** | **READY FOR PRODUCTION DEPLOYMENT (Zero-Cost Stack)** |

---

## 1. Evaluasi Kualitas ISO/IEC 25010

| Karakteristik ISO/IEC 25010 | Status | Bukti Implementasi pada QR-Wanci v2.0 |
| --- | --- | --- |
| **Functional Suitability** | **MEMENUHI** | Seluruh kebutuhan 4 peran (Publik, Anggota Mobile-First, Bendahara Toggle Lunas, Admin PSDM), Early Check-in manual, hitung ROTG dari `actual_start_at`, tutup manual, dan rekap Google Sheets terpenuhi penuh. |
| **Security** | **MEMENUHI** | Zero hardcoded secrets (`.env` only); 100% RLS pada 7 tabel PostgreSQL (`session_secrets` `REVOKE ALL`); `HMAC-SHA256` + `timingSafeEqual` untuk QR ~20 detik; validasi Zod v4 & sanitasi XSS di setiap endpoint; perlindungan Open Redirect di `/login`; sliding-window rate limiter; audit log di `audit_logs`. |
| **Reliability & Fault Tolerance** | **MEMENUHI** | Pola **Transactional Outbox** pada sinkronisasi Google Sheets (data presensi aman di PostgreSQL meski Sheets API lambat/down), tombol **Re-Sync** per sesi & global, serta **Export CSV Backup** instan. |
| **Usability (Mobile-First)** | **MEMENUHI** | Halaman `/` langsung menyajikan 2 aksi jelas; anggota di HP mendapat Bottom Navigation & tombol besar **Scan QR Presensi** (`QrCameraScanner` WebRTC + fallback kamera bawaan HP); 1-Tap Copy Undangan WA. |
| **Maintainability** | **MEMENUHI** | Pemisahan lapisan bersih (`domain`, `validation`, `server`, `ui`, `app/api`), komentar JSDoc pada seluruh fungsi, error handling eksplisit (`try/catch` + `handleApiRouteError`), dan *structured JSON logging*. |
| **Portability & Cost Efficiency** | **MEMENUHI** | Berjalan 100% pada lapisan gratis (`$0/bulan`): Vercel Hobby (Next.js 16.5 Fluid Compute) + Supabase Free Tier + Google Sheets API v4 (Service Account). |

---

## 2. Daftar Periksa Security by Design (OWASP Top 10)

- [x] **A01 Broken Access Control**: Seluruh 16 API route menerapkan guard otorisasi eksplisit (`requireAuthenticatedMember`, `requireBendaharaOrPsdm`, `requirePsdmAdmin`, pengecekan kepemilikan `created_by`), diperkuat dengan Row Level Security PostgreSQL menggunakan `(select auth.uid())`.
- [x] **A02 Cryptographic Failures**: Tidak ada credential/API key/secret yang di-hardcode. Kode Undangan Tim disimpan dalam bentuk hash SHA-256; token QR ditandatangani HMAC-SHA256 dengan `QR_MASTER_PEPPER` (`.env`) + `hmac_secret` per sesi.
- [x] **A03 Injection & XSS**: Seluruh query database menggunakan query terparameterisasi Supabase PostgREST; seluruh input teks disanitasi oleh Zod v4 (`sanitizePlainText`).
- [x] **A07 Identification & Authentication Failures**: Sesi dikelola oleh Supabase Auth HTTP-only cookies melalui `@supabase/ssr` + `src/proxy.ts`; login & lookup room dilindungi rate limiter.
- [x] **A09 Security Logging & Monitoring**: Aktivitas kritikal (login gagal, verifikasi QR gagal, transisi siklus hidup rapat, toggle Lunas Bendahara, perubahan peran) dicatat ke `audit_logs`, structured JSON logs, dan Vercel Custom Metrics (`@vercel/functions`).

---

## 3. Kelengkapan Artefak Rekayasa (ISO/IEC 12207)

1. **Fase 1 — Analisis Kebutuhan**: `docs/01-SRS-IEEE-830.md`, `docs/diagrams/use-case-diagram.svg`
2. **Fase 2 — Perancangan Sistem**: `docs/02-SDD-IEEE-1016.md`, `docs/diagrams/architecture-diagram.svg`, `docs/wireframes/wireframe-preview.html` (+ sinkronisasi 6 halaman di Figma)
3. **Fase 3 — Implementasi**: Kode Next.js 16.5 + SQL Migration `supabase/migrations/0001_init_qrwanci_schema.sql` + `README.md`
4. **Fase 4 — Verifikasi & SQA**: 4 suite Vitest (`23/23 PASS`), `docs/03-STD-STR-IEEE-829.md`, dan `docs/04-SQA-IEEE-730.md`

---

## 4. Rekomendasi Pra-Produksi (Deployment Checklist)
1. Buat project Supabase gratis dan jalankan `supabase/migrations/0001_init_qrwanci_schema.sql` di SQL Editor.
2. Buat akun pertama (Admin PSDM) lalu atur `role = 'ADMIN_PSDM'` di tabel `profiles` dan set **Kode Undangan Tim** di `/dashboard/admin`.
3. Isi seluruh variabel environment dari `.env.example` ke dashboard **Vercel Environment Variables** (termasuk kredensial Google Service Account bila ingin mengaktifkan auto-sync Google Sheets).
4. Lakukan satu kali uji end-to-end (buat rapat -> buka `/room/[code]` di laptop -> scan via HP -> cek rekap Sheets -> uji toggle `LUNAS` oleh Bendahara).
