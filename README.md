# PRIMA Kabupaten Bekasi (Tahap 2: Autentikasi RBAC & Katalog Layanan)

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola dan pemantauan layanan digital **Pemerintah Kabupaten Bekasi** untuk **Diskominfosantik**.

Branch `Tahap_2` melengkapi pondasi Tahap 1 dengan sistem autentikasi sesi aman, kontrol akses berbasis peran (RBAC), CLI seeder, serta manajemen katalog layanan digital Pemdigi.

## Cakupan Fitur hingga Tahap 2
- **Pondasi Tahap 1:** Skema 6 tabel inti PostgreSQL (`migrations/001_init_schema.sql`), REST API Go + `chi v5`, `pgx/v5`, CORS *allowlist*, dan layout SPA React + Tailwind CSS v4.
- **Autentikasi & RBAC 3 Peran:** Login/logout/me berbasis JWT HS256 dalam cookie `HttpOnly` (`prima_session`) dengan hash kata sandi `bcrypt` untuk peran `admin_kominfo`, `tim_csirt`, dan `operator_opd`.
- **Manajemen Katalog Layanan (`/api/v1/services`):** CRUD katalog layanan lintas OPD, pencarian & filter multi-kriteria, pengarsipan aman (*soft delete*), daftar unik OPD, serta pembatasan akses OPD bagi `operator_opd`.
- **CLI Seeder & Impor Massal CSV (`cmd/seed` & `POST /api/v1/services/import-csv`):** Pembuatan akun `admin_kominfo` awal dan impor dataset katalog Pemdigi (`backend/seed/pemdigi_katalog.csv`) dengan dukungan alias kolom Bahasa Indonesia/Inggris.

## Menjalankan Secara Lokal (Windows PowerShell)
```powershell
# 1. Database & migrasi
psql -U postgres -c "CREATE ROLE prima LOGIN PASSWORD 'ganti_password_ini';"
psql -U postgres -c "CREATE DATABASE prima_db OWNER prima;"
psql -U prima -d prima_db -f migrations/001_init_schema.sql

# 2. Backend: konfigurasi, seed admin + katalog, jalankan API
cd backend
Copy-Item .env.example .env
go run ./cmd/seed -csv seed/pemdigi_katalog.csv
go run ./cmd/api

# 3. Frontend (terminal terpisah)
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```
