# PRIMA: Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi Kabupaten Bekasi

[![Go](https://img.shields.io/badge/Go-1.27.5-00ADD8?style=for-the-badge&logo=go&logoColor=white)](https://go.dev/)
[![Chi](https://img.shields.io/badge/Chi-v5.5.0-00ADD8?style=for-the-badge&logo=go&logoColor=white)](https://go-chi.io/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-19.0-4169E1?style=for-the-badge&logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![React](https://img.shields.io/badge/React-19.3-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-7.1-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-8.4-646CFF?style=for-the-badge&logo=vite&logoColor=white)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4.3-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![TanStack Query](https://img.shields.io/badge/TanStack_Query-v5-FF4154?style=for-the-badge&logo=reactquery&logoColor=white)](https://tanstack.com/query)
[![GitHub Actions CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white)](./.github/workflows/ci.yml)

**PRIMA** adalah platform terpadu tata kelola, audit kualitas data, rasionalisasi aplikasi SPBE, dan pemantauan kesehatan layanan digital milik **Pemerintah Kabupaten Bekasi** yang dikembangkan untuk **Dinas Komunikasi, Informatika, Persandian dan Statistik (Diskominfosantik)**. Sistem ini menyatukan inventaris **101 layanan digital Pemdigi lintas 21 Perangkat Daerah (OPD)** ke dalam satu dasbor operasional yang cepat, deterministik, transparan, dan dapat diaudit.

---

## Deskripsi Proyek

Pengelolaan lebih dari seratus aplikasi daerah lintas OPD kerap menghadapi empat tantangan operasional utama: gangguan layanan dan sertifikat SSL kedaluwarsa yang terlambat diketahui, data katalog Pemdigi yang tidak seragam atau mengandung entri duplikat, tingginya beban audit manual untuk membandingkan ribuan pasangan aplikasi guna rasionalisasi SPBE, serta tindak lanjut gangguan antar-OPD dan tim keamanan siber tanpa jejak akuntabilitas yang jelas.

PRIMA menyelesaikan masalah tersebut melalui **Manajemen Katalog Terpadu** dan **4 Pilar Fungsional Utama**:

- **Manajemen Katalog Layanan & Kontrol Akses (RBAC):** Inventarisasi terpusat 101 layanan digital Pemdigi dan aplikasi internal lintas 21 OPD, lengkap dengan impor massal CSV, pencarian dan filter multi-kriteria (tersinkronisasi lewat URL), pengarsipan aman (*soft delete*), serta pemisahan hak akses untuk **Admin Kominfo**, **Tim CSIRT**, dan **Operator OPD**.
- **Pilar 1 (Pemantauan Kesehatan Layanan / External Health Check):** Pengecekan ketersediaan HTTP, waktu respons (latensi), masa aktif sertifikat SSL/TLS, judul halaman, serta deteksi dini anomali konten (indikasi *defacement* maupun sisipan konten judi online) secara manual maupun terjadwal. Secara default, pemantauan otomatis difokuskan pada **58 layanan `lokal_pemkab`** agar bebas *false alarm* dari 41 aplikasi pusat dan 2 aplikasi non-web. Seluruh **6 kartu status di Dashboard** (`UP`, `Lambat`, `DOWN`, `Belum Dicek`, `SSL Kritis`, `Anomali Konten`) dapat diklik langsung menuju filter Katalog Layanan.
- **Pilar 2 (Audit Kebersihan Data / Data Hygiene Audit):** Penilaian otomatis kualitas katalog berdasarkan 7 aturan objektif (URL kosong/tidak valid, duplikat URL, duplikat nama layanan, kontak PIC kosong, deskripsi kosong/terlalu pendek, URL tidak aktif, dan ketidaksesuaian metadata halaman), lengkap dengan **Skor Kebersihan Data (0-100)** keseluruhan, peringkat per OPD, serta *auto-scroll* otomatis ke daftar temuan saat kategori isu atau OPD dipilih.
- **Pilar 3 (Penyaring Kemiripan Fungsi & Rasionalisasi SPBE):** Pemindaian otomatis 5.050 kombinasi pasangan dari 101 layanan aktif (terverifikasi mendeteksi 17 pasangan nyata) dengan ringkasan kategori ramah pengguna (*Kesamaan URL*, *Kesamaan Deskripsi Website di Katalog Pemdigi*, *Irisan Fungsi*) beserta bukti kata kunci beririsan dan alur tinjauan manusia (`Perlu Ditinjau`, `Duplikat Dikonfirmasi`, `Beririsan dapat di Integrasikan`, `Beda Fungsi`).
- **Pilar 4 (Manajemen Tiket, Eskalasi BEKASIKAB-CSIRT, & Pelaporan):** Pencatatan tindak lanjut insiden secara manual maupun 1-klik langsung dari temuan Pilar 1-3 dengan alur status terkendali, proteksi anti-duplikasi tiket aktif, jalur eskalasi ke **BEKASIKAB-CSIRT**, riwayat audit yang tidak dapat diubah (*append-only*), **Ekspor PDF Laporan Eksekutif A4 Landscape** terpusat di Dashboard Utama (satu dokumen gabungan yang memuat **Layanan Prioritas Bermasalah** sekaligus **Rekapitulasi Tiket Insiden Semua Status**, unduh langsung tanpa watermark header/footer browser), serta ekspor CSV UTF-8 BOM siap buka di Microsoft Excel.
- **Manajemen Pengguna (`/users`):** Halaman administrasi akun lokal khusus **`admin_kominfo`** untuk CRUD akun (`admin_kominfo`, `tim_csirt`, `operator_opd`), validasi domain email (`@bekasikab.go.id` dan `@gmail.com`), kebijakan kata sandi kuat (minimal 12 karakter: huruf kecil, huruf besar, angka, simbol, tanpa spasi), reset sandi lokal (*force change password* via `/change-password`), *soft-disable* (`is_active = false`), serta guard anti-lockout (melindungi akun sendiri dan admin aktif terakhir).

---

## Pratinjau Antarmuka & Skenario

Berikut tangkapan layar tampilan utama aplikasi PRIMA serta lingkungan simulasi Virtual Mock Website pada resolusi desktop (`1440x900`):

### 1. Halaman Login
Tampilan autentikasi kartu terpusat (*single-column*) berbasis sesi cookie `HttpOnly` untuk Admin Diskominfo, Tim CSIRT, dan Operator OPD, dilengkapi toggle visibilitas sandi serta penanganan error ramah pengguna.

![Halaman Login PRIMA](./docs/Dokumentasi%20Program/01-login.png)

### 2. Dashboard Utama
Ringkasan KPI kesehatan layanan aktif, 6 kartu status pemantauan yang seluruhnya dapat diklik langsung ke filter Katalog Layanan (`UP`, `Lambat`, `DOWN`, `Belum Dicek`, `SSL Kritis`, `Anomali Konten`), tombol **Ekspor PDF** A4 Landscape & CSV, indikator tata kelola, serta tabel layanan prioritas bermasalah.

![Dashboard Utama PRIMA](./docs/Dokumentasi%20Program/02-dashboard.png)

### 3. Katalog Layanan
Daftar inventaris 101 layanan digital Pemdigi lintas 21 OPD dengan pencarian, filter multi-kriteria (termasuk sinkronisasi query URL `?health_status=...`), impor CSV, dan ekspor data.

![Katalog Layanan PRIMA](./docs/Dokumentasi%20Program/03-katalog-layanan.png)

### 4. Detail Layanan & Grafik Latensi
Rincian status kesehatan terakhir, informasi masa aktif sertifikat TLS/SSL, grafik riwayat latensi respons, dan log pengecekan per layanan.

![Detail Layanan PRIMA](./docs/Dokumentasi%20Program/04-detail-layanan.png)

### 5. Audit Kebersihan Data (*Data Hygiene*)
Ringkasan skor kebersihan katalog keseluruhan, 7 kategori pelanggaran dengan *auto-scroll* ke daftar temuan, peringkat kepatuhan per OPD, dan tabel temuan dengan tombol aksi rata tengah.

![Audit Kebersihan Data PRIMA](./docs/Dokumentasi%20Program/05-audit-hygiene.png)

### 6. Kemiripan & Rasionalisasi Layanan
Hasil pemindaian TF-IDF Cosine dan Jaccard terhadap pasangan layanan yang beririsan lengkap dengan ringkasan kategori sederhana, kata kunci pemicu, dan filter status tinjauan (`Perlu Ditinjau`, `Duplikat Dikonfirmasi`, `Beririsan dapat di Integrasikan`, `Beda Fungsi`).

![Kemiripan dan Rasionalisasi Layanan PRIMA](./docs/Dokumentasi%20Program/06-kemiripan-rasionalisasi.png)

### 7. Daftar Tiket & Eskalasi
Daftar tiket penanganan insiden lintas pilar beserta ringkasan status, filter prioritas, dan akses langsung ke rincian tindak lanjut.

![Daftar Tiket dan Eskalasi PRIMA](./docs/Dokumentasi%20Program/07-tiket-eskalasi.png)

### 8. Detail Tiket & Audit Trail
Rincian tiket insiden lengkap dengan stepper transisi status terkendali, catatan penyelesaian, dan kronologi aktivitas *append-only*.

![Detail Tiket dan Audit Trail PRIMA](./docs/Dokumentasi%20Program/08-detail-tiket.png)

### 9. Panel Kontrol Virtual Mock Website (Sandbox)
Antarmuka kendali skenario pengujian lokal (`127.0.0.1:9090/control`) untuk mengubah status HTTP, latensi, dan simulasi anomali secara langsung.

![Panel Kontrol Virtual Mock Website](./docs/Dokumentasi%20Program/09-sandbox-control.png)

### 10. Contoh Halaman Target Sandbox (Anomali Konten)
Contoh halaman simulasi portal layanan OPD (`/sites/anomali-judol`) yang memuat indikasi sisipan konten untuk menguji detektor anomali PRIMA.

![Contoh Halaman Target Sandbox](./docs/Dokumentasi%20Program/10-sandbox-target.png)

---

## Tech Stack

- **Backend:** [Go 1.27.5](https://go.dev/) dengan router [Chi v5](https://go-chi.io/) (`v5.5.0`), driver native [pgx/v5](https://github.com/jackc/pgx) (`v5.14.1` / `pgxpool`), [`golang-jwt/jwt/v5`](https://github.com/golang-jwt/jwt) (`v5.4.0`), [`golang.org/x/crypto`](https://pkg.go.dev/golang.org/x/crypto) (`v0.62.0`), [`golang.org/x/sync`](https://pkg.go.dev/golang.org/x/sync) (`v0.25.0`), dan [godotenv](https://github.com/joho/godotenv) (`v1.5.1`).
- **Sandbox Uji Lokal:** `cmd/mocksite` (Go `net/http` + `html/template`), biner Virtual Mock Website Sandbox terpisah pada `127.0.0.1:9090` dengan panel kontrol real-time dan 11 skenario uji Pilar 1-4.
- **Database:** [PostgreSQL 19.0](https://www.postgresql.org/) lokal (kompatibel `14+`) dengan migrasi SQL transaksional (`001`-`011`) via `cmd/migrate`.
- **Frontend:** [React 19](https://react.dev/) (`19.3.1`), [TypeScript](https://www.typescriptlang.org/) (`7.1.2`), [Vite](https://vite.dev/) (`8.4.6`), [React Router](https://reactrouter.com/) (`8.5.5`), [TanStack Query v5](https://tanstack.com/query) (`@tanstack/react-query` `5.109.0`, dengan Devtools khusus mode `development`), [Tailwind CSS v4](https://tailwindcss.com/) (`4.3.5`, tema EMQX-Warm Emerald), ikon [Lucide React](https://lucide.dev/) (`1.96.0`), [Playwright](https://playwright.dev/) (`@playwright/test` `1.66.1`), serta [jsPDF](https://github.com/parallax/jsPDF) (`4.2.1`) dan [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable) (`5.0.9`) untuk ekspor langsung PDF Laporan Eksekutif A4 Landscape.
- **Keamanan & Ketahanan:** Hash kata sandi [`bcrypt`](https://pkg.go.dev/golang.org/x/crypto/bcrypt) (cost `12`), kebijakan kata sandi kuat (minimal 12 karakter, huruf kecil/besar, angka, simbol, tanpa spasi; diterapkan pada pembuatan/ganti/reset sandi tanpa membatasi login akun eksisting), pembatasan domain email (`@bekasikab.go.id` & `@gmail.com`), sesi JWT HS256 ([`golang-jwt/jwt/v5`](https://github.com/golang-jwt/jwt)) dalam cookie `HttpOnly` (`SameSite=Lax`) dengan revokasi seketika via `token_version` & `must_change_password`, proteksi CSRF (`X-PRIMA-CSRF: 1` + validasi `Origin`/`Sec-Fetch-Site` + `RequireContentType`), **In-Memory Sliding-Window Rate Limiter** (per-IP & per-username pada `POST /api/v1/auth/login` serta limiter per-user pada cek manual, proses berat, dan ekspor laporan; `429 TOO_MANY_REQUESTS` + header `Retry-After`), pembersihan cache frontend lintas-role (`queryClient.clear()`), penanganan error ramah pengguna & deteksi server offline (`useHealth`), CORS *allowlist* ketat, proteksi Anti-SSRF (dengan gerbang dev-only *fail-closed* `MONITOR_DEV_ALLOWLIST_HOSTS`), audit log *append-only* (`audit_logs`), kueri SQL terparameterisasi, serta sanitasi ekspor CSV.
- **CI/CD & Lingkungan Runtime:** Pipeline otomatis **GitHub Actions** (`.github/workflows/ci.yml`) untuk `go vet`, `go test -race`, `go build` 4 biner Go (`api`, `migrate`, `seed`, `mocksite`), `npm run typecheck`, `npm run build`, dan Playwright E2E multi-role. Lingkungan runtime lokal native **Windows (PowerShell)** (teruji di Node.js `v26.15.1` / `npm 12.2.3`).

---

## Struktur Direktori Utama

```text
PRIMA_KabBekasi/
├── .github/
│   └── workflows/
│       └── ci.yml                         # GitHub Actions CI paralel (Backend Go -race + Frontend TS/Vite)
├── README.md                              # Dokumentasi ringkas & panduan instalasi lokal
├── ARCHITECTURE.md                        # Spesifikasi teknis lengkap, ERD, algoritma, & katalog API
├── docs/
│   ├── Dokumentasi Program/               # 10 tangkapan layar aplikasi & Virtual Mock Website (1440x900)
│   └── Export Format/                     # Contoh keluaran ekspor PDF A4 Landscape & CSV UTF-8 BOM
├── migrations/                            # Skema & migrasi SQL PostgreSQL (berurutan 001-011)
│   ├── 001_init_schema.sql                # 6 tabel inti, constraint CHECK, index, & trigger append-only
│   ├── 002_health_checks_metadata.sql     # Penambahan kolom final_url & ssl_issuer pada health_checks
│   ├── 003_similarity_metadata.sql        # Metadata kategori, kata kunci beririsan, & status tinjauan Pilar 3
│   ├── 004_tickets_metadata.sql           # Sequence kode tiket, relasi lintas pilar, & indeks anti-duplikasi
│   ├── 005_users_management_and_sso.sql   # (Historis) Kolom email & indeks manajemen pengguna (kolom SSO dihapus di 011)
│   ├── 006_users_token_version.sql        # Kolom token_version untuk pencabutan sesi JWT seketika
│   ├── 007_audit_logs_and_password_policy.sql # Tabel audit_logs & flag must_change_password
│   ├── 008_health_checks_perf_indexes.sql # Indeks performa kueri riwayat health_checks
│   ├── 009_search_and_opd_indexes.sql     # Indeks pencarian & isolasi cakupan OPD
│   ├── 010_services_latest_health_denorm.sql # Denormalisasi status kesehatan terakhir di tabel services
│   └── 011_remove_sso.sql                 # Hapus total kolom/indeks SSO & kembalikan password_hash NOT NULL
├── backend/                               # REST API Server, CLI Migrator, Seeder, & Sandbox Mocksite (Go)
│   ├── .env.example                       # Template konfigurasi environment backend
│   ├── go.mod                             # Definisi modul & dependensi Go
│   ├── seed/
│   │   ├── pemdigi_katalog.csv            # Dataset 101 layanan digital Pemdigi lintas 21 OPD (kolom PIC dikosongkan)
│   │   └── sandbox_mock_services.csv      # 12 layanan uji virtual untuk skenario Pilar 1-4 (127.0.0.1:9090)
│   ├── cmd/
│   │   ├── api/main.go                    # Entry point HTTP server, scheduler opsional, & graceful shutdown
│   │   ├── migrate/main.go                # CLI runner migrasi SQL idempoten (001-011)
│   │   ├── seed/main.go                   # CLI pembuat akun admin awal & impor katalog CSV
│   │   └── mocksite/                      # Server Virtual Mock Website Sandbox (127.0.0.1:9090)
│   └── internal/
│       ├── auth/                          # Konstanta RBAC, JWT HS256 manager, & context identity
│       ├── config/                        # Pemetaan & validasi konfigurasi .env / OS environment
│       ├── database/                      # Konfigurasi connection pool PostgreSQL (pgxpool)
│       ├── httpx/                         # Helper envelope JSON, DecodeJSON, sanitasi error teknis, & 15 kode error (+request_id)
│       ├── middleware/                    # Auth (live token_version), EnforcePasswordChanged, RBAC, CSRF, Content-Type, Rate Limiters (429), CORS (+Retry-After), logging, recoverer, security headers
│       ├── monitor/                       # Anti-SSRF DialContext, HTTP/TLS checker, & detektor anomali konten
│       ├── hygiene/                       # Engine audit deterministik Data Hygiene (7 aturan & skor 0-100)
│       ├── similarity/                    # Engine TF-IDF Cosine + Jaccard murni Go & stopword pemerintahan
│       ├── notifier/                      # Kontrak Notifier & adapter Telegram Bot API non-blocking (anti-spam cooldown)
│       ├── router/                        # Registrasi middleware global & seluruh 42 route /api/v1
│       ├── handler/                       # Lapisan HTTP handler untuk seluruh modul API
│       ├── service/                       # Logika bisnis, worker pool, state machine tiket, & ekspor CSV
│       └── repository/                    # Kueri SQL PostgreSQL terparameterisasi & transaksi atomik
└── frontend/                              # Single Page Application (React + TypeScript + Vite)
    ├── .env.example                       # Template konfigurasi base URL API frontend
    ├── index.html                         # Dokumen utama, Google Fonts, favicon PRIMA, & judul PRIMA KABUPATEN BEKASI
    ├── package.json                       # Script & dependensi npm frontend (termasuk jspdf & jspdf-autotable)
    ├── vite.config.ts                     # Konfigurasi Vite + Tailwind CSS v4 (port tetap 5173)
    ├── public/                            # Aset statis, logo resmi PRIMA, & logo Diskominfosantik
    └── src/
        ├── main.tsx                       # Bootstrap QueryClientProvider (TanStack Query v5) & Devtools (dev-only)
        ├── App.tsx                        # Definisi rute aplikasi, AuthProvider, ToastProvider, & ProtectedRoute
        ├── config/                        # Validasi env frontend & konfigurasi menu navigasi sidebar
        ├── hooks/                         # Shared utility hooks (useDebouncedValue.ts, useScrollToError.ts)
        ├── lib/                           # API client terpusat, error-messages.ts, query-client.ts, query-keys.ts, safe-url.ts, & formatter WIB
        ├── types/                         # Tipe TypeScript envelope respons API
        ├── components/
        │   ├── layout/                    # Kerangka AppLayout (+banner offline useHealth), Sidebar tetap, & Header
        │   └── ui/                        # ErrorAlert.tsx, ErrorBoundary.tsx, Toast.tsx, & CursorLogoTrail.tsx
        ├── features/
        │   ├── reports/                   # api.ts (CSV UTF-8 BOM & JSON PDF) & exportExecutivePdf.ts (PDF A4 Landscape)
        │   └── <domain>/                  # Feature slices: api.ts, queries.ts (TanStack Query), types.ts, validation.ts, & components/
        └── pages/                         # Halaman orkestrator tipis: Login, Ganti Sandi, Dashboard, Katalog, Detail Layanan, Hygiene, Kemiripan, Tiket, & Manajemen Pengguna
```

---

## Panduan Instalasi Lokal

Seluruh perintah di bawah ini dirancang untuk dijalankan langsung pada **Windows PowerShell**.

### 1. Prasyarat
Pastikan perangkat telah terpasang:
- **Go** versi `1.27.5` (atau sesuai `backend/go.mod`)
- **Node.js** versi `20+` beserta **npm** (teruji di Node.js `v26.15.1` / `npm 12.2.3`)
- **PostgreSQL** versi `14+` beserta utilitas CLI `psql` yang terdaftar di `PATH` (teruji di PostgreSQL `19.0`)
- **Git**

### 2. Kloning Repositori
```powershell
git clone -b main https://github.com/RaflinMadani/PRIMA_KabBekasi.git
cd PRIMA_KabBekasi
```

### 3. Persiapan Database PostgreSQL & Konfigurasi `.env`
Buat role dan database `prima_db`:

```powershell
psql -U postgres -c "CREATE ROLE prima LOGIN PASSWORD 'ganti_password_ini';"
psql -U postgres -c "CREATE DATABASE prima_db OWNER prima;"
```

Salin template `.env.example` pada masing-masing direktori:

```powershell
Copy-Item backend\.env.example backend\.env
Copy-Item frontend\.env.example frontend\.env
```

Buka `backend\.env` dan sesuaikan minimal variabel wajib berikut (`JWT_SECRET` wajib minimal **32 karakter**):

```env
APP_ENV=development
HTTP_ADDR=:8080
DATABASE_URL=postgres://prima:ganti_password_ini@localhost:5432/prima_db?sslmode=disable
CORS_ALLOWED_ORIGINS=http://localhost:5173
JWT_SECRET=ganti_dengan_secret_acak_minimal_32_karakter
JWT_TTL_HOURS=24
AUTH_RATE_LIMIT_MAX=5
AUTH_RATE_LIMIT_WINDOW_SECONDS=60
AUTH_RATE_LIMIT_TRUST_PROXY=false
MONITOR_ENABLED=false
TELEGRAM_ENABLED=false
```

> Untuk mengaktifkan notifikasi otomatis Telegram (Pilar 1 & Pilar 4), atur `TELEGRAM_ENABLED=true`, `TELEGRAM_BOT_TOKEN`, dan `TELEGRAM_CHAT_ID` (dukungan grup/supergroup negatif `-100...` dan opsional `TELEGRAM_THREAD_ID`, `TELEGRAM_COOLDOWN_MINUTES`, `TELEGRAM_SSL_WARN_DAYS`, `TELEGRAM_APP_BASE_URL`). Lihat `backend/.env.example` dan `ARCHITECTURE.md` untuk detail validasi keamanan & contoh endpoint admin.

Pastikan isi `frontend\.env` mengarah ke alamat REST API backend lokal:

```env
VITE_API_BASE_URL=http://localhost:8080/api/v1
```

### 4. Migrasi Skema (`001`-`011`) & Seeding Awal
Jalankan migrasi skema secara idempoten melalui CLI `cmd/migrate`, lalu jalankan seeder untuk membuat akun awal `admin_kominfo` sekaligus mengimpor dataset 101 layanan Pemdigi lintas 21 OPD:

```powershell
cd backend
go run ./cmd/migrate -dir ../migrations
go run ./cmd/seed -csv seed/pemdigi_katalog.csv
```

> Bila hanya ingin membuat akun admin tanpa mengimpor CSV, jalankan `go run ./cmd/seed`. Secara default impor CSV dilewati jika tabel `services` sudah berisi data (tambahkan `-force-csv` untuk memaksa impor ulang). Tersedia pula flag darurat `-reset-admin-password` untuk mereset sandi `admin_kominfo` via `RESET_ADMIN_PASSWORD` atau stdin.
> Kolom `pic_name` dan `pic_contact` pada `backend/seed/pemdigi_katalog.csv` sengaja dikosongkan (tanpa data PIC/nomor telepon fiktif), sehingga pemindaian awal Pilar 2 (*Data Hygiene*) secara akurat menandai `missing_pic` pada seluruh 101 layanan hingga data PIC resmi diisi oleh masing-masing OPD/Diskominfosantik.
> Untuk pengujian E2E multi-role (opt-in, **bukan** untuk produksi), tambahkan flag `-e2e-users` agar akun uji `tim_csirt` (`csirt_e2e`) dan `operator_opd` (`operator_e2e`) ikut dibuat secara idempoten.

### 5. Menjalankan Backend & Frontend
Buka **dua jendela PowerShell terpisah**:

**Terminal 1 (Backend API - Go):**
```powershell
cd backend
go run ./cmd/api
```
- Endpoint pemeriksaan kesehatan API: `http://localhost:8080/api/v1/health`

**Terminal 2 (Frontend SPA - Vite):**
```powershell
cd frontend
npm install
npm run dev
```
- Alamat aplikasi web PRIMA: `http://localhost:5173`

### 6. Opsional: Menjalankan Virtual Mock Website Sandbox (Development)
Untuk demonstrasi atau pengujian deterministik seluruh skenario Pilar 1-4 tanpa bergantung pada situs eksternal:
1. Tambahkan `MONITOR_DEV_ALLOWLIST_HOSTS=127.0.0.1:9090` pada `backend\.env` (hanya aktif saat `APP_ENV=development`), lalu mulai ulang `go run ./cmd/api`.
2. Jalankan server sandbox di terminal terpisah dan (opsional) impor 12 layanan uji virtual:

```powershell
cd backend
go run ./cmd/seed -csv seed/sandbox_mock_services.csv
go run ./cmd/mocksite
```
- Panel kontrol sandbox: `http://127.0.0.1:9090/control`

### 7. Opsional: Notifikasi Otomatis Telegram (Backend API)
PRIMA menyediakan integrasi Telegram Bot API non-blocking dengan anti-spam cooldown (`TELEGRAM_COOLDOWN_MINUTES`, default 30 menit) untuk:
- **Pilar 1 (Monitoring):** layanan `down`, `anomaly` (urgensi tinggi & rekomendasi eskalasi `BEKASIKAB-CSIRT`), pemulihan (`recovery` dari `down`/`anomaly` → `up` yang mereset cooldown), dan peringatan sertifikat SSL (`<= TELEGRAM_SSL_WARN_DAYS`, default 14 hari).
- **Pilar 4 (Tiket):** pembuatan tiket prioritas `high`/`critical`, kategori `content_anomaly`, atau eskalasi langsung `bekasikab_csirt`; eskalasi baru ke `bekasikab_csirt`; serta penyelesaian (`resolved`) tiket `bekasikab_csirt`/`critical`.

Tersedia 2 endpoint administrasi khusus role `admin_kominfo` (`operator_opd` dan `tim_csirt` ditolak `403 Forbidden`):

```powershell
# 1. Cek status konfigurasi Telegram (tidak pernah mengembalikan bot_token)
curl.exe -b cookies.txt http://localhost:8080/api/v1/notifications/telegram/status

# 2. Kirim pesan uji sinkron ke grup/chat Telegram (wajib header anti-CSRF pada request mutasi)
curl.exe -X POST -H "X-PRIMA-CSRF: 1" -b cookies.txt http://localhost:8080/api/v1/notifications/telegram/test
```

Contoh respons `GET /api/v1/notifications/telegram/status`:
```json
{
  "success": true,
  "message": "Status notifikasi Telegram berhasil diambil",
  "data": {
    "enabled": true,
    "configured": true,
    "chat_id_masked": "-100****789",
    "cooldown_minutes": 30,
    "ssl_warn_days": 14
  },
  "meta": null
}
```

### 8. Menjalankan Pengujian Unit, Build, & E2E Playwright (Multi-Role)
Jalankan seluruh unit test backend (`go vet`, detektor *race condition*, kompilasi 4 biner Go), verifikasi tipe & build frontend, serta pengujian End-to-End **Playwright** multi-role (`admin_kominfo`, `tim_csirt`, `operator_opd`) yang juga otomatis berjalan di GitHub Actions CI (`.github/workflows/ci.yml`):

```powershell
# 1. Pengujian & build backend (go vet, unit test -race, & 4 biner)
cd backend
go vet ./...
go test -race -count=1 ./...
go build ./cmd/api ./cmd/migrate ./cmd/seed ./cmd/mocksite

# 2. Verifikasi typecheck & production build frontend
cd ..\frontend
npm run typecheck
npm run build
```

**Menjalankan Playwright E2E secara lokal (deterministik & offline-safe):**
1. Siapkan database PostgreSQL ter-migrasi `001`–`011` lalu seed akun uji multi-role + 12 layanan sandbox:
   ```powershell
   cd backend
   go run ./cmd/migrate -dir ../migrations
   go run ./cmd/seed -e2e-users -csv ./seed/sandbox_mock_services.csv
   ```
2. Jalankan `mocksite` (`127.0.0.1:9090`), opsional mock server Telegram (`node frontend/e2e/telegram-mock-server.mjs` pada `127.0.0.1:18081`), `api` (`APP_ENV=development`, `MONITOR_ENABLED=false`, `MONITOR_DEV_ALLOWLIST_HOSTS=127.0.0.1:9090`, `AUTH_RATE_LIMIT_MAX=100`, serta env `TELEGRAM_*` bila ingin memverifikasi webhook Telegram E2E), dan frontend (`npm run preview -- --host localhost --port 5173 --strictPort`).
3. Instal browser Chromium Playwright (sekali saja) lalu jalankan seluruh 7 spec E2E:
   ```powershell
   cd frontend
   npx playwright install chromium
   npm run test:e2e
   ```
   Tersedia pula `npm run test:e2e:headed` (mode terlihat) dan `npm run test:e2e:ui` (Playwright UI Mode).

---

## Kredensial Dasbor (Demo / Development Mode)

CLI `go run ./cmd/seed` secara default hanya membuat satu akun administrator awal menggunakan nilai dari `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD`, dan `SEED_ADMIN_FULL_NAME` di `backend/.env`. Bila dijalankan dengan flag opt-in `-e2e-users` (khusus pengujian lokal/CI), seeder juga membuat 2 akun uji multi-role tambahan:

| Username | Password Default | Peran (Role) | Unit / OPD | Flag Seeder |
|----------|------------------|--------------|------------|-------------|
| `admin` | `AdminPRIMA2026!` | `admin_kominfo` | Diskominfosantik Kabupaten Bekasi | Default |
| `csirt_e2e` | `CsirtPRIMA2026!` | `tim_csirt` | BEKASIKAB-CSIRT | Opt-in `-e2e-users` |
| `operator_e2e` | `OperatorPRIMA2026!` | `operator_opd` | Dinas Komunikasi, Informatika, Persandian dan Statistik | Opt-in `-e2e-users` |

> **Peringatan Keamanan:** Kredensial di atas beserta contoh `JWT_SECRET` hanya diperuntukkan bagi pengembangan, demonstrasi lokal, dan pengujian CI. Jangan pernah mengaktifkan `-e2e-users` di lingkungan produksi; segera ganti `JWT_SECRET`, kata sandi database PostgreSQL, dan kata sandi akun `admin` serta atur `APP_ENV=production`.

---

## Dokumentasi Teknis Lengkap

Untuk pembahasan teknis yang menyeluruh (mencakup arsitektur tingkat tinggi, *Architecture Decision Records* (ADR), skema ERD dan detail seluruh 7 tabel inti PostgreSQL, bedah matematis & alur kerja keempat pilar, integrasi notifikasi Telegram, matriks RBAC, katalog lengkap 42 endpoint REST `/api/v1` beserta 15 kode error, arsitektur frontend TanStack Query v5, penanganan error ramah pengguna & deteksi offline, serta strategi pengujian unit + Playwright E2E multi-role dan GitHub Actions CI), silakan merujuk langsung ke:

- **[ARCHITECTURE.md](./ARCHITECTURE.md)** (spesifikasi teknis lengkap)

---

## Lisensi

Dikembangkan secara khusus untuk mendukung inisiatif tata kelola layanan digital, audit inventaris aplikasi, keamanan layanan web, dan rasionalisasi **Sistem Pemerintahan Berbasis Elektronik (SPBE)** di lingkungan **Dinas Komunikasi, Informatika, Persandian dan Statistik (Diskominfosantik) Pemerintah Kabupaten Bekasi**.
