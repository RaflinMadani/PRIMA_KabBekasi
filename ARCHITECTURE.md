# PRIMA — Arsitektur Sistem

**PRIMA** (Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi) adalah sistem tata kelola
dan pemantauan kesehatan layanan digital Pemerintah Kabupaten Bekasi (katalog ±102 layanan Pemdigi),
dikembangkan untuk Diskominfosantik Kabupaten Bekasi.

> Catatan: `database.sql` di root adalah dump MySQL prototipe lama (AppPulse) dan **bukan** bagian
> arsitektur PRIMA. File ini disimpan hanya sebagai data referensi (katalog 102 layanan Pemdigi dan
> daftar OPD) untuk keperluan seeding nanti. Kode PHP lama sudah dihapus dan masih bisa dilihat di commit `9ff2463`.

## 1. Empat Pilar

| # | Pilar | Ringkasan | Status |
|---|-------|-----------|--------|
| 1 | External Health Check | Worker pool Go: status HTTP, latensi, sisa masa aktif SSL, deteksi anomali judul/kata terlarang, proteksi Anti-SSRF | Tahap berikutnya |
| 2 | Data Hygiene Audit | Entri duplikat, URL mati/kosong, PIC kosong, metadata tidak sesuai | Tahap berikutnya |
| 3 | Penyaring Kemiripan Fungsi | TF-IDF + Cosine & Jaccard murni Go, stopword pemerintahan, review manusia | Tahap berikutnya |
| 4 | Tiket & Eskalasi PIC OPD | Open → In Progress → Resolved → Closed, eskalasi BEKASIKAB-CSIRT, audit trail | Tahap berikutnya |

Pengerjaan dilakukan per **vertical slice**, yaitu satu fitur utuh dari migrasi, repository, service,
handler, sampai UI sebelum lanjut ke fitur berikutnya.

## 2. Tech Stack

| Lapisan | Pilihan | Alasan |
|---------|---------|--------|
| Runtime | Native Windows (PowerShell), tanpa Docker | Batasan lingkungan |
| Backend | Go + **chi v5** | Router kompatibel penuh `net/http`, tanpa magic, mudah dijelaskan |
| DB driver | **pgx/v5** (`pgxpool`) | Driver native PostgreSQL, parameterized query bawaan, connection pool |
| Database | PostgreSQL lokal | Migrasi SQL manual di `migrations/` |
| Frontend | React + Vite + TypeScript + Tailwind CSS v4 | SPA terpisah, komunikasi REST JSON |

## 3. Peta Folder

```text
PRIMA_KabBekasi/
├── ARCHITECTURE.md                 # Dokumen ini
├── migrations/
│   └── 001_init_schema.sql         # Skema awal 6 tabel inti (dijalankan manual via psql)
├── backend/
│   ├── .env.example                # Template konfigurasi (salin ke .env)
│   ├── go.mod
│   ├── cmd/api/main.go             # Entry point: load config → pool DB → router → HTTP server (graceful shutdown)
│   └── internal/
│       ├── config/config.go        # Load & validasi .env / environment variable
│       ├── database/postgres.go    # Pembuatan pgxpool + batas pool & timeout
│       ├── httpx/response.go       # Helper response JSON standar (sukses / gagal) + kode error
│       ├── middleware/
│       │   ├── cors.go             # CORS dengan allowlist origin eksplisit
│       │   ├── logging.go          # Access log terstruktur (slog)
│       │   ├── recoverer.go        # Tangkap panic → response JSON 500
│       │   └── security_headers.go # Header keamanan dasar
│       ├── router/router.go        # Rakit middleware + daftarkan route /api/v1
│       ├── handler/health_handler.go       # HTTP layer: parsing & response
│       ├── service/health_service.go       # Logika bisnis: interpretasi hasil cek
│       └── repository/health_repository.go # Akses data: Ping & query katalog PostgreSQL
└── frontend/
    ├── .env.example                # VITE_API_BASE_URL
    ├── index.html
    ├── vite.config.ts
    └── src/
        ├── main.tsx / App.tsx      # Bootstrap & definisi route
        ├── config/env.ts           # Baca & validasi env frontend
        ├── config/navigation.ts    # Definisi menu sidebar (Dashboard + 4 pilar)
        ├── lib/api-client.ts       # API client terpusat (fetch + parsing envelope + ApiError)
        ├── types/api.ts            # Tipe envelope response standar
        ├── features/health/        # Slice "health": tipe, pemanggil API, hook
        ├── components/layout/      # AppLayout, Sidebar, Header
        └── pages/                  # LoginPage, DashboardPage, ModulePlaceholderPage, NotFoundPage
```

Aturan lapisan backend: `handler` → `service` → `repository`. Handler tidak menyentuh database,
repository tidak tahu soal HTTP. Service bergantung pada **interface**, bukan pada struct repository
konkret, sehingga mudah diuji.

## 4. Standar Response API

Semua endpoint di bawah `/api/v1` wajib memakai envelope berikut (lihat `internal/httpx/response.go`).

**Sukses**
```json
{ "success": true, "message": "Layanan berjalan normal", "data": { }, "meta": null }
```
`meta` dipakai untuk info pagination, misalnya `{ "page": 1, "per_page": 20, "total": 102 }`, dan bernilai `null` bila tidak relevan.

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
| `METHOD_NOT_ALLOWED` | 405 | Method HTTP salah |
| `DATABASE_UNAVAILABLE` | 503 | PostgreSQL tidak dapat dihubungi |
| `INTERNAL_ERROR` | 500 | Kesalahan tak terduga (detail hanya di log server) |

Pesan error internal (stack trace, pesan driver DB) **tidak pernah** dikirim ke klien, hanya ditulis ke log.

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
- Password di-hash dengan bcrypt (slice autentikasi).
- Auth memakai JWT di **HttpOnly cookie** (slice autentikasi). Frontend sudah mengirim `credentials: "include"`.
- CORS memakai allowlist origin eksplisit dari `CORS_ALLOWED_ORIGINS`. Wildcard `*` ditolak saat startup.
- Worker HTTP (Pilar 1) wajib memblokir IP privat, loopback, link-local, dan metadata sebelum dial (Anti-SSRF).
- HTTP server memakai timeout (`ReadHeaderTimeout`, `ReadTimeout`, `WriteTimeout`, `IdleTimeout`).

## 7. Menjalankan Secara Lokal (Windows / PowerShell)

```powershell
# 1. Database (sekali saja) — jalankan sebagai superuser postgres
psql -U postgres -c "CREATE ROLE prima LOGIN PASSWORD 'ganti_password_ini';"
psql -U postgres -c "CREATE DATABASE prima_db OWNER prima;"
psql -U prima -d prima_db -f migrations/001_init_schema.sql

# 2. Backend
cd backend
Copy-Item .env.example .env   # sesuaikan DATABASE_URL
go run ./cmd/api              # http://localhost:8080/api/v1/health

# 3. Frontend (terminal lain)
cd frontend
Copy-Item .env.example .env
npm install
npm run dev                   # http://localhost:5173
```
