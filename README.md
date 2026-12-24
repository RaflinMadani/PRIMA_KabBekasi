# PRIMA — Arsitektur Sistem

**PRIMA** (Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi) adalah sistem tata kelola
dan pemantauan kesehatan layanan digital Pemerintah Kabupaten Bekasi (katalog ±102 layanan Pemdigi),
dikembangkan untuk Diskominfosantik Kabupaten Bekasi.

> Catatan: `database.sql` di commit `9ff2463` adalah dump MySQL prototipe lama (AppPulse) dan **bukan**
> bagian arsitektur PRIMA. Katalog 102 layanan Pemdigi dan daftar 21 OPD darinya telah diekstrak ke
> `backend/seed/pemdigi_katalog.csv` (tanpa kolom simulasi) untuk keperluan seeding & uji impor CSV.

## 1. Progres Tahapan & Empat Pilar

| Tahap / Pilar | Ringkasan | Status |
|---------------|-----------|--------|
| Tahap 1 — Pondasi | Skema PostgreSQL (6 tabel inti), REST API `/health`, CORS, layout SPA & API client | Selesai |
| Tahap 2 — Auth RBAC & Katalog Layanan | Login/Logout/Me JWT `HttpOnly` cookie (`bcrypt`), RBAC 3 role, seeder CLI, CRUD `/services`, Import CSV Pemdigi | Selesai |
| Tahap 3 — Pilar 1: External Health Check | Worker pool Go terbatas + scheduler opsional, HTTP/TLS & SSL expiry check, deteksi anomali judul/kata terlarang (batas 256 KB), proteksi Anti-SSRF, dashboard KPI nyata & halaman detail layanan | Selesai |
| Tahap 4 — Pilar 2: Data Hygiene Audit | Engine audit deterministik (URL kosong/tidak valid, duplikat URL/nama ternormalisasi, PIC kosong, deskripsi pendek/kosong, URL mati, metadata mismatch), Data Hygiene Score (0–100) keseluruhan & per OPD, halaman `/hygiene` & KPI Dashboard | Selesai |
| Tahap 4 — Pilar 3: Penyaring Kemiripan Fungsi | Engine teks murni Go (stopword pemerintahan & Pemkab Bekasi, TF-IDF + Cosine & Jaccard, `shared_keywords`, klasifikasi duplikat/copy-paste/irisan), UPSERT mempertahankan review manusia, halaman `/similarity` | Selesai |
| Tahap 5 — Pilar 4: Tiket, Eskalasi CSIRT, Audit Trail & Laporan | State machine `open → in_progress → resolved → closed`, eskalasi BEKASIKAB-CSIRT, audit trail append-only (`ticket_logs`), anti-duplikasi tiket aktif (`409 Conflict`), RBAC 3 role, integrasi 1-klik antar pilar, ekspor CSV UTF-8 BOM & Cetak Laporan Eksekutif | Selesai |
| Tahap 6 — Perbaikan 409 Conflict Tiket, Pembersihan UI & Polish UX | Konsistensi respons `409 Conflict` (`existing_ticket_id` & `existing_ticket_code`) pada pengecekan awal maupun unique violation PostgreSQL `23505`, modal buat tiket dengan auto-scroll ke banner error/conflict & tombol navigasi **"Buka Tiket yang Ada"**, penghapusan jargon teknis/duplikasi identitas/kode mentah `snake_case`, penyederhanaan Ekspor Laporan, standardisasi waktu pengamatan WIB (`Pengamatan : DD Mmm YYYY, HH.mm`), sidebar tetap setinggi layar (`select-none`) dengan logo Diskominfosantik, serta favicon & judul tab `PRIMA KABUPATEN BEKASI` | Selesai |

Pengerjaan dilakukan per **vertical slice**, yaitu satu fitur utuh dari migrasi, repository, service,
handler, sampai UI sebelum lanjut ke fitur berikutnya.

## 2. Tech Stack

| Lapisan | Pilihan | Alasan |
|---------|---------|--------|
| Runtime | Native Windows (PowerShell), tanpa Docker | Batasan lingkungan |
| Backend | Go + **chi v5** | Router kompatibel penuh `net/http`, tanpa magic, mudah dijelaskan |
| Auth & Crypto | `golang-jwt/jwt/v5` + `golang.org/x/crypto/bcrypt` | JWT `HS256` di `HttpOnly` cookie & password hash bcrypt |
| DB driver | **pgx/v5** (`pgxpool`) | Driver native PostgreSQL, parameterized query bawaan, connection pool |
| Database | PostgreSQL lokal | Migrasi SQL manual di `migrations/` |
| Frontend | React + Vite + TypeScript + Tailwind CSS v4 | SPA terpisah, komunikasi REST JSON |

## 3. Peta Folder

```text
PRIMA_KabBekasi/
├── README.md                       # Dokumen arsitektur & panduan lokal
├── migrations/
│   ├── 001_init_schema.sql            # Skema awal 6 tabel inti (dijalankan manual via psql)
│   ├── 002_health_checks_metadata.sql # Kolom final_url & ssl_issuer pada tabel health_checks
│   ├── 003_similarity_metadata.sql    # Kolom category, shared_keywords, description_cosine, same_url & status review similarity_pairs
│   └── 004_tickets_metadata.sql       # Sequence kode tiket, metadata lintas pilar (source, similarity_pair_id, hygiene_issue_type, escalated_at) & indeks anti-duplikasi tiket aktif
├── backend/
│   ├── .env.example                   # Template konfigurasi (salin ke .env)
│   ├── go.mod
│   ├── seed/
│   │   └── pemdigi_katalog.csv        # 102 katalog layanan Pemdigi lintas 21 OPD (untuk seeder/impor)
│   ├── cmd/
│   │   ├── api/main.go                # Entry point server HTTP (graceful shutdown)
│   │   └── seed/main.go               # CLI seeder akun admin_kominfo awal & impor CSV opsional
│   └── internal/
│       ├── auth/                      # Konstanta role, JWT HS256 manager, & context identity
│       ├── config/config.go           # Load & validasi .env / environment variable
│       ├── database/postgres.go       # Pembuatan pgxpool + batas pool & timeout
│       ├── httpx/response.go          # Helper response JSON standar (sukses / gagal) + kode error
│       ├── hygiene/                   # Engine audit deterministik Data Hygiene (Pilar 2) + normalisasi URL & skor
│       ├── middleware/
│       │   ├── auth.go                # RequireAuth (HttpOnly cookie JWT) & RequireRole
│       │   ├── cors.go                # CORS allowlist origin eksplisit + AllowCredentials
│       │   ├── logging.go             # Access log terstruktur (slog)
│       │   ├── recoverer.go           # Tangkap panic → response JSON 500
│       │   └── security_headers.go    # Header keamanan dasar
│       ├── monitor/                   # Anti-SSRF DialContext (net/netip), HTTP/TLS checker, <title> & deteksi anomali
│       ├── similarity/                # Engine teks murni Go: stopword pemerintahan, TF-IDF + Cosine & Jaccard (Pilar 3)
│       ├── router/router.go           # Rakit middleware + daftarkan route /api/v1
│       ├── handler/                   # HTTP layer: health, auth, services, monitoring, hygiene, similarity, tickets, reports
│       ├── service/                   # Logika bisnis, Import CSV, worker pool monitoring, audit hygiene, kemiripan, manajemen tiket & ekspor CSV UTF-8 BOM
│       └── repository/                # Akses data PostgreSQL (health, users, services, health_checks, hygiene, similarity, tickets)
└── frontend/
    ├── .env.example                   # VITE_API_BASE_URL
    ├── index.html                     # Judul tab PRIMA KABUPATEN BEKASI & favicon /logo-diskominfo.png
    ├── public/logo-diskominfo.png     # Aset logo Diskominfosantik Kabupaten Bekasi (favicon & footer sidebar)
    ├── vite.config.ts
    └── src/
        ├── main.tsx / App.tsx         # Bootstrap, AuthProvider, ProtectedRoute & definisi route
        ├── config/env.ts              # Baca & validasi env frontend
        ├── config/navigation.ts       # Definisi menu sidebar (Dashboard, Katalog Layanan, 4 pilar)
        ├── lib/api-client.ts          # API client terpusat (JSON & FormData, cookie, ApiError + details, handler 401)
        ├── lib/format-date.ts         # Helper terpusat format tanggal & waktu pengamatan WIB (DD Mmm YYYY, HH.mm)
        ├── types/api.ts               # Tipe envelope response standar
        ├── features/
        │   ├── auth/                  # AuthContext, ProtectedRoute, login/logout/me API
        │   ├── health/                # Slice "health": tipe, pemanggil API, hook
        │   ├── hygiene/               # Slice "hygiene": tipe & pemanggil API Pilar 2
        │   ├── monitoring/            # Slice "monitoring": API, HealthStatusBadge, LatencyChart
        │   ├── reports/               # Helper unduhan CSV UTF-8 BOM (services, similarity, tickets)
        │   ├── services/              # Slice "services": API, ServiceFormModal, ImportCsvModal
        │   ├── similarity/            # Slice "similarity": tipe, API & SimilarityReviewModal Pilar 3
        │   └── tickets/               # Slice "tickets": tipe, API, TicketBadges & CreateTicketModal 1-klik lintas pilar
        ├── components/layout/         # AppLayout, Sidebar, Header (info user, tombol Logout & dukungan print)
        └── pages/                     # LoginPage, DashboardPage, ServicesPage, ServiceDetailPage, DataHygienePage, SimilarityPage, TicketsPage, TicketDetailPage, NotFoundPage
```

Aturan lapisan backend: `handler` → `service` → `repository`. Handler tidak menyentuh database,
repository tidak tahu soal HTTP. Service bergantung pada **interface**, bukan pada struct repository
konkret, sehingga mudah diuji.

## 4. Standar Response & Endpoint API

Semua endpoint di bawah `/api/v1` wajib memakai envelope berikut (lihat `internal/httpx/response.go`).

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

### Endpoint Aktif (Tahap 1–6)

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

## 5. Enam Tabel Inti Database

| Tabel | Fungsi | Relasi utama |
|-------|--------|--------------|
| `users` | Akun & role (`admin_kominfo`, `tim_csirt`, `operator_opd`), password bcrypt | — |
| `services` | Katalog layanan digital (Pemdigi + inventaris internal) | `created_by` → `users` |
| `health_checks` | Riwayat hasil health check eksternal per layanan | `service_id` → `services` |
| `similarity_pairs` | Pasangan layanan mirip (cosine, jaccard) + status review manusia | `service_a_id`, `service_b_id` → `services`; `reviewed_by` → `users` |
| `tickets` | Tiket insiden / temuan + eskalasi | `service_id` → `services`; `health_check_id` → `health_checks`; `reporter_id`, `assignee_id` → `users` |
| `ticket_logs` | Audit trail append-only per tiket | `ticket_id` → `tickets`; `actor_id` → `users` |

Keputusan desain penting:
- **Kolom `url` & `name` di `services` sengaja TIDAK unik.** Mendeteksi duplikat adalah tugas Pilar 2,
  sehingga data kotor harus bisa masuk dulu supaya bisa diaudit. Index fungsional `lower(...)` disediakan untuk audit.
- Nilai enum memakai `CHECK` constraint (bukan `CREATE TYPE ... ENUM`) agar mudah diubah lewat migrasi.
- `similarity_pairs` memaksa `service_a_id < service_b_id` sehingga satu pasangan hanya tersimpan sekali.
- `ticket_logs` dilindungi trigger agar tidak bisa di-`UPDATE`/`DELETE`, sedangkan tiket yang sudah punya log tidak bisa dihapus (`ON DELETE RESTRICT`).
- OPD sementara disimpan sebagai atribut teks (`opd_name`). Normalisasi ke tabel `opds` bisa ditambahkan lewat migrasi lanjutan bila diperlukan.

## 6. Keamanan Dasar

- SQL selalu parameterized (`$1, $2, ...` via pgx), tanpa penggabungan string query.
- Password di-hash dengan `bcrypt` (`bcrypt.DefaultCost`).
- Auth memakai JWT `HS256` di **HttpOnly cookie** (`SameSite=Lax`, `Secure` otomatis aktif saat `APP_ENV=production`). Frontend mengirim `credentials: "include"`.
- Otorisasi berbasis role via middleware `RequireAuth` & `RequireRole` (`admin_kominfo`, `tim_csirt`, `operator_opd`).
- CORS memakai allowlist origin eksplisit dari `CORS_ALLOWED_ORIGINS` dengan `Access-Control-Allow-Credentials: true`. Wildcard `*` ditolak saat startup.
- Worker HTTP (Pilar 1) memblokir IP privat, loopback, link-local/cloud metadata, multicast, unspecified, serta IPv4-mapped IPv6 via `net/netip` sebelum `DialContext` dan pada setiap hop HTTP redirect (maks. 5 redirect, hanya `http`/`https`). Pembacaan body dibatasi maksimal 256 KB.
- Scheduler monitoring otomatis nonaktif secara default di dev (`MONITOR_ENABLED=false`) dan dapat diaktifkan lewat `.env` (`MONITOR_INTERVAL_MINUTES=30`, `MONITOR_WORKERS=8`, `MONITOR_TIMEOUT_SECONDS=15`, `MONITOR_SLOW_MS=3000`).
- HTTP server memakai timeout (`ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, `IdleTimeout`).
- Audit trail `ticket_logs` dilindungi trigger PostgreSQL `trg_ticket_logs_append_only` (menolak `UPDATE`/`DELETE`) dan constraint `ON DELETE RESTRICT`. Duplikasi tiket aktif pada `(service_id, category)` dijaga di aplikasi sekaligus partial unique index `uq_tickets_active_service_category`.
- Ekspor CSV memakai `encoding/csv` murni Go dengan prefix UTF-8 BOM (`\xEF\xBB\xBF`) untuk Microsoft Excel Windows serta sanitasi teks terhadap CSV formula injection.

## 7. Menjalankan Secara Lokal (Windows / PowerShell)

```powershell
# 1. Database (sekali saja) — jalankan sebagai superuser postgres
psql -U postgres -c "CREATE ROLE prima LOGIN PASSWORD 'ganti_password_ini';"
psql -U postgres -c "CREATE DATABASE prima_db OWNER prima;"
psql -U prima -d prima_db -f migrations/001_init_schema.sql
psql -U prima -d prima_db -f migrations/002_health_checks_metadata.sql
psql -U prima -d prima_db -f migrations/003_similarity_metadata.sql
psql -U prima -d prima_db -f migrations/004_tickets_metadata.sql

# 2. Backend — konfigurasi, test, seed awal, lalu jalankan API
cd backend
Copy-Item .env.example .env                     # sesuaikan DATABASE_URL & JWT_SECRET (>= 32 karakter)
go test ./...                                   # jalankan unit test backend
go run ./cmd/seed -csv seed/pemdigi_katalog.csv # buat akun admin_kominfo awal + impor 102 layanan Pemdigi
go run ./cmd/api                                # http://localhost:8080/api/v1/health

# 3. Frontend (terminal lain)
cd frontend
Copy-Item .env.example .env
npm install
npm run dev                                     # http://localhost:5173
```

Akun awal hasil seeder (jika `SEED_ADMIN_USERNAME`/`SEED_ADMIN_PASSWORD` tidak diset di `.env`):
- **Username**: `admin`
- **Password**: `AdminPRIMA2026!` *(segera ubah untuk lingkungan produksi)*
