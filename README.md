# PRIMA Kabupaten Bekasi (Tahap 5: Pilar 4 Tiket, Eskalasi CSIRT & Laporan CSV)

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola dan pemantauan layanan digital **Pemerintah Kabupaten Bekasi** untuk **Diskominfosantik**.

Branch `Tahap_5` melengkapi keempat pilar fungsional dengan **Pilar 4 (Manajemen Tiket Insiden, Eskalasi BEKASIKAB-CSIRT, Audit Trail Append-Only, dan Ekspor Laporan CSV)**.

## Cakupan Fitur hingga Tahap 5
- **Tahap 1-4:** Pondasi Go/PostgreSQL/React, Auth RBAC 3 peran, Katalog Layanan + Import CSV, Pilar 1 External Health Check + Anti-SSRF, Pilar 2 Audit Data Hygiene, dan Pilar 3 Kemiripan Fungsi TF-IDF Cosine + Jaccard.
- **Migrasi `004_tickets_metadata.sql`:** Sequence kode tiket `seq_ticket_code` (`INC-YYYY-0001`), kolom integrasi lintas pilar (`source`, `similarity_pair_id`, `hygiene_issue_type`, `escalated_at`), serta *partial unique index* `uq_tickets_active_service_category`.
- **Pilar 4 (Tiket, Eskalasi CSIRT, & Audit Trail):**
  - *State machine* terkendali (`open -> in_progress -> resolved -> closed`), catatan wajib saat eskalasi atau penyelesaian, dan riwayat aktivitas permanen *append-only* (`ticket_logs`).
  - Integrasi 1-klik pembuatan tiket dari temuan Pilar 1, Pilar 2, dan Pilar 3, dengan proteksi anti-duplikasi tiket aktif (`409 Conflict`).
  - Penegakan cakupan RBAC khusus untuk `admin_kominfo`, `tim_csirt` (tiket keamanan/eskalasi BEKASIKAB-CSIRT), dan `operator_opd` (hanya tiket OPD sendiri hingga `resolved`).
- **Ekspor Laporan CSV UTF-8 BOM (`/api/v1/reports/*.csv`):** Ekspor layanan, pasangan kemiripan, dan daftar tiket siap buka di Microsoft Excel dengan sanitasi *CSV formula injection* serta dukungan cetak laporan eksekutif.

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
npm run dev
```
