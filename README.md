# PRIMA Kabupaten Bekasi (Tahap 1: Pondasi Sistem)

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola dan pemantauan layanan digital milik **Pemerintah Kabupaten Bekasi** untuk **Dinas Komunikasi, Informatika, Persandian dan Statistik (Diskominfosantik)**.

Branch `Tahap_1` berisi pondasi arsitektur awal sistem yang dibangun secara native di Windows (tanpa Docker).

## Cakupan Fitur pada Tahap 1
- **Skema Database PostgreSQL (`migrations/001_init_schema.sql`):** 6 tabel inti (`users`, `services`, `health_checks`, `similarity_pairs`, `tickets`, `ticket_logs`), *constraint* `CHECK`, indeks fungsional/parsial, serta trigger *append-only* pada `ticket_logs`.
- **REST API Backend (`backend/`):** Server HTTP Go dengan router `chi v5`, *connection pool* `pgx/v5`, middleware `RequestID`, `Logging`, `Recoverer`, `SecurityHeaders`, CORS *allowlist* ketat, serta endpoint `GET /api/v1/health` untuk memeriksa koneksi PostgreSQL dan kesiapan 6 tabel inti.
- **Kerangka Frontend SPA (`frontend/`):** React, TypeScript, Vite, React Router, dan Tailwind CSS v4 dengan kerangka layout utama (`AppLayout`, `Sidebar`, `Header`), API client terpusat (`src/lib/api-client.ts`), dan indikator status kesehatan server/database.

## Menjalankan Secara Lokal (Windows PowerShell)
```powershell
# 1. Buat database dan jalankan migrasi awal
psql -U postgres -c "CREATE ROLE prima LOGIN PASSWORD 'ganti_password_ini';"
psql -U postgres -c "CREATE DATABASE prima_db OWNER prima;"
psql -U prima -d prima_db -f migrations/001_init_schema.sql

# 2. Jalankan backend API
cd backend
Copy-Item .env.example .env
go run ./cmd/api

# 3. Jalankan frontend SPA (terminal terpisah)
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```
