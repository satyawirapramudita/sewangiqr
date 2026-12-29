# SOFTWARE REQUIREMENTS SPECIFICATION (SRS) — v2.0 (User-First Rethink)
## Sistem Aplikasi Web Presensi QR Tim KKN — **QR-Wanci**

| Metadata Dokumen | Keterangan |
| :--- | :--- |
| **Kode Dokumen** | `SRS-QRWANCI-V2-001` |
| **Versi** | `2.0.0` (Clean-Slate User-First & Mobile-First Baseline) |
| **Tanggal** | `29 Desember 2026` |
| **Standar Acuan** | IEEE Std 830-1998 (SRS), ISO/IEC 12207 (Lifecycle), ISO/IEC 25010 (Quality Model) |
| **Standar Diagram** | Hybrid Diagram Standard v1.5 (Use Case: Interactive SVG; UX Flow/Flowchart: Mermaid) |
| **Status** | Menunggu Konfirmasi & Persetujuan Pengguna (*Pending User Sign-Off*) |

---

## 1. Pendahuluan & Filosofi User-First

### 1.1 Tujuan & Latar Belakang Ulang Rancang
Dokumen SRS v2.0 ini dirancang ulang dari nol berdasarkan **sudut pandang pengguna nyata di lapangan KKN** (Posko, Balai Desa, maupun rapat daring). Mayoritas anggota dan pengurus menggunakan **smartphone (HP)** saat rapat berlangsung, sedangkan layar lebar (**Proyektor / Laptop Share-Screen**) digunakan khusus untuk menayangkan QR Code presensi tanpa perlu login.

### 1.2 Ruang Lingkup Produk
1. **Layar Publik Tanpa Login (Proyektor / Share-Screen)**: Dibuka melalui **Kode Presensi (4–6 digit)** pada halaman `/` atau langsung menekan **Generated Link** untuk masuk ke halaman **Dynamic QR (~20 detik)** beserta indikator status ROTG langsung (*Live ROTG Ticker*).
2. **Pengalaman Mobile-First untuk Anggota**:
   - Halaman publik `/` menampilkan 2 aksi utama yang jelas: **(a) Buka Layar QR Room (Kode 4–6 Digit)** dan **(b) Masuk Akun Anggota**.
   - Setelah login di HP, anggota langsung masuk ke **Mobile Home** dengan **bottom navigation**, tombol jempol utama **Scan QR Presensi** (wajib scan menggunakan kamera HP), kartu **Denda Bulan Ini + Status Lunas**, dan daftar rapat hari ini.
3. **Pengelolaan Rapat Mandiri & Siklus Manual**:
   - Baik Admin PSDM maupun **setiap anggota** dapat menjadwalkan rapat sendiri, mengatur **Toggle ROTG ON/OFF** serta kustomisasi durasi/nominal (dengan *fallback* otomatis ke aturan awal PSDM), membagikan undangan WA (Link & Kode), membuka **Early Check-in manual**, menekan **Mulai Rapat** (patokan hitung keterlambatan), menandai **Izin (`Rp 0`)**, hingga **Tutup Presensi secara manual**.
4. **Peran Khusus Bendahara (`BENDAHARA`)**:
   - Dapat melihat rekap **Denda Bulan Ini** (serta tagihan bulan sebelumnya saat periode pembayaran iuran) untuk seluruh anggota dan menekan **toggle sederhana `LUNAS` / `BELUM LUNAS`** di aplikasi web saat anggota membayar iuran bulanan.
5. **Rekapitulasi Google Spreadsheet Bersih per Sesi**:
   - Google Spreadsheet difokuskan khusus untuk merekap daftar kehadiran per sesi rapat (waktu presensi, nama sesi presensi, jam rapat dimulai, status, dan nominal ROTG) sehingga rapi dan mudah difilter oleh PSDM, sementara status pelunasan iuran dikelola secara ringan di aplikasi web.

---

## 2. Profil Pengguna & Matriks Hak Akses (4 Peran + Display Publik)

| Peran | Perangkat Utama | Hak Akses & Tujuan Utama |
| :--- | :--- | :--- |
| **`PUBLIC_VIEWER`** *(Tanpa Login)* | Proyektor / Laptop / Share-Screen | Membuka `/` lalu memasukkan **Kode 4–6 digit**, atau langsung menekan **Generated Link** untuk menampilkan halaman **Dynamic QR (~20 detik)** & *Live ROTG Ticker*. |
| **`MEMBER`** *(Anggota Tim KKN)* | Smartphone (Mobile-First) | Login akun pribadi, **scan QR wajib via HP**, melihat **Denda Bulan Ini & Status Lunas**, serta membuat & mengendalikan siklus rapat buatannya sendiri (termasuk Set Izin `Rp 0` pada rapat buatannya). |
| **`BENDAHARA`** *(Bendahara KKN)* | Smartphone / Laptop | Mewarisi seluruh hak `MEMBER` + melihat tabel rekap denda bulanan seluruh anggota dan menekan **toggle `LUNAS` / `BELUM LUNAS`** per anggota per periode bulan pada aplikasi web. |
| **`ADMIN_PSDM`** *(Divisi PSDM)* | Smartphone / Laptop | Mewarisi seluruh hak `MEMBER` + mengendalikan seluruh rapat lintas anggota, menetapkan status `IZIN`/`ALPHA` lintas sesi, mengelola akun & peran (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`), memutar Kode Undangan Tim, mengatur aturan default ROTG, dan memicu *Re-Sync* Google Sheets. |

---

## 3. Diagram Use Case & Alur Pengguna (Hybrid Standard v1.5)

### 3.1 Use Case Diagram (SVG Interaktif)
- Lokasi file repositori: [use-case-diagram.svg](file:///c:/Users/Satya/Desktop/QR-Wanci/docs/diagrams/use-case-diagram.svg)

### 3.2 Flowchart Alur Mobile-First, Room Publik, & Siklus Sesi Manual (Mermaid)

```mermaid
flowchart TD
    Entry(["Pengguna Membuka Web QR-Wanci"]) --> RootChoice{"Pilih Aksi di Landing '/'"}
    RootChoice -- "1. Buka Room QR\n(Input Kode 4-6 Digit / Klik Generated Link)" --> PubRoom["Halaman Room Publik\n(Tanpa Login)"]
    RootChoice -- "2. Masuk / Daftar Akun\n(Email/Username + Password)" --> AuthOk["Mobile Home Anggota\n(Bottom Nav: Scan | Denda | Rapat)"]

    PubRoom --> RoomState{"Status Sesi Rapat?"}
    RoomState -- "SCHEDULED" --> Locked["Countdown Jadwal\n(QR Terkunci)"]
    RoomState -- "EARLY_CHECKIN (Manual)" --> ShowQR["Tampil Dynamic QR ~20s\n(Mode Early: ROTG Rp 0)"]
    RoomState -- "ACTIVE (Rapat Dimulai)" --> ShowQRActive["Tampil Dynamic QR ~20s\n+ Live ROTG Ticker dari actual_start_at"]
    RoomState -- "CLOSED (Tutup Manual)" --> ClosedRoom["Ringkasan Sesi Ditutup"]

    AuthOk --> MobileAction{"Aksi Pengguna di Mobile Home"}
    MobileAction -- "Tap Besar: Scan QR via HP" --> CamScan["Kamera HP Scan Dynamic QR"]
    CamScan --> VerifyQR{"Token 20s Valid,\nSesi Aktif, & Belum Scan?"}
    VerifyQR -- "Tidak" --> RejectMsg["Pesan Penolakan Informatif"]
    VerifyQR -- "Ya" --> CalcSave["Hitung ROTG dari Jam Rapat Dimulai\nSimpan ke PostgreSQL + Outbox G-Sheets"]
    CalcSave --> Receipt["Kartu Bukti Presensi & Nominal ROTG"]

    MobileAction -- "Tab: Rapat Saya (Host / PSDM)" --> HostFlow["Buat Jadwal (Toggle/Custom ROTG Fallback)\nBagikan Link/Kode -> Early -> Mulai -> Set Izin -> Tutup Manual"]
    MobileAction -- "Tab: Denda Bulan Ini" --> DuesView["Lihat Denda Bulan Ini & Bulan Lalu\n(Bendahara: Toggle LUNAS / BELUM LUNAS di Web)"]
```

### 3.3 Flowchart Kalkulasi ROTG, Izin, & Pelunasan Iuran Bendahara (Mermaid)

```mermaid
flowchart TD
    Eval(["Evaluasi Kehadiran Anggota"]) --> IsIzin{"Ditandai IZIN oleh Host / PSDM?\n(Bukti foto/video di grup WA sesuai SOP)"}
    IsIzin -- "Ya" --> ZeroIzin["Status: IZIN\nMenit Terlambat = 0 | ROTG = Rp 0"]
    IsIzin -- "Tidak" --> ModeCheck{"Scan saat EARLY_CHECKIN\natau T_scan <= T_actual_start?"}
    ModeCheck -- "Ya" --> OnTime["HADIR_TEPAT_WAKTU\nROTG = Rp 0"]
    ModeCheck -- "Tidak" --> RotgToggle{"Toggle ROTG Sesi ON?"}
    RotgToggle -- "OFF" --> OffZero["TERLAMBAT (m menit)\nROTG = Rp 0"]
    RotgToggle -- "ON" --> GraceCheck{"m <= Grace (Default 15m)?"}
    GraceCheck -- "Ya" --> GraceZero["HADIR_TOLERANSI\nROTG = Rp 0"]
    GraceCheck -- "Tidak (m > 15m)" --> FineFormula["TERLAMBAT\nROTG = min(Max 20k, ceil((m - 15) / 5) * 5k)\nContoh: 15:16->5k | 15:21->10k | >35m->20k"]

    FineFormula --> MonthlySum["Akumulasi Denda Bulan Ini (YYYY-MM)\nDitagihkan pada Iuran Bulan Berikutnya (M+1)"]
    MonthlySum --> BendaharaToggle{"Bendahara Klik Toggle di Web\nsaat Anggota Bayar Iuran?"}
    BendaharaToggle -- "Belum Bayar" --> Unpaid["Badge Web: BELUM LUNAS"]
    BendaharaToggle -- "Sudah Bayar" --> Paid["Badge Web: LUNAS"]
```

---

## 4. Aturan Bisnis Inti (ROTG, Izin, & Siklus Pelunasan Iuran)

1. **Rumus ROTG Berbasis Jam Rapat Dimulai (`actual_start_at`)**:
   - Nilai *default fallback* aturan awal: $G = 15\text{ menit}$, $I = 5\text{ menit}$, $P = \text{Rp } 5.000$, $M = \text{Rp } 20.000$, `rotg_enabled = true`.
   - Jika scan pada mode `EARLY_CHECKIN` atau $T_{\text{checkin}} \le T_{\text{actual\_start}}$: $m = 0 \implies \text{Rp } 0$.
   - Jika $m = \lfloor (T_{\text{checkin}} - T_{\text{actual\_start}}) / 60\text{s} \rfloor > G$ dan ROTG aktif:
     $$\text{ROTG}(m) = \min\left(M,\; \left\lceil \frac{m - G}{I} \right\rceil \times P\right)$$
   - Verifikasi contoh (`actual_start_at = 15:00`): `15:15` $\rightarrow$ `Rp 0`; `15:16` $\rightarrow$ `Rp 5.000`; `15:21` $\rightarrow$ `Rp 10.000`; `15:26` $\rightarrow$ `Rp 15.000`; `15:31` s.d. `> 15:35` (`> 35 menit`) $\rightarrow$ maksimal **`Rp 20.000`**.
2. **Aturan Izin (`Rp 0`)**:
   - Izin jauh hari: PC PSDM + hari-H tetap lapor di grup WA beserta bukti (gambar/video). Izin mendadak: chat langsung di grup WA beserta bukti dan tag PSDM.
   - Di aplikasi web, Admin PSDM atau pembuat rapat menandai status anggota menjadi `IZIN` $\rightarrow$ denda otomatis **`Rp 0`**.
3. **Akumulasi Denda Bulanan & Status Lunas Bendahara**:
   - Seluruh denda sesi pada bulan $B$ (`YYYY-MM` WIB) dijumlahkan menjadi **Denda Bulan Ini** setiap anggota, dibayarkan bersamaan dengan iuran pada bulan $B+1$.
   - Bendahara memiliki **toggle sederhana `LUNAS` / `BELUM LUNAS`** di aplikasi web per anggota per periode bulan (tidak menambah kompleksitas tab di Google Spreadsheet).

---

## 5. Kebutuhan Fungsional (IEEE 830)

| ID | Modul | Spesifikasi Kebutuhan Fungsional |
| :---: | :--- | :--- |
| `FR-AUTH-01` | Autentikasi | Login Email/Username + Password & registrasi mandiri memakai Kode Undangan Tim KKN dari PSDM; pengalihan otomatis kembali ke URL scan QR apabila belum login. |
| `FR-AUTH-02` | Admin PSDM | Manajemen akun anggota (buat, aktif/nonaktif), penetapan peran (`MEMBER`, `BENDAHARA`, `ADMIN_PSDM`), rotasi Kode Undangan Tim, dan pengaturan aturan *default* ROTG. |
| `FR-ROOM-01` | Room Publik | Halaman publik `/` menyediakan input Kode Presensi (4–6 digit) + tombol Login Anggota; selain input kode, menekan **Generated Link** langsung membuka halaman Dynamic QR tanpa login. |
| `FR-ROOM-02` | Room Publik | Menampilkan **Dynamic QR (~20 detik)** kontras tinggi beserta **Live ROTG Ticker** saat sesi `EARLY_CHECKIN` atau `ACTIVE`, countdown saat `SCHEDULED`, dan ringkasan saat `CLOSED`. |
| `FR-SESS-01` | Jadwal Rapat | Setiap anggota maupun Admin PSDM dapat membuat jadwal sesi presensi untuk rapat masing-masing (menghasilkan Link Akses, Kode 4–6 digit, dan tombol salin pesan undangan WA). |
| `FR-SESS-02` | Aturan ROTG | Mendukung **Toggle ROTG ON/OFF** serta kustomisasi durasi keringanan, interval, nominal, dan maksimal denda per sesi, dengan *fallback* otomatis ke aturan awal PSDM. |
| `FR-SESS-03` | Siklus Manual | Kontrol manual 3-langkah oleh Host/PSDM: **(1) Buka Early Check-in Manual** (`Rp 0`), **(2) Mulai Rapat** (mengunci `actual_start_at` sebagai patokan ROTG, plus opsi geser jika rapat molor), dan **(3) Tutup Presensi Manual**. |
| `FR-ATT-01` | Scan HP | Anggota **wajib memindai QR menggunakan kamera HP** (in-app WebRTC scanner atau kamera bawaan HP); server memverifikasi HMAC-SHA256 konstan-waktu (+1 slot toleransi jaringan) dan mencegah scan ganda. |
| `FR-ATT-02` | Kalkulasi | Menghitung keterlambatan & ROTG secara deterministik menggunakan waktu server WIB (`Asia/Jakarta`) dari `actual_start_at`. |
| `FR-ATT-03` | Izin & Alpha | Host (sesi sendiri) atau Admin PSDM (semua sesi) menandai status `IZIN` (otomatis `Rp 0`) atau `ALPHA`. |
| `FR-DUES-01` | Rekap Bulanan | Menampilkan kartu pribadi & tabel **Denda Bulan Ini** seluruh anggota (beserta pemilih bulan lalu saat periode pembayaran iuran) dan badge status pembayaran (`LUNAS` / `BELUM LUNAS`). |
| `FR-DUES-02` | Bendahara | Menyediakan **toggle `LUNAS` / `BELUM LUNAS`** sederhana di aplikasi web khusus bagi peran `BENDAHARA` (dan `ADMIN_PSDM`) per anggota per periode bulan. |
| `FR-SYNC-01` | Google Sheets | Menulis & memperbarui (*upsert*) rekap daftar presensi per sesi rapat ke Google Spreadsheet (kolom siap filter: `Nama Sesi Presensi`, `Waktu Presensi`, `Jam Rapat Dimulai`, `Status`, `Nominal ROTG`) via pola **Fault-Tolerant Outbox** + tombol *Re-Sync* & Backup CSV. |

---

## 6. Kebutuhan Non-Fungsional (ISO/IEC 25010 & Security by Design)

- **Mobile-First Usability (`NFR-01`)**: Navigasi bawah (*bottom navigation*) ramah jempol untuk HP (`360px–430px`), alur scan maksimal 2 ketukan dari Mobile Home, dan tampilan layar lebar kontras tinggi khusus proyektor (`1280px–1920px`).
- **Functional Accuracy (`NFR-02`)**: Akurasi 100% rumus ROTG pada zona waktu `Asia/Jakarta` (`WIB`).
- **Reliability — High Availability & Fault Tolerance (`NFR-03`)**: Hosting serverless multi-zona (**Vercel Free + Supabase Free + Google Sheets API Free = \$0/bulan**); transaksi *Database-First Outbox* menjamin **0% kehilangan data** saat Google Sheets API mengalami gangguan sementara.
- **Security by Design — OWASP Top 10 (`NFR-04`)**: Nol *hardcoded secret* (semua dari `.env`), validasi & sanitasi Zod di server, autentikasi & RBAC 4-peran di setiap endpoint + PostgreSQL RLS (termasuk isolasi tabel `session_secrets`), parameterized queries, HMAC-SHA256 `timingSafeEqual`, rate-limiting, serta *structured JSON logging* dengan redaksi otomatis kredensial.
- **Browser Compatibility (`NFR-05`)**: Berjalan penuh pada Chrome (Android/Desktop), Safari (iOS), Edge, dan Firefox tanpa instalasi aplikasi native.

---

## 7. Matriks Ketertelusuran Kebutuhan (RTM Awal)

| Kebutuhan Pengguna Terverifikasi | ID SRS v2.0 | Use Case |
| :--- | :--- | :--- |
| Room publik via Kode 4–6 digit atau tekan Generated Link langsung ke Dynamic QR (~20s) | `FR-ROOM-01`, `FR-ROOM-02` | `UC-01`, `UC-02` |
| Presensi wajib scan QR menggunakan kamera HP & setiap anggota memiliki akun | `FR-AUTH-01`, `FR-ATT-01` | `UC-03`, `UC-04` |
| Mobile-First Home (2 tombol jelas di `/`, setelah login langsung Mobile Home + bottom nav) | `FR-ROOM-01`, `NFR-01` | `UC-03`, `UC-04`, `UC-11` |
| Setiap anggota & PSDM buat jadwal rapat sendiri + Toggle/Custom ROTG (fallback aturan awal) | `FR-SESS-01`, `FR-SESS-02` | `UC-06`, `UC-07` |
| Early Check-in manual, hitung ROTG dari jam rapat dimulai, & tutup manual | `FR-SESS-03`, `FR-ATT-02` | `UC-05`, `UC-06` |
| Status Izin (bukti di grup WA) ditandai Host/PSDM $\rightarrow$ bebas ROTG `Rp 0` | `FR-ATT-03` | `UC-08` |
| Peran **Bendahara**: lihat Denda Bulan Ini & toggle sederhana `LUNAS`/`BELUM LUNAS` di web | `FR-DUES-01`, `FR-DUES-02` | `UC-11`, `UC-12` |
| Rekap Google Spreadsheet fokus per sesi rapat (mudah difilter), Fault-Tolerant, Hosting \$0 | `FR-SYNC-01`, `NFR-03`, `NFR-04` | `UC-09`, `UC-10` |
