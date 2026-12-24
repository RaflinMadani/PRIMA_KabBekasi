# PRIMA Kabupaten Bekasi (Tahap 6: Konsistensi 409 Tiket, Waktu WIB & Polish Konsol)

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola, audit kualitas data, rasionalisasi aplikasi SPBE, dan pemantauan kesehatan layanan digital **Pemerintah Kabupaten Bekasi** untuk **Diskominfosantik**.

Branch `Tahap_6` berfokus pada penyempurnaan konsistensi respons API anti-duplikasi tiket, standardisasi waktu pengamatan WIB, serta penyempurnaan antarmuka konsol operasional lintas seluruh modul.

## Cakupan Fitur hingga Tahap 6
- **Seluruh 4 Pilar Lengkap (Tahap 1-5):** Auth RBAC 3 peran, Katalog Layanan + Import CSV, Pilar 1 External Health Check + Anti-SSRF, Pilar 2 Data Hygiene Audit, Pilar 3 Kemiripan Fungsi TF-IDF Cosine + Jaccard, serta Pilar 4 Tiket, Eskalasi BEKASIKAB-CSIRT, Audit Trail *append-only*, dan Ekspor CSV UTF-8 BOM.
- **Konsistensi `409 Conflict` Anti-Duplikasi Tiket:** Pengecekan pra-insert dan fallback PostgreSQL `SQLSTATE 23505` sama-sama mengembalikan `error.details.existing_ticket_id` dan `existing_ticket_code`, dilengkapi *auto-scroll* ke banner peringatan dan tombol langsung **"Buka Tiket yang Ada"** pada `CreateTicketModal`.
- **Standardisasi Waktu WIB & Polish UI:** Formatter waktu WIB terpusat (`src/lib/format-date.ts`), pembersihan istilah teknis `snake_case` pada tampilan pengguna, sidebar tetap setinggi layar (`select-none`) dengan logo Diskominfosantik, serta judul tab dan favicon konsol `PRIMA KABUPATEN BEKASI`.

## Menjalankan Secara Lokal (Windows PowerShell)
```powershell
# 1. Jalankan migrasi 001-004
psql -U prima -d prima_db -f migrations/001_init_schema.sql
psql -U prima -d prima_db -f migrations/002_health_checks_metadata.sql
psql -U prima -d prima_db -f migrations/003_similarity_metadata.sql
psql -U prima -d prima_db -f migrations/004_tickets_metadata.sql

# 2. Backend
cd backend
Copy-Item .env.example .env
go test ./...
go run ./cmd/seed -csv seed/pemdigi_katalog.csv
go run ./cmd/api

# 3. Frontend (terminal terpisah)
cd frontend
Copy-Item .env.example .env
npm install
npm run typecheck
npm run dev
```
