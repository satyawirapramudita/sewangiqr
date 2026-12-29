# SOFTWARE DESIGN DESCRIPTION (SDD) — v2.0 (User-First & 4 Roles)
## Sistem Aplikasi Web Presensi QR Tim KKN — **QR-Wanci**

| Metadata Dokumen | Keterangan |
| :--- | :--- |
| **Kode Dokumen** | `SDD-QRWANCI-V2-002` |
| **Versi** | `2.0.0` (Fase 2 — Desain Arsitektur Mobile-First + Peran Bendahara) |
| **Tanggal** | `29 Desember 2026` |
| **Dokumen Acuan** | `SRS-QRWANCI-V2-001` Versi `2.0.0` (Disetujui Pengguna) |
| **Standar Acuan** | IEEE Std 1016-2009 (SDD), ISO/IEC 12207, ISO/IEC 25010, OWASP Top 10 |
| **Standar Diagram** | Hybrid Diagram Standard v1.5 (Architecture: Interactive SVG; ERD/Sequence/State/Git: Mermaid; Wireframe: HTML + Inline CSS) |
| **Status** | Menunggu Konfirmasi Pengguna Sebelum Fase 3 (Implementasi Kode) |

---

## 1. Pendahuluan & Arsitektur Sistem

### 1.1 Architecture Diagram (SVG Interaktif — Standar Hybrid v1.5)
- Lokasi file repositori: [architecture-diagram.svg](file:///c:/Users/Satya/Desktop/QR-Wanci/docs/diagrams/architecture-diagram.svg)

### 1.2 Keputusan Arsitektur Utama (ADR v2.0)
| ID | Keputusan Desain | Rasionalitas |
| :---: | :--- | :--- |
| **ADR-01** | **Mobile-First App Shell + Dedicated 16:9 Projector View** | Memisahkan antarmuka HP anggota/host (navigasi bawah ramah jempol, 2-tap scan QR) dari tampilan proyektor (`/room/[code]`) yang tanpa login. |
| **ADR-02** | **4-Role RBAC (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`) + `PUBLIC_VIEWER`** | Menambahkan peran `BENDAHARA` secara eksplisit di `profiles.role` dan tabel `monthly_dues_payments` untuk toggle sederhana `LUNAS / BELUM LUNAS` di web. |
| **ADR-03** | **Google Spreadsheet Khusus Presensi per Sesi + Outbox Fault-Tolerant** | Menjaga Google Sheet tetap bersih dan mudah difilter per nama sesi rapat, sementara status pelunasan iuran dikelola ringan di PostgreSQL web. |
| **ADR-04** | **Isolasi Kunci QR (`session_secrets`) & Verifikasi `timingSafeEqual`** | Mencegah kebocoran kunci penandatangan QR Dinamis (~20 detik) melalui RLS maupun serangan timing side-channel. |

---

## 2. Desain Basis Data, ERD, & Kebijakan RLS (Supabase PostgreSQL 15+)

### 2.1 Entity-Relationship Diagram (Mermaid `erDiagram`)

```mermaid
erDiagram
    PROFILES ||--o{ ATTENDANCE_SESSIONS : "creates (created_by)"
    PROFILES ||--o{ ATTENDANCE_RECORDS : "attends (user_id)"
    PROFILES ||--o{ MONTHLY_DUES_PAYMENTS : "owns status (user_id)"
    PROFILES ||--o{ AUDIT_LOGS : "triggers (actor_id)"
    ATTENDANCE_SESSIONS ||--|| SESSION_SECRETS : "secures QR (session_id)"
    ATTENDANCE_SESSIONS ||--o{ ATTENDANCE_RECORDS : "records (session_id)"

    PROFILES {
        uuid id PK
        text username UK
        text email UK
        text full_name
        text division
        text role "ADMIN_PSDM | BENDAHARA | MEMBER"
        boolean is_active
        timestamptz created_at
    }

    ORG_SETTINGS {
        smallint id PK
        text team_name
        text invite_code_hash
        boolean invite_enabled
        boolean default_rotg_enabled
        int default_grace_minutes "default 15"
        int default_interval_minutes "default 5"
        int default_penalty_per_interval "default 5000"
        int default_max_penalty "default 20000"
    }

    ATTENDANCE_SESSIONS {
        uuid id PK
        text title
        text division_scope
        varchar room_code "4-6 digit"
        text room_slug UK
        text status "SCHEDULED | EARLY_CHECKIN | ACTIVE | CLOSED"
        timestamptz scheduled_start_at
        timestamptz early_checkin_opened_at
        timestamptz actual_start_at "Patokan Hitung ROTG"
        timestamptz closed_at "Tutup Manual"
        char period_month "YYYY-MM WIB"
        char dues_billing_month "YYYY-MM (M+1)"
        boolean rotg_enabled
        int grace_minutes
        int interval_minutes
        int penalty_per_interval
        int max_penalty
        uuid created_by FK
    }

    SESSION_SECRETS {
        uuid session_id PK_FK
        text hmac_secret "256-bit CSPRNG"
        smallint rotation_seconds "default 20"
    }

    ATTENDANCE_RECORDS {
        uuid id PK
        uuid session_id FK
        uuid user_id FK
        text attendance_status "HADIR_TEPAT_WAKTU | HADIR_TOLERANSI | TERLAMBAT | IZIN | ALPHA"
        text izin_type "IZIN_JAUH_HARI | IZIN_MENDADAK | NULL"
        text notes
        timestamptz checked_in_at
        int late_minutes
        int rotg_amount "IZIN = 0"
        text sync_status "PENDING | SYNCED | FAILED"
        int sheet_row_number
        uuid recorded_by FK
    }

    MONTHLY_DUES_PAYMENTS {
        uuid id PK
        uuid user_id FK
        char period_month "YYYY-MM WIB"
        boolean is_paid "Toggle LUNAS / BELUM LUNAS"
        timestamptz paid_at
        uuid updated_by FK "BENDAHARA | ADMIN_PSDM"
        timestamptz updated_at
    }

    AUDIT_LOGS {
        bigint id PK
        uuid actor_id FK
        text action
        text target_type
        text target_id
        jsonb metadata
        timestamptz created_at
    }
```

### 2.2 Constraint Integritas & Kebijakan Row-Level Security (RLS)
- **Constraint Unik**:
  - `UNIQUE (session_id, user_id)` pada `attendance_records` (anti-presensi ganda).
  - `UNIQUE (user_id, period_month)` pada `monthly_dues_payments` (1 status pelunasan per anggota per bulan).
  - Partial unique index `idx_unique_open_room_code` pada `UPPER(room_code)` saat `status <> 'CLOSED'`.
- **Matriks RLS (100% Tabel Mengaktifkan `ENABLE ROW LEVEL SECURITY`)**:
  - `session_secrets`: `REVOKE ALL FROM anon, authenticated` (hanya diakses backend server).
  - `monthly_dues_payments`: `SELECT` untuk `authenticated` (transparansi status lunas), sedangkan `INSERT/UPDATE` dibatasi ketat pada role `BENDAHARA` atau `ADMIN_PSDM` (menggunakan `TO authenticated` + helper `SECURITY INVOKER` & `(select auth.uid())`).
  - `profiles`, `org_settings`, `attendance_sessions`, `attendance_records`, `audit_logs`: mematuhi *least privilege* sesuai peran `MEMBER`, `BENDAHARA`, dan `ADMIN_PSDM`.

---

## 3. Dinamika Status & Sequence Diagrams (Mermaid)

### 3.1 State Diagram Siklus Manual Sesi Presensi (`stateDiagram-v2`)

```mermaid
stateDiagram-v2
    [*] --> SCHEDULED : Buat Jadwal (QR Terkunci)
    SCHEDULED --> EARLY_CHECKIN : Host/PSDM Klik "Buka Early Check-in" (Manual, ROTG Rp 0)
    EARLY_CHECKIN --> ACTIVE : Host/PSDM Klik "Mulai Rapat" (Set actual_start_at = now)
    SCHEDULED --> ACTIVE : Jadwal Tiba / Klik "Mulai Rapat"
    ACTIVE --> ACTIVE : Klik "Geser Jam Mulai Rapat" (Rekalkulasi ROTG + Upsert Sheet)
    EARLY_CHECKIN --> CLOSED : Host/PSDM Klik "Tutup Manual"
    ACTIVE --> CLOSED : Host/PSDM Klik "Tutup Manual"
    CLOSED --> [*]
```

### 3.2 Sequence Diagram: Scan QR HP, Kalkulasi ROTG, & Outbox Google Sheets

```mermaid
sequenceDiagram
    autonumber
    actor HP as HP Anggota (Logged In)
    participant API as Next.js Check-in Engine
    participant Vault as session_secrets (Server-Only)
    participant DB as Supabase PostgreSQL
    participant GSheets as Google Sheets API v4

    HP->>API: POST /api/attendance/checkin { sessionId, slot, sig }
    API->>API: Cek Cookie SSR Auth + Zod Schema + Rate Limit
    API->>Vault: Ambil hmac_secret sesi
    API->>API: Verifikasi timingSafeEqual([slot, slot-1]) (~20s + grace)
    API->>API: Hitung keterlambatan dari actual_start_at (0 jika EARLY_CHECKIN)
    API->>DB: INSERT attendance_records (sync_status='PENDING')
    API->>GSheets: Append baris 17 kolom (A:Q) ke Tab Rekap_Presensi
    alt Sheets API Sukses
        GSheets-->>API: updatedRange (row N)
        API->>DB: UPDATE sync_status='SYNCED', sheet_row_number=N
    else Sheets API Gangguan / Timeout
        API->>DB: UPDATE sync_status='FAILED' (Data tetap aman di DB!)
    end
    API-->>HP: 201 Created { status, lateMinutes, rotgAmount, duesBillingMonth }
```

### 3.3 Sequence Diagram: Bendahara Toggle Status `LUNAS / BELUM LUNAS` di Web

```mermaid
sequenceDiagram
    autonumber
    actor Ben as Bendahara (Role: BENDAHARA)
    participant API as Next.js Dues Service
    participant DB as Supabase PostgreSQL

    Ben->>API: GET /api/reports/monthly-rotg?month=2026-12
    API->>DB: Query active profiles + attendance_records (2026-12) + monthly_dues_payments
    DB-->>API: Daftar seluruh anggota + totalRotgAmount + isPaid
    API-->>Ben: Tampilkan Tabel Denda Bulan Ini & Status Lunas

    Ben->>API: PUT /api/dues/payment-status { userId, periodMonth: "2026-12", isPaid: true }
    API->>API: Validasi RBAC (BENDAHARA atau ADMIN_PSDM) & Zod Schema
    API->>DB: UPSERT monthly_dues_payments SET is_paid=true, paid_at=now(), updated_by=actorId
    API->>DB: INSERT audit_logs (action='DUES_PAYMENT_TOGGLED')
    API-->>Ben: 200 OK { userId, periodMonth, isPaid: true }
```

---

## 4. Kontrak Endpoint API & Matriks Otorisasi 4-Peran

| Endpoint | Method | Otorisasi RBAC | Fungsi Utama |
| :--- | :---: | :--- | :--- |
| `/api/auth/login`, `/register`, `/logout` | `POST` | `PUBLIC` (Rate-Limited) | Autentikasi Email/Username + registrasi Kode Tim KKN. |
| `/api/rooms/[code]` & `/qr-token` | `GET` | `PUBLIC` (Rate-Limited) | Akses Room via Kode 4–6 digit / Generated Link + rotasi QR ~20s & Live ROTG Ticker. |
| `/api/sessions` | `GET, POST` | `MEMBER`, `BENDAHARA`, `ADMIN_PSDM` | Daftar & pembuatan jadwal rapat baru (+ Toggle/Custom ROTG Fallback). |
| `/api/sessions/[id]/lifecycle` | `POST` | `SESSION_OWNER`, `ADMIN_PSDM` | Kontrol manual: `OPEN_EARLY_CHECKIN`, `START_MEETING`, `RESET_ACTUAL_START`, `CLOSE_SESSION`. |
| `/api/attendance/checkin` | `POST` | `MEMBER`, `BENDAHARA`, `ADMIN_PSDM` | Verifikasi scan QR kamera HP, kalkulasi ROTG, simpan DB + Outbox Sheets. |
| `/api/attendance/manual-status` | `PUT` | `SESSION_OWNER`, `ADMIN_PSDM` | Set status `IZIN` (`ROTG = Rp 0`) atau `ALPHA` + Upsert Google Sheets. |
| `/api/attendance/resync` & `/export-csv` | `POST, GET` | `SESSION_OWNER`, `ADMIN_PSDM` | Retry Outbox Google Sheets & unduh cadangan CSV aman. |
| `/api/reports/monthly-rotg` | `GET` | `MEMBER`, `BENDAHARA`, `ADMIN_PSDM` | Rekap **Denda Bulan Ini** setiap anggota + status `isPaid` (`LUNAS / BELUM LUNAS`). |
| `/api/dues/payment-status` | `PUT` | **`BENDAHARA`, `ADMIN_PSDM`** | **Toggle sederhana `LUNAS / BELUM LUNAS`** per anggota per periode bulan di web. |
| `/api/admin/members` & `/settings` | `GET, POST, PATCH, PUT` | `ADMIN_PSDM` | Kelola akun & role (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`), kode tim, & default ROTG. |

---

## 5. Keamanan OWASP Top 10, Git Branching, & Referensi Wireframe

### 5.1 Strategi Git Branching (Mermaid `flowchart LR`)

```mermaid
flowchart LR
    F1["feat/mobile-first-shell"] --> CI["PR Gate:\nTypeScript Strict + Vitest IEEE 829"]
    F2["feat/bendahara-dues-toggle"] --> CI
    F3["feat/dynamic-qr-outbox-sheets"] --> CI
    CI -- "100% Pass" --> STG["staging (Vercel Preview)"]
    STG -- "UAT Sign-Off" --> MAIN["main (Vercel Production $0 HA)"]
```

### 5.2 UI/UX Wireframe (HTML + Inline CSS — Standar Hybrid v1.5)
- Lokasi file repositori: [wireframe-preview.html](file:///c:/Users/Satya/Desktop/QR-Wanci/docs/wireframes/wireframe-preview.html)
- Mencakup seluruh alur 4 peran + Display Publik: Landing Dual-CTA, Proyektor Live QR + ROTG Ticker, Mobile Member Home (2-Tap Scan + Bottom Nav), Host 3-Step Cockpit, **Panel Bendahara (`LUNAS / BELUM LUNAS` Toggle)**, dan Admin PSDM Console.
