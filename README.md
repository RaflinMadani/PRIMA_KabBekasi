# PRIMA Kabupaten Bekasi (Tahap 4: Pilar 2 Data Hygiene & Pilar 3 Kemiripan Fungsi)

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola dan pemantauan layanan digital **Pemerintah Kabupaten Bekasi** untuk **Diskominfosantik**.

Branch `Tahap_4` menambahkan dua mesin analitik deterministik murni Go: **Pilar 2 (Audit Kebersihan Data)** dan **Pilar 3 (Penyaring Kemiripan Fungsi & Rasionalisasi SPBE)**.

## Cakupan Fitur hingga Tahap 4
- **Tahap 1-3:** Pondasi PostgreSQL + Go chi + React SPA, Auth RBAC 3 peran, CRUD Katalog + Import CSV, serta Pilar 1 External Health Check + Anti-SSRF + Dashboard KPI.
- **Migrasi `003_similarity_metadata.sql`:** Penambahan kolom `category`, `shared_keywords`, `description_cosine`, `same_url`, serta status tinjauan Bahasa Indonesia pada tabel `similarity_pairs`.
- **Pilar 2 (Audit Kebersihan Data / `/hygiene`):**
  - 7 aturan audit deterministik (`missing_or_invalid_url`, `duplicate_url`, `duplicate_name`, `missing_pic`, `short_or_missing_description`, `dead_url`, `metadata_mismatch`).
  - Perhitungan **Skor Kebersihan Data (0-100)** keseluruhan dan peringkat kepatuhan per OPD, lengkap dengan cakupan `operator_opd` yang tetap mendeteksi duplikat lintas-OPD.
- **Pilar 3 (Kemiripan Fungsi & Rasionalisasi SPBE / `/similarity`):**
  - Engine teks murni Go: stopword pemerintahan/Pemkab Bekasi, pembobotan TF-IDF Cosine + Jaccard, klasifikasi 3 kategori (`duplikat_entri`, `indikasi_copy_paste`, `potensi_irisan_fungsi`), serta bukti `shared_keywords`.
  - Mekanisme `UPSERT` yang mempertahankan keputusan tinjauan manusia (`PATCH /api/v1/similarity/pairs/{id}/review`).

## Menjalankan Secara Lokal (Windows PowerShell)
```powershell
# 1. Jalankan migrasi 001-003
psql -U prima -d prima_db -f migrations/001_init_schema.sql
psql -U prima -d prima_db -f migrations/002_health_checks_metadata.sql
psql -U prima -d prima_db -f migrations/003_similarity_metadata.sql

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
