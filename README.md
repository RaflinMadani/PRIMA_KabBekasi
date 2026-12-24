# PRIMA Kabupaten Bekasi (Tahap 3: Pilar 1 - External Health Check & Dashboard)

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola dan pemantauan layanan digital **Pemerintah Kabupaten Bekasi** untuk **Diskominfosantik**.

Branch `Tahap_3` menambahkan **Pilar 1 (External Health Check)**, proteksi Anti-SSRF berlapis, ekstraksi sertifikat SSL/TLS, deteksi anomali konten, serta Dashboard KPI pemantauan nyata.

## Cakupan Fitur hingga Tahap 3
- **Pondasi & Katalog (Tahap 1-2):** PostgreSQL 6 tabel inti, JWT `HttpOnly` RBAC 3 peran, CRUD katalog layanan, CLI seeder, dan impor CSV Pemdigi.
- **Migrasi `002_health_checks_metadata.sql`:** Penambahan kolom `final_url` dan `ssl_issuer` pada tabel `health_checks`.
- **Pilar 1 (External Health Check):**
  - *Worker pool* Go terbatas (`MONITOR_WORKERS`) dengan proteksi anti-tumpang tindih (`409 Conflict`) dan scheduler berkala opsional (`MONITOR_ENABLED`).
  - Pemeriksaan HTTP status, latensi respons, masa aktif sertifikat TLS/SSL (`ssl_days_remaining`), ekstraksi `<title>`, dan deteksi anomali konten (`judol`/`defacement`, batas baca body 256 KB).
  - Proteksi Anti-SSRF berlapis via `net/netip` (memblokir loopback, IP privat, link-local/metadata, multicast, IPv4-mapped IPv6, serta batas maksimal 5 hop redirect).
- **Dashboard & Detail Layanan:** Ringkasan KPI monitoring nyata (`GET /api/v1/dashboard/summary`), daftar layanan prioritas bermasalah, pengecekan manual 1 layanan (`POST /api/v1/services/{id}/check`), serta halaman detail layanan dengan grafik riwayat latensi SVG.

## Menjalankan Secara Lokal (Windows PowerShell)
```powershell
# 1. Database & migrasi 001-002
psql -U prima -d prima_db -f migrations/001_init_schema.sql
psql -U prima -d prima_db -f migrations/002_health_checks_metadata.sql

# 2. Backend: seed & jalankan API
cd backend
Copy-Item .env.example .env
go test ./...
go run ./cmd/seed -csv seed/pemdigi_katalog.csv
go run ./cmd/api

# 3. Frontend (terminal terpisah)
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```
