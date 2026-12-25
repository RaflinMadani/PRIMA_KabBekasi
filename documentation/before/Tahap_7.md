# PRIMA: Arsitektur Sistem (Tahap 7)

**PRIMA** (Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi) adalah sistem tata kelola
dan pemantauan kesehatan layanan digital Pemerintah Kabupaten Bekasi (katalog ±102 layanan Pemdigi),
dikembangkan untuk Diskominfosantik Kabupaten Bekasi.

> Dokumen ini merupakan pembaruan dari [Tahap_6.md](./Tahap_6.md) berdasarkan implementasi pada
> branch `Tahap_7` (mengacu pada spesifikasi iterasi [PRD_V2.md.md](../PRD_V2.md.md)).
> Catatan historis tetap berlaku: `database.sql` di commit `9ff2463` adalah dump MySQL prototipe lama
> (AppPulse) dan **bukan** bagian arsitektur PRIMA. Katalog 102 layanan Pemdigi dan daftar 21 OPD
> telah diekstrak ke `backend/seed/pemdigi_katalog.csv` (tanpa kolom simulasi) untuk seeding & uji impor CSV.

## 1. Progres Tahapan & Empat Pilar

| Tahap / Pilar | Ringkasan | Status |
|---------------|-----------|--------|
| Tahap 1: Pondasi | Skema PostgreSQL (6 tabel inti), REST API `/health`, CORS, layout SPA & API client | Selesai |
| Tahap 2: Auth RBAC & Katalog Layanan | Login/Logout/Me JWT `HttpOnly` cookie (`bcrypt`), RBAC 3 role, seeder CLI, CRUD `/services`, Import CSV Pemdigi | Selesai |
| Tahap 3: Pilar 1 (External Health Check) | Worker pool Go terbatas + scheduler opsional, HTTP/TLS & SSL expiry check, deteksi anomali judul/kata terlarang (batas 256 KB), proteksi Anti-SSRF, dashboard KPI nyata & halaman detail layanan | Selesai |
| Tahap 4: Pilar 2 (Data Hygiene Audit) | Engine audit deterministik (URL kosong/tidak valid, duplikat URL/nama ternormalisasi, PIC kosong, deskripsi pendek/kosong, URL mati, metadata mismatch), Data Hygiene Score (0–100) keseluruhan & per OPD, halaman `/hygiene` & KPI Dashboard | Selesai |
| Tahap 4: Pilar 3 (Penyaring Kemiripan Fungsi) | Engine teks murni Go (stopword pemerintahan & Pemkab Bekasi, TF-IDF + Cosine & Jaccard, `shared_keywords`, klasifikasi duplikat/copy-paste/irisan), UPSERT mempertahankan review manusia, halaman `/similarity` | Selesai |
| Tahap 5: Pilar 4 (Tiket, Eskalasi CSIRT, Audit Trail & Laporan) | State machine `open → in_progress → resolved → closed`, eskalasi BEKASIKAB-CSIRT, audit trail append-only (`ticket_logs`), anti-duplikasi tiket aktif (`409 Conflict`), RBAC 3 role, integrasi 1-klik antar pilar, ekspor CSV UTF-8 BOM & Cetak Laporan Eksekutif | Selesai |
| Tahap 6: Perbaikan 409 Conflict Tiket, Pembersihan UI & Polish UX | Konsistensi respons `409 Conflict` (`existing_ticket_id` & `existing_ticket_code`) pada pengecekan awal maupun unique violation PostgreSQL `23505`, modal buat tiket dengan auto-scroll ke banner error/conflict & tombol navigasi **"Buka Tiket yang Ada"**, penghapusan jargon teknis/duplikasi identitas/kode mentah `snake_case`, penyederhanaan Ekspor Laporan, standardisasi waktu pengamatan WIB (`Pengamatan : DD Mmm YYYY, HH.mm`), sidebar tetap setinggi layar (`select-none`) dengan logo Diskominfosantik, serta favicon & judul tab `PRIMA KABUPATEN BEKASI` | Selesai |
| Tahap 7: Virtual Mock Website (Sandbox), Redesign Konsol EMQX-Warm Emerald, & Integrasi Logo Resmi PRIMA | Penambahan server sandbox terpisah `cmd/mocksite` (`127.0.0.1:9090`) dengan 11 endpoint uji & panel kontrol real-time, gerbang Anti-SSRF khusus dev (`MONITOR_DEV_ALLOWLIST_HOSTS`, fail-closed), seed `sandbox_mock_services.csv`, redesign menyeluruh frontend & mocksite dengan palet EMQX-Warm Emerald (`@theme` Tailwind CSS v4 + tipografi 3 font + standar aksesibilitas WCAG AA), sistem `ToastProvider` & `CursorLogoTrail`, serta integrasi aset logo resmi PRIMA (`logo-prima.png`, `logo-prima-mark.png`, `favicon-prima.png`) dengan pemisahan identitas terhadap logo Diskominfo | Selesai |

Pengerjaan dilakukan per **vertical slice**, yaitu satu fitur utuh dari konfigurasi, backend/test,
sampai UI sebelum lanjut ke fitur berikutnya.

### Ringkasan Perubahan Dibanding Tahap 6

| Area | Kondisi di `Tahap_6.md` | Pembaruan pada `Tahap_7` |
|------|-------------------------|--------------------------|
| **Lingkungan Uji Analitik (Sandbox)** | Pengujian Pilar 1–4 hanya mengandalkan situs OPD eksternal atau unit test internal | Ditambahkan biner lokal terpisah `backend/cmd/mocksite/` (`main.go`, `templates.go`, `main_test.go`) di `127.0.0.1:9090` dengan panel kontrol `/control`, API `GET/POST /api/control`, 11 skenario `/sites/*`, dan CSV seed khusus `backend/seed/sandbox_mock_services.csv` (12 layanan uji lintas Pilar 1–4) |
| **Kebijakan Anti-SSRF (Dev vs Prod)** | Seluruh loopback diblokir mutlak tanpa pengecualian konfigurasi dev | Ditambahkan `MONITOR_DEV_ALLOWLIST_HOSTS` (default kosong) di `config.go`, `ssrf.go`, `checker.go`, dan `cmd/api/main.go`. Hanya mengizinkan `host:port` loopback saat `APP_ENV=development`; `config.Load()` langsung gagal (fail-fast) bila terisi di `APP_ENV=production` atau berisi host non-loopback. Fungsi package-level `ValidateURL` & `SafeDialContext` tetap ketat |
| **Sistem Desain & Tipografi Frontend** | Palet campuran `slate-*` / `sky-*`, gradien biru-slate pada `LoginPage`, warna SVG hardcoded biru pada `LatencyChart` | Seluruh token warna & tipografi dipusatkan di blok `@theme` pada `frontend/src/index.css` (EMQX-Warm Emerald: canvas `#F7F6F2`, surface `#FFFDF9`, sidebar `#182320`, aksen `#0B7B5E`, status semantik WCAG AA >= 4.5:1) dengan pasangan Google Fonts `Plus Jakarta Sans`, `IBM Plex Sans`, dan `JetBrains Mono` di `frontend/index.html`. Seluruh 9 halaman, layout shell, komponen shared, SVG `LatencyChart`, dan 4 modal diperbarui seragam |
| **Komponen UI & Aksesibilitas** | Umpan balik aksi berbasis banner per halaman; tanpa skip-link global | Ditambahkan `frontend/src/components/ui/Toast.tsx` (`ToastProvider` + `useToast`) dan `CursorLogoTrail.tsx` (nonaktif otomatis di layar sentuh & `prefers-reduced-motion`). Ditambahkan `.skip-link`, fokus keyboard kontras tinggi (`:focus-visible`), `cursor: pointer` pada lapisan base, dukungan `prefers-reduced-motion`, dan penyederhanaan navigasi sidebar |
| **Identitas Visual & Logo Resmi PRIMA** | Favicon tab dan identitas memakai `/logo-diskominfo.png` + ikon `Radar` generik | Dibuat 3 aset turunan dari `logo-prima.jpeg`: `logo-prima.png` (`840×1024`), `logo-prima-mark.png` (`512×512`), dan `favicon-prima.png` (`192×192`). Logo PRIMA menjadi identitas utama di favicon (`index.html`), lencana pojok kiri atas `Sidebar.tsx`, jangkar utama `LoginPage.tsx` (`mix-blend-multiply`), kop cetak PDF `DashboardPage.tsx`, dan favicon SVG `cmd/mocksite/templates.go`; `/logo-diskominfo.png` dipertahankan sebagai identitas instansi di footer Sidebar, footer Login, dan `CursorLogoTrail` |
| **Skema Database & Kontrak `/api/v1`** | 6 tabel inti (4 migrasi SQL) & 28 endpoint REST `/api/v1` | **Tidak ada perubahan** migrasi database maupun breaking change pada kontrak `/api/v1` |

## 2. Tech Stack

| Lapisan | Pilihan | Alasan |
|---------|---------|--------|
| Runtime | Native Windows (PowerShell), tanpa Docker | Batasan lingkungan |
| Backend | Go + **chi v5** | Router kompatibel penuh `net/http`, tanpa magic, mudah dijelaskan |
| Sandbox Lokal | Go `net/http` + `html/template` (`cmd/mocksite`) | Biner mandiri terpisah dari `cmd/api`, tanpa build tool tambahan |
| Auth & Crypto | `golang-jwt/jwt/v5` + `golang.org/x/crypto/bcrypt` | JWT `HS256` di `HttpOnly` cookie & password hash bcrypt |
| DB driver | **pgx/v5** (`pgxpool`) | Driver native PostgreSQL, parameterized query bawaan, connection pool |
| Database | PostgreSQL lokal | Migrasi SQL manual di `migrations/` |
| Frontend | React + Vite + TypeScript + Tailwind CSS v4 (`@theme`) | SPA terpisah, komunikasi REST JSON, token desain terpusat tanpa `tailwind.config.js` |

## 3. Peta Folder

```text
PRIMA_KabBekasi/
├── README.md                          # Panduan ringkas repositori
├── ARCHITECTURE.md                    # Spesifikasi arsitektur teknis lengkap
├── documentation/
│   ├── PRD_V2.md.md                   # Spesifikasi iterasi v2 (Sandbox & Warm Console Redesign)
│   └── before/
│       ├── Tahap_1.md                 # Arsip arsitektur Tahap 1
│       ├── Tahap_2.md                 # Arsip arsitektur Tahap 2
│       ├── Tahap_3.md                 # Arsip arsitektur Tahap 3
│       ├── Tahap_4.md                 # Arsip arsitektur Tahap 4
│       ├── Tahap_5.md                 # Arsip arsitektur Tahap 5
│       ├── Tahap_6.md                 # Arsip arsitektur Tahap 6
│       └── Tahap_7.md                 # Dokumen ini (kondisi akhir Tahap 7)
├── migrations/
│   ├── 001_init_schema.sql            # Skema awal 6 tabel inti (dijalankan manual via psql)
│   ├── 002_health_checks_metadata.sql # Kolom final_url & ssl_issuer pada tabel health_checks
│   ├── 003_similarity_metadata.sql    # Kolom category, shared_keywords, description_cosine, same_url & status review similarity_pairs
│   └── 004_tickets_metadata.sql       # Sequence kode tiket, metadata lintas pilar & indeks anti-duplikasi tiket aktif
├── backend/
│   ├── .env.example                   # Template konfigurasi termasuk MONITOR_DEV_ALLOWLIST_HOSTS
│   ├── go.mod
│   ├── seed/
│   │   ├── pemdigi_katalog.csv        # 102 katalog layanan Pemdigi lintas 21 OPD
│   │   └── sandbox_mock_services.csv  # 12 layanan uji virtual untuk skenario Pilar 1–4 (127.0.0.1:9090)
│   ├── cmd/
│   │   ├── api/main.go                # Entry point server HTTP produksi (graceful shutdown + gate dev allowlist)
│   │   ├── seed/main.go               # CLI seeder akun admin_kominfo awal & impor CSV opsional
│   │   └── mocksite/                  # Server Virtual Mock Website (Analytics Test Sandbox, 127.0.0.1:9090)
│   │       ├── main.go                # State runtime thread-safe, routing /control, /api/control, & 11 /sites/*
│   │       ├── templates.go           # Template HTML/CSS/JS mandiri EMQX-Warm Emerald + favicon SVG PRIMA
│   │       └── main_test.go           # Unit & integrasi test seluruh skenario terhadap monitor.Checker
│   └── internal/
│       ├── auth/                      # Konstanta role, JWT HS256 manager, & context identity
│       ├── config/                    # config.go & config_test.go (validasi env & MONITOR_DEV_ALLOWLIST_HOSTS)
│       ├── database/postgres.go       # Pembuatan pgxpool + batas pool & timeout
│       ├── httpx/response.go          # Helper response JSON standar (sukses / gagal) + kode error
│       ├── hygiene/                   # Engine audit deterministik Data Hygiene (Pilar 2) + normalisasi URL & skor
│       ├── middleware/
│       │   ├── auth.go                # RequireAuth (HttpOnly cookie JWT) & RequireRole
│       │   ├── cors.go                # CORS allowlist origin eksplisit + AllowCredentials
│       │   ├── logging.go             # Access log terstruktur (slog)
│       │   ├── recoverer.go           # Tangkap panic → response JSON 500
│       │   └── security_headers.go    # Header keamanan dasar
│       ├── monitor/                   # Anti-SSRF DialContext + ssrfPolicy dev-only, HTTP/TLS checker, <title> & deteksi anomali
│       ├── similarity/                # Engine teks murni Go: stopword pemerintahan, TF-IDF + Cosine & Jaccard (Pilar 3)
│       ├── router/router.go           # Rakit middleware + daftarkan route /api/v1
│       ├── handler/                   # HTTP layer: health, auth, services, monitoring, hygiene, similarity, tickets, reports
│       ├── service/                   # Logika bisnis, Import CSV, worker pool monitoring, audit hygiene, kemiripan, manajemen tiket & ekspor CSV UTF-8 BOM
│       └── repository/                # Akses data PostgreSQL (health, users, services, health_checks, hygiene, similarity, tickets)
└── frontend/
    ├── .env.example                   # VITE_API_BASE_URL
    ├── index.html                     # Judul tab PRIMA KABUPATEN BEKASI, Google Fonts, favicon /favicon-prima.png, apple-touch-icon, theme-color
    ├── public/
    │   ├── logo-prima.jpeg            # Sumber logo resmi PRIMA (2048×2048)
    │   ├── logo-prima.png             # Lockup penuh PRIMA transparan (840×1024, LoginPage)
    │   ├── logo-prima-mark.png        # Potongan simbol P transparan 1:1 (512×512, Sidebar & kop cetak PDF)
    │   ├── favicon-prima.png          # Favicon persegi membulat 1:1 (192×192, tab browser)
    │   └── logo-diskominfo.png        # Identitas instansi Diskominfosantik (footer Sidebar, footer Login, CursorLogoTrail)
    ├── vite.config.ts
    └── src/
        ├── index.css                  # Blok @theme Tailwind v4 (EMQX-Warm Emerald), base a11y, skip-link, reduced-motion, @media print
        ├── main.tsx / App.tsx         # Bootstrap, AuthProvider, ToastProvider, CursorLogoTrail, ProtectedRoute & route
        ├── config/env.ts              # Baca & validasi env frontend
        ├── config/navigation.ts       # Definisi 5 menu datar sidebar (Dashboard, Katalog Layanan, Audit, Kemiripan, Tiket)
        ├── lib/api-client.ts          # API client terpusat (JSON & FormData, cookie, ApiError + details, handler 401)
        ├── lib/format-date.ts         # Helper terpusat format tanggal & waktu pengamatan WIB (DD Mmm YYYY, HH.mm)
        ├── types/api.ts               # Tipe envelope response standar
        ├── features/
        │   ├── auth/                  # AuthContext, ProtectedRoute, login/logout/me API
        │   ├── health/                # Slice "health": tipe, pemanggil API, hook
        │   ├── hygiene/               # Slice "hygiene": tipe & pemanggil API Pilar 2
        │   ├── monitoring/            # Slice "monitoring": API, HealthStatusBadge, LatencyChart (palet warm emerald)
        │   ├── reports/               # Helper unduhan CSV UTF-8 BOM (services, similarity, tickets)
        │   ├── services/              # Slice "services": API, ServiceFormModal, ImportCsvModal
        │   ├── similarity/            # Slice "similarity": tipe, API & SimilarityReviewModal Pilar 3
        │   └── tickets/               # Slice "tickets": tipe, API, TicketBadges & CreateTicketModal 1-klik lintas pilar
        ├── components/
        │   ├── layout/                # AppLayout (skip-link & print), Sidebar (logo PRIMA + Diskominfo), Header (status server & Logout)
        │   └── ui/                    # Toast.tsx (notifikasi terpusat) & CursorLogoTrail.tsx (siluet kursor opsional)
        └── pages/                     # LoginPage, DashboardPage (+ kop cetak PDF berlogo PRIMA), ServicesPage, ServiceDetailPage, DataHygienePage, SimilarityPage, TicketsPage, TicketDetailPage, NotFoundPage
```

Aturan lapisan backend tetap sama dengan [Tahap_6.md](./Tahap_6.md): `handler` → `service` → `repository`.
Handler tidak menyentuh database, repository tidak tahu soal HTTP, dan service bergantung pada **interface**
sehingga mudah diuji.

## 4. Standar Response & Endpoint API

Semua endpoint di bawah `/api/v1` pada server produksi (`cmd/api`) memakai envelope JSON yang sama
dengan Tahap 1–6 (lihat `internal/httpx/response.go`).

**Sukses**
```json
{ "success": true, "message": "Layanan berjalan normal", "data": { }, "meta": null }
```
`meta` dipakai untuk info pagination, misalnya `{ "page": 1, "per_page": 20, "total": 102, "total_pages": 6 }`, dan bernilai `null` bila tidak relevan.

**Gagal**
```json
{ "success": false, "error": { "code": "DATABASE_UNAVAILABLE", "message": "Database tidak dapat dihubungi" } }
```

| Kode error | HTTP | Arti |
|------------|------|------|
| `BAD_REQUEST` | 400 | Payload / parameter tidak valid |
| `VALIDATION_ERROR` | 422 | Validasi field gagal |
| `UNAUTHORIZED` | 401 | Belum login / token tidak valid |
| `FORBIDDEN` | 403 | Role tidak berhak |
| `NOT_FOUND` | 404 | Resource / route tidak ada |
| `CONFLICT` | 409 | Proses bentrok atau duplikasi tiket aktif (menyertakan `error.details.existing_ticket_id` & `existing_ticket_code`) |
| `METHOD_NOT_ALLOWED` | 405 | Method HTTP salah |
| `DATABASE_UNAVAILABLE` | 503 | PostgreSQL tidak dapat dihubungi |
| `INTERNAL_ERROR` | 500 | Kesalahan tak terduga (detail hanya di log server) |

Pesan error internal (stack trace, pesan driver DB) **tidak pernah** dikirim ke klien, hanya ditulis ke log.

### 4.1 Endpoint REST API Utama (`/api/v1`, Tahap 1–7)

Seluruh 28 endpoint REST API dari Tahap 1–6 tetap berlaku penuh tanpa perubahan kontrak:

| Method & Path | Akses | Fungsi |
|---------------|-------|--------|
| `GET /api/v1/health` | Publik | Cek koneksi PostgreSQL & kesiapan 6 tabel inti |
| `POST /api/v1/auth/login` | Publik | Verifikasi `bcrypt` & set cookie JWT `HttpOnly` (`prima_session`) |
| `POST /api/v1/auth/logout` | Publik | Hapus cookie sesi |
| `GET /api/v1/auth/me` | `RequireAuth` | Ambil profil user yang sedang login |
| `GET /api/v1/services` | `RequireAuth` | Daftar layanan berpaginasi + status/latensi terakhir (`page`, `per_page`, `search`, `category`, `opd`, `lifecycle_status`, `health_status`, `include_archived`) |
| `GET /api/v1/services/opds` | `RequireAuth` | Daftar unik OPD untuk filter katalog |
| `GET /api/v1/services/{id}` | `RequireAuth` | Detail satu layanan beserta ringkasan kesehatan terakhir |
| `POST /api/v1/services` | `admin_kominfo`, `operator_opd` | Tambah layanan (`operator_opd` dibatasi OPD miliknya) |
| `PUT /api/v1/services/{id}` | `admin_kominfo`, `operator_opd` | Perbarui layanan (`operator_opd` dibatasi OPD miliknya) |
| `DELETE /api/v1/services/{id}` | `admin_kominfo`, `operator_opd` | Soft delete / arsip ke `lifecycle_status = 'diarsipkan'` |
| `POST /api/v1/services/import-csv` | `admin_kominfo` | Impor massal CSV (`multipart/form-data`, field `file`), mengizinkan duplikat nama/URL untuk audit Pilar 2 |
| `POST /api/v1/services/{id}/check` | `admin_kominfo`, `tim_csirt`, `operator_opd` | Jalankan health check manual untuk satu layanan (`operator_opd` dibatasi OPD miliknya) |
| `GET /api/v1/services/{id}/health-checks` | `RequireAuth` | Riwayat hasil health check terbaru untuk satu layanan (`page`, `per_page` / `limit`) |
| `POST /api/v1/health-checks/run-all` | `admin_kominfo`, `tim_csirt` | Picu pengecekan paralel seluruh layanan aktif via worker pool (anti-tumpang tindih, HTTP `202` / `409`) |
| `GET /api/v1/health-checks/status` | `RequireAuth` | Status & progres pengecekan massal yang sedang/terakhir berjalan |
| `GET /api/v1/dashboard/summary` | `RequireAuth` | Ringkasan KPI nyata (total aktif, UP/Lambat/DOWN/Belum Dicek, SSL kritis <30 hari, anomali konten, ringkasan tiket aktif & eskalasi CSIRT sesuai cakupan OPD, daftar layanan prioritas bermasalah) |
| `GET /api/v1/hygiene/summary` | `RequireAuth` | Skor kebersihan katalog (0–100), jumlah temuan per jenis isu, dan peringkat kebersihan per OPD (`operator_opd` dibatasi OPD miliknya) |
| `GET /api/v1/hygiene/issues` | `RequireAuth` | Daftar temuan Data Hygiene terpaginasi dengan filter `issue_type`, `opd_name`, dan `search` (`operator_opd` dibatasi OPD miliknya) |
| `POST /api/v1/similarity/run` | `admin_kominfo` | Hitung ulang kemiripan TF-IDF + Cosine & Jaccard seluruh layanan aktif (`UPSERT`, mempertahankan status review manusia) |
| `GET /api/v1/similarity/pairs` | `RequireAuth` | Daftar pasangan layanan mirip terpaginasi terurut skor tertinggi dengan filter `category`, `review_status`, dan `search` |
| `PATCH /api/v1/similarity/pairs/{id}/review` | `admin_kominfo` | Perbarui status tinjauan manusia (`perlu_ditinjau`, `duplikat_dikonfirmasi`, `irisan_rekomendasi_integrasi`, `beda_fungsi_abaikan`) beserta catatan |
| `GET /api/v1/tickets` | `RequireAuth` | Daftar tiket terpaginasi + ringkasan status dengan filter `status`, `priority`, `category`, `source`, `escalated_csirt`, `opd_name`, `service_id`, `search` (`operator_opd` dibatasi OPD miliknya) |
| `GET /api/v1/tickets/assignees` | `admin_kominfo`, `tim_csirt` | Daftar akun aktif yang dapat ditugaskan menangani tiket |
| `GET /api/v1/tickets/{id}` | `RequireAuth` | Detail satu tiket lengkap beserta kronologi Audit Trail append-only (`ticket_logs`) |
| `POST /api/v1/tickets` | `RequireAuth` | Buat tiket manual atau 1-klik dari temuan Pilar 1–3; proteksi anti-duplikasi tiket aktif (`409 Conflict` + ID tiket eksisting) & catat `ticket_logs` secara atomik |
| `PATCH /api/v1/tickets/{id}/status` | `RequireAuth` | Transisi status terkendali (`open → in_progress → resolved → closed`), eskalasi ke `bekasikab_csirt`, perubahan prioritas/assignee (catatan wajib saat eskalasi atau resolve) & audit trail atomik |
| `POST /api/v1/tickets/{id}/comments` | `RequireAuth` | Tambah catatan tindak lanjut / bukti perbaikan ke `ticket_logs` (append-only) |
| `GET /api/v1/reports/services.csv` | `RequireAuth` | Ekspor CSV UTF-8 BOM rekap katalog layanan, OPD, status kesehatan terakhir, latensi, dan sisa masa aktif SSL (`operator_opd` dibatasi OPD miliknya) |
| `GET /api/v1/reports/similarity.csv` | `admin_kominfo`, `tim_csirt` | Ekspor CSV UTF-8 BOM rekap pasangan kemiripan, skor Cosine/Jaccard, kategori, status review manusia, dan catatan |
| `GET /api/v1/reports/tickets.csv` | `RequireAuth` | Ekspor CSV UTF-8 BOM rekap daftar tiket, layanan terdampak, OPD, status, eskalasi CSIRT, dan waktu pembuatan/penyelesaian (`operator_opd` dibatasi OPD miliknya) |

### 4.2 Endpoint Virtual Mock Website (`cmd/mocksite`, Lokal Terpisah `127.0.0.1:9090`)

Berjalan sebagai biner terpisah untuk pengujian deterministik lokal (tidak pernah diikutkan dalam biner produksi `cmd/api`):

| Method & Path | Fungsi |
|---------------|--------|
| `GET /` | Redirect ke `/control` |
| `GET /health` | Status JSON kesiapan server `prima-mocksite` |
| `GET /control` | Panel kontrol web EMQX-Warm Emerald (Kontrol Cepat `/sites/dinamis`, Parameter Skenario, tabel 11 endpoint dengan tombol `Buka` & `Salin URL`) |
| `POST /control/update` | Fallback form standar untuk memperbarui state sandbox lalu redirect ke `/control?updated=1` |
| `GET /api/control` | Ambil snapshot konfigurasi runtime sandbox (`dynamic_mode`, `dynamic_anomaly_kind`, `dynamic_delay_ms`, `slow_delay_ms`, `down_status_code`) |
| `POST /api/control` | Ubah konfigurasi runtime sandbox secara real-time via JSON |
| `GET /sites/normal` | HTTP `200 OK` cepat & bersih (Pilar 1: `up`) |
| `GET /sites/lambat` | HTTP `200 OK` dengan delay terkendali default `3500 ms` (Pilar 1: `degraded`) |
| `GET /sites/down-500` | HTTP `500` / `503` / `404` sesuai konfigurasi (Pilar 1 `down`, Pilar 2 `dead_url`, Pilar 4 tiket `downtime`) |
| `GET /sites/anomali-judol` | HTTP `200 OK` berisi frasa uji judol terdaftar `analyzer.go` (Pilar 1 `anomaly`, Pilar 4 eskalasi BEKASIKAB-CSIRT) |
| `GET /sites/anomali-deface` | HTTP `200 OK` berisi penanda uji defacement terdaftar `analyzer.go` (Pilar 1 `anomaly`, Pilar 4 alur `tim_csirt`) |
| `GET /sites/salah-judul` | HTTP `200 OK` dengan `<title>Welcome to nginx!</title>` (Pilar 2: `metadata_mismatch`) |
| `GET /sites/redirect-loop` | Redirect berantai melebihi 5 hop (Pilar 1: proteksi `MaxRedirects`) |
| `GET /sites/dinamis` | Mode real-time `up` / `slow` / `down` / `anomaly` (`judol` atau `defacement`) untuk demo live & resolusi tiket |
| `GET /sites/duplikat-katalog` | HTTP `200 OK` bersih, dirujuk dua entri di `sandbox_mock_services.csv` (Pilar 2 `duplicate_url` & Pilar 3 `duplikat_entri`) |
| `GET /sites/persuratan-a` & `/sites/persuratan-b` | HTTP `200 OK` bersih, pasangan deskripsi serupa (Pilar 3 `indikasi_copy_paste`) |

## 5. Enam Tabel Inti Database

Tidak ada perubahan skema tabel maupun migrasi baru pada Tahap 7; seluruh 6 tabel inti dari Tahap 1–6 tetap digunakan:

| Tabel | Fungsi | Relasi utama |
|-------|--------|--------------|
| `users` | Akun & role (`admin_kominfo`, `tim_csirt`, `operator_opd`), password bcrypt | - |
| `services` | Katalog layanan digital (Pemdigi + inventaris internal) | `created_by` → `users` |
| `health_checks` | Riwayat hasil health check eksternal per layanan | `service_id` → `services` |
| `similarity_pairs` | Pasangan layanan mirip (cosine, jaccard) + status review manusia | `service_a_id`, `service_b_id` → `services`; `reviewed_by` → `users` |
| `tickets` | Tiket insiden / temuan + eskalasi | `service_id` → `services`; `health_check_id` → `health_checks`; `reporter_id`, `assignee_id` → `users` |
| `ticket_logs` | Audit trail append-only per tiket | `ticket_id` → `tickets`; `actor_id` → `users` |

Keputusan desain penting tetap dipertahankan:
- **Kolom `url` & `name` di `services` sengaja TIDAK unik** agar data kotor tetap dapat masuk untuk diaudit oleh Pilar 2.
- Nilai enum memakai `CHECK` constraint (bukan `CREATE TYPE ... ENUM`).
- `similarity_pairs` memaksa `service_a_id < service_b_id`.
- `ticket_logs` dilindungi trigger PostgreSQL agar tidak bisa di-`UPDATE`/`DELETE`, dan tiket yang sudah memiliki log dilindungi `ON DELETE RESTRICT`.
- OPD sementara disimpan sebagai atribut teks (`opd_name`).

## 6. Keamanan Dasar

- SQL selalu parameterized (`$1, $2, ...` via pgx), tanpa penggabungan string query.
- Password di-hash dengan `bcrypt` (`bcrypt.DefaultCost`).
- Auth memakai JWT `HS256` di **HttpOnly cookie** (`SameSite=Lax`, `Secure` otomatis aktif saat `APP_ENV=production`). Frontend mengirim `credentials: "include"`.
- Otorisasi berbasis role via middleware `RequireAuth` & `RequireRole` (`admin_kominfo`, `tim_csirt`, `operator_opd`).
- CORS memakai allowlist origin eksplisit dari `CORS_ALLOWED_ORIGINS` dengan `Access-Control-Allow-Credentials: true`. Wildcard `*` ditolak saat startup.
- Worker HTTP (Pilar 1) memblokir IP privat, loopback, link-local/cloud metadata, multicast, unspecified, serta IPv4-mapped IPv6 via `net/netip` sebelum `DialContext` dan pada setiap hop HTTP redirect (maks. 5 redirect, hanya `http`/`https`). Pembacaan body dibatasi maksimal 256 KB.
- **Gerbang Dev Allowlist Anti-SSRF (Tahap 7):** Variabel opsional `MONITOR_DEV_ALLOWLIST_HOSTS` (contoh `127.0.0.1:9090`, default kosong) bersifat *fail-closed*: hanya mengizinkan `host:port` loopback (`127.0.0.1`, `localhost`, `[::1]`), divalidasi di 3 titik (`ValidateURL`, `CheckRedirect`, dan `DialContext`), ditolak saat startup oleh `config.Load()` apabila `APP_ENV=production` atau berisi host non-loopback, dan tidak pernah diteruskan oleh `cmd/api/main.go` saat mode produksi. Fungsi package-level `monitor.ValidateURL` dan `monitor.SafeDialContext` tetap memblokir seluruh loopback secara ketat.
- Scheduler monitoring otomatis nonaktif secara default di dev (`MONITOR_ENABLED=false`) dan dapat diaktifkan lewat `.env` (`MONITOR_INTERVAL_MINUTES=30`, `MONITOR_WORKERS=8`, `MONITOR_TIMEOUT_SECONDS=15`, `MONITOR_SLOW_MS=3000`).
- HTTP server memakai timeout (`ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, `IdleTimeout`).
- Audit trail `ticket_logs` dilindungi trigger PostgreSQL `trg_ticket_logs_append_only` dan constraint `ON DELETE RESTRICT`. Duplikasi tiket aktif pada `(service_id, category)` dijaga di aplikasi sekaligus partial unique index `uq_tickets_active_service_category`.
- Ekspor CSV memakai `encoding/csv` murni Go dengan prefix UTF-8 BOM (`\xEF\xBB\xBF`) serta sanitasi teks terhadap CSV formula injection.

## 7. Menjalankan Secara Lokal (Windows / PowerShell)

```powershell
# 1. Database (sekali saja): jalankan sebagai superuser postgres
psql -U postgres -c "CREATE ROLE prima LOGIN PASSWORD 'ganti_password_ini';"
psql -U postgres -c "CREATE DATABASE prima_db OWNER prima;"
psql -U prima -d prima_db -f migrations/001_init_schema.sql
psql -U prima -d prima_db -f migrations/002_health_checks_metadata.sql
psql -U prima -d prima_db -f migrations/003_similarity_metadata.sql
psql -U prima -d prima_db -f migrations/004_tickets_metadata.sql

# 2. Backend: konfigurasi, test, seed awal, lalu jalankan API
cd backend
Copy-Item .env.example .env                     # sesuaikan DATABASE_URL & JWT_SECRET (>= 32 karakter)
go test ./...                                   # jalankan seluruh unit test backend (termasuk mocksite & Anti-SSRF)
go run ./cmd/seed -csv seed/pemdigi_katalog.csv # buat akun admin_kominfo awal + impor 102 layanan Pemdigi
go run ./cmd/api                                # http://localhost:8080/api/v1/health

# 3. Frontend (terminal lain)
cd frontend
Copy-Item .env.example .env
npm install
npm run typecheck
npm run dev                                     # http://localhost:5173

# 4. Opsional: Virtual Mock Website Sandbox (untuk demo/uji deterministik Pilar 1-4 di dev)
# Pastikan APP_ENV=development dan MONITOR_DEV_ALLOWLIST_HOSTS=127.0.0.1:9090 di backend/.env
cd backend
go run ./cmd/seed -csv seed/sandbox_mock_services.csv  # opsional: tambah 12 layanan sandbox ke katalog
go run ./cmd/mocksite                                  # panel kontrol: http://127.0.0.1:9090/control
```

Akun awal hasil seeder (jika `SEED_ADMIN_USERNAME`/`SEED_ADMIN_PASSWORD` tidak diset di `.env`):
- **Username**: `admin`
- **Password**: `AdminPRIMA2026!` *(segera ubah untuk lingkungan produksi)*
