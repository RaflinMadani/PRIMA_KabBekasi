# ARCHITECTURE.md — Spesifikasi Arsitektur & Desain Teknis PRIMA Kabupaten Bekasi

**PRIMA** (*Pemantauan, Rasionalisasi, Inventaris, & Monitoring Aplikasi*) adalah platform tata kelola, audit kualitas katalog, penyaringan kemiripan fungsi (rasionalisasi SPBE), pemantauan ketersediaan eksternal, dan manajemen insiden layanan digital **Pemerintah Kabupaten Bekasi** yang dikembangkan untuk **Dinas Komunikasi, Informatika, Persandian dan Statistik (Diskominfosantik)**.

Dokumen ini merupakan spesifikasi teknis utama (*single source of truth*) yang disusun berdasarkan audit langsung terhadap kode sumber, migrasi database, serta konfigurasi aktual pada repositori `PRIMA_KabBekasi` untuk keperluan *handover* teknis Diskominfosantik Kabupaten Bekasi dan acuan laporan akademik/Kerja Praktik.

---

## Daftar Isi

1. [Ringkasan Eksekutif, Latar Belakang Masalah, & Tujuan Sistem](#1-ringkasan-eksekutif-latar-belakang-masalah--tujuan-sistem)
2. [Arsitektur Sistem Tingkat Tinggi (High-Level Architecture)](#2-arsitektur-sistem-tingkat-tinggi-high-level-architecture)
3. [Tech Stack & Rasional Keputusan Teknis (ADR)](#3-tech-stack--rasional-keputusan-teknis-adr)
4. [Arsitektur Backend & Struktur Kode](#4-arsitektur-backend--struktur-kode)
5. [Desain Database, Skema Relasional, & Migrasi](#5-desain-database-skema-relasional--migrasi)
6. [Bedah Mendalam Cara Kerja Seluruh Fitur & Algoritma Inti](#6-bedah-mendalam-cara-kerja-seluruh-fitur--algoritma-inti)
7. [Arsitektur Keamanan & Matriks Hak Akses (RBAC)](#7-arsitektur-keamanan--matriks-hak-akses-rbac)
8. [Kontrak API & Katalog Lengkap Endpoint REST (`/api/v1`)](#8-kontrak-api--katalog-lengkap-endpoint-rest-apiv1)
9. [Arsitektur Frontend (React + Vite + TypeScript + Tailwind CSS v4)](#9-arsitektur-frontend-react--vite--typescript--tailwind-css-v4)
10. [Konfigurasi Lingkungan & Operasional](#10-konfigurasi-lingkungan--operasional)
11. [Strategi Pengujian & Verifikasi Kualitas](#11-strategi-pengujian--verifikasi-kualitas)
12. [Batasan Saat Ini & Peta Jalan Pengembangan Lanjutan (Roadmap)](#12-batasan-saat-ini--peta-jalan-pengembangan-lanjutan-roadmap)

---

## 1. Ringkasan Eksekutif, Latar Belakang Masalah, & Tujuan Sistem

### 1.1 Konteks Operasional
Pemerintah Kabupaten Bekasi mengelola portofolio layanan digital lintas perangkat daerah yang tercatat dalam katalog **Pemdigi** (`backend/seed/pemdigi_katalog.csv`) sebanyak **101 layanan digital lintas 21 Perangkat Daerah (OPD)**, mencakup layanan publik maupun administrasi pemerintahan, baik aplikasi lokal Pemkab Bekasi, aplikasi terpusat dari kementerian/lembaga, maupun aplikasi non-web. Pengawasan operasional, kebersihan data katalog, rasionalisasi aplikasi sesuai kebijakan **Sistem Pemerintahan Berbasis Elektronik (SPBE)**, serta koordinasi respons insiden keamanan siber berada di bawah koordinasi **Diskominfosantik Kabupaten Bekasi** bersama **BEKASIKAB-CSIRT** dan masing-masing **Operator OPD**.

Secara bawaan, kebijakan pemantauan eksternal otomatis (`monitoring_enabled = true`) difokuskan pada **58 layanan `lokal_pemkab`** yang berada di bawah kendali infrastruktur Pemkab Bekasi. Sementara itu, **41 `aplikasi_pusat`** (milik kementerian/lembaga pusat) dan **2 layanan `non_web`** dinonaktifkan secara default (`monitoring_enabled = false`) untuk mencegah *false alarm* dari infrastruktur di luar kendali pemerintah daerah.

### 1.2 Akar Masalah yang Diselesaikan
PRIMA dirancang untuk menjawab empat akar permasalahan nyata yang ditemukan pada pengelolaan katalog layanan digital daerah:

1. **Gangguan Layanan, SSL Kedaluwarsa, & Anomali Konten Terlambat Diketahui:** Pemantauan ratusan domain/subdomain secara manual tidak berkelanjutan. Akibatnya, layanan yang mengalami *downtime*, penurunan respons (latensi tinggi), sertifikat SSL/TLS yang hampir atau telah kedaluwarsa, hingga indikasi *defacement* atau penyisipan konten judi online (*judol*) kerap baru terdeteksi setelah dilaporkan masyarakat.
2. **Data Katalog Pemdigi Kotor & Tidak Seragam:** Inventaris lintas OPD mengandung URL yang kosong atau salah format, URL/nama aplikasi yang tercatat ganda antar-OPD (contoh nyata pada dataset aktif: *SIASN* tercatat ganda dengan URL identik), kolom kontak PIC kosong, deskripsi tidak memadai, hingga judul halaman web aktual yang tidak cocok dengan metadata katalog.
3. **Beban Audit Manual untuk Rasionalisasi SPBE:** Membandingkan seluruh kombinasi pasangan dari 101 layanan secara manual menghasilkan $\binom{101}{2} = \frac{101 \times 100}{2} = 5.050$ pasangan aplikasi. Tanpa penyaring otomatis yang transparan, identifikasi entri duplikat, deskripsi salin-tempel (*copy-paste*), dan irisan fungsi antar-OPD memakan waktu sangat lama dan rentan subjektivitas.
4. **Tindak Lanjut Insiden Tanpa Jejak Akuntabilitas:** Koordinasi perbaikan gangguan antar Admin Kominfo, Operator OPD, dan BEKASIKAB-CSIRT yang hanya melalui pesan singkat tidak memiliki nomor tiket terstruktur, status penyelesaian yang terukur, pencegahan pelaporan ganda, maupun *audit trail* permanen.

### 1.3 Filosofi Desain Sistem: Deterministik, Transparan, & Dapat Diaudit
Pada skala operasional **101 layanan aktif**, PRIMA menerapkan **algoritma deterministik berbasis aturan dan temu kembali informasi klasik (TF-IDF Cosine + Jaccard)**. Rasional utamanya:

- **Reprodusibilitas 100%:** Masukan yang sama selalu menghasilkan skor kebersihan data, skor kemiripan, kategori temuan, dan daftar kata kunci beririsan yang persis sama.
- **Transparansi Audit SPBE:** Setiap skor dapat dijelaskan secara matematis kepada pimpinan Diskominfosantik, inspektorat, maupun OPD terkait, misalnya penalti skor *hygiene* per aturan atau bukti kata kunci (`shared_keywords`) penyebab dua layanan dinilai beririsan.
- **Efisiensi & Kemandirian Operasional:** Seluruh mesin analitik berjalan di memori proses Go pada server Windows lokal dalam hitungan milidetik (~10 ms untuk 5.050 pasangan).
- **Human-in-the-Loop:** Algoritma hanya bertindak sebagai *decision-support screening*; keputusan akhir rasionalisasi (duplikat dikonfirmasi, rekomendasi integrasi, atau beda fungsi) tetap ditetapkan dan dicatat atas nama peninjau manusia.

### 1.4 Ruang Lingkup Fungsional & Non-Fungsional

| Dimensi | Cakupan yang Diimplementasikan |
|---------|--------------------------------|
| **Fungsional** | Autentikasi sesi berbasis cookie `HttpOnly` & RBAC 3 role; CRUD katalog layanan + impor CSV massal + *soft delete*; Pilar 1 (*External Health Check*, TLS/SSL, deteksi anomali konten, worker pool, scheduler opsional, riwayat & grafik latensi, serta navigasi klik-langsung 6 kartu status Dashboard ke filter Katalog Layanan); Pilar 2 (Audit *Data Hygiene* 7 aturan & skor 0-100 + peringkat OPD + auto-scroll ke daftar temuan); Pilar 3 (Analisis kemiripan TF-IDF Cosine + Jaccard + review manusia); Pilar 4 (Manajemen tiket lintas pilar, eskalasi BEKASIKAB-CSIRT, anti-duplikasi aktif, *audit trail append-only*); Ekspor CSV UTF-8 BOM & Ekspor PDF Laporan Eksekutif A4 Landscape langsung terunduh; Virtual Mock Website Sandbox (`cmd/mocksite`) untuk pengujian deterministik lokal; serta sistem desain EMQX-Warm Emerald. |
| **Non-Fungsional** | Berjalan native pada Windows PowerShell; keamanan lapis ganda (Anti-SSRF `net/netip` + gerbang dev-only *fail-closed* `MONITOR_DEV_ALLOWLIST_HOSTS`, proteksi CSRF `X-PRIMA-CSRF: 1` + validasi `Origin`/`Sec-Fetch-Site` + `RequireContentType`, in-memory sliding-window Rate Limiter login per-IP & per-username + limiter operasional `429 TOO_MANY_REQUESTS`, isolasi cache frontend lintas-role `queryClient.clear()`, CORS *allowlist* + `Retry-After`, `bcrypt` cost `12`, kebijakan kata sandi min. 12 karakter, validasi domain email `@bekasikab.go.id`/`@gmail.com`, JWT HS256 + revokasi `token_version` & `must_change_password`, sanitasi error ramah pengguna + `request_id`, deteksi server offline via `useHealth`, kueri terparameterisasi, sanitasi formula CSV, trigger DB *append-only* pada `ticket_logs` & `audit_logs`); batas waktu koneksi HTTP server & client; aksesibilitas WCAG AA (`>= 4.5:1`, `:focus-visible`, `prefers-reduced-motion`); kode teruji otomatis di CI GitHub Actions (`go vet`, `go test -race -count=1 ./...`, `go build`, `tsc --noEmit && vite build`, & Playwright E2E). |

---

## 2. Arsitektur Sistem Tingkat Tinggi (High-Level Architecture)

PRIMA menerapkan arsitektur **client-server terpisah (*decoupled*)** antara Single Page Application (SPA) berbasis React di peramban dan REST API Server berbasis Go yang mengakses PostgreSQL lokal. Seluruh komunikasi API berlangsung melalui HTTP/REST JSON dengan autentikasi berbasis `HttpOnly` cookie (`prima_session`).

```mermaid
flowchart LR
    subgraph Client["Peramban Pengguna (SPA)"]
        UI["React 19 + TypeScript + Vite\n(http://localhost:5173)\nTanStack Query v5 · AuthContext (queryClient.clear)\nFeature Slices (< 400 baris/halaman) · api-client.ts"]
    end

    subgraph Backend["PRIMA API Server — Go 1.27.5 (http://localhost:8080)"]
        direction TB
        MW["Middleware Pipeline (chi v5)\nRequestID → Logging → Recoverer → SecurityHeaders (+HSTS prod)\n→ CORS (+Retry-After) → CSRF → Content-Type → Compress\n+ Rate Limiters (Login IP+Username, Check, Heavy, Reports)"]
        AuthMW["RBAC & Session Middleware\nRequireAuth (JWT HS256 + Live token_version)\nEnforcePasswordChanged · RequireRole"]
        Handlers["HTTP Handlers\nHealth · Audit · Auth · Services · Monitoring\nHygiene · Similarity · Tickets · Reports · Users · Notifications"]
        Services["Service Layer (Interface-Driven)\nAuth · User · Catalog · Monitoring (+Pruner) · Hygiene (+Cache)\nSimilarity (Async) · Ticket · Report CSV/JSON"]
        Engines["Domain Engines (Pure Go)\nmonitor (Checker+Analyzer) · hygiene (Auditor)\nsimilarity (TF-IDF Cosine/Jaccard)"]
        Pool["Worker Pool (N Workers)\n& Optional Periodic Scheduler"]
        SSRF["Lapisan Anti-SSRF\nValidateURL · SafeDialContext (net/netip)\nRedirect Guard (Maks. 5 Hop)"]
        Repos["Repository Layer\npgx/v5 (pgxpool, MaxConns=25, MinConns=2)"]

        MW --> AuthMW --> Handlers --> Services
        Services --> Engines
        Services --> Pool
        Pool --> SSRF
        Services --> Repos
    end

    subgraph Storage["Database Lokal"]
        PG[("PostgreSQL 19.0 (14+)\nprima_db\n7 Tabel Inti + Trigger Append-Only\n+ Sequence & Partial Indexes")]
    end

    subgraph External["Target Eksternal (101 Layanan Pemdigi)"]
        PUB["Domain Publik OPD\n*.bekasikab.go.id & Layanan Terkait\n(HTTP/HTTPS + TLS Cert)"]
    end

    subgraph DevSandbox["Opsional Dev Only (cmd/mocksite)"]
        MOCK["Virtual Mock Website Sandbox\nhttp://127.0.0.1:9090\n(/control & 11 skenario /sites/*)"]
    end

    UI <-->|"REST JSON / Multipart CSV / CSV BOM\ncredentials: include (HttpOnly Cookie)"| MW
    Repos <-->|"Parameterized SQL\n& Transaksi Atomik"| PG
    SSRF -->|"HTTP GET (Timeout, Max Body 256 KB)\nBlokir Loopback/Private/Metadata"| PUB
    SSRF -.->|"Khusus APP_ENV=development\nvia MONITOR_DEV_ALLOWLIST_HOSTS (fail-closed)"| MOCK
```

### Karakteristik Komunikasi & Batasan Lingkungan
- **Native Windows:** Server Go (`cmd/api`), CLI seeder (`cmd/seed`), PostgreSQL lokal, dan dev server Vite berjalan langsung di Windows PowerShell.
- **Pemisahan Bersih SPA & REST API:** Frontend hanya berkomunikasi dengan backend melalui `VITE_API_BASE_URL` (`http://localhost:8080/api/v1`) dengan `credentials: "include"`. Backend hanya mengizinkan origin terdaftar di `CORS_ALLOWED_ORIGINS` (port frontend dikunci `strictPort: true` di `5173`).
- **Jalur Outbound Terisolasi:** Satu-satunya lalu lintas jaringan keluar dari server backend adalah worker Pilar 1 menuju URL layanan publik yang seluruhnya dipaksa melewati `ValidateURL`, `SafeDialContext`, `Proxy: nil`, dan `CheckRedirect` anti-SSRF.

---

## 3. Tech Stack & Rasional Keputusan Teknis (ADR)

### 3.1 Inventaris Dependensi Aktual

#### Backend (`backend/go.mod`)
| Komponen / Paket | Versi Aktual | Peran & Alasan Pemilihan |
|------------------|--------------|--------------------------|
| **Go** | `1.27.5` | Kompilasi statis cepat di Windows, primitif konkurensi bawaan (`goroutine`, `channel`, `sync`) ideal untuk worker pool monitoring, standard library kuat (`net/http`, `net/netip`, `crypto/tls`, `encoding/csv`, `log/slog`). |
| `github.com/go-chi/chi/v5` | `v5.5.0` | Router HTTP ringan yang 100% kompatibel dengan standar `net/http`, mendukung komposisi middleware per grup route tanpa *magic* atau refleksi tersembunyi. |
| `github.com/jackc/pgx/v5` | `v5.14.1` | Driver & *connection pool* (`pgxpool`) native PostgreSQL berkinerja tinggi dengan dukungan tipe array `TEXT[]`, transaksi eksplisit, dan `pgconn.PgError` (deteksi SQLSTATE `23505`). |
| `github.com/golang-jwt/jwt/v5` | `v5.4.0` | Penandatanganan dan verifikasi token sesi JWT HS256 dengan validasi metode signing dan *issuer* eksplisit. |
| `golang.org/x/crypto` | `v0.62.0` | Hashing kata sandi standar industri menggunakan `bcrypt` (`DefaultBcryptCost = 12`). |
| `golang.org/x/sync` | `v0.25.0` | Primitif `singleflight` untuk mencegah *thundering herd* pada kalkulasi cache `HygieneService`. |
| `github.com/joho/godotenv` | `v1.5.1` | Memuat file `.env` lokal secara opsional saat startup tanpa menimpa variabel environment OS. |
| **Sandbox Lokal (`cmd/mocksite`)** | Go `net/http` + `html/template` | Biner uji deterministik terpisah (`127.0.0.1:9090`) dengan panel kontrol real-time dan 11 skenario `/sites/*` tanpa ketergantungan build tool tambahan. |
| **PostgreSQL** | `19.0` (kompatibel `14+`) | RDBMS relasional dengan dukungan ekstensi `pg_trgm` (GIN trigram), partial unique index, index fungsional `lower(...)`, `TEXT[]`, `JSONB`, `SEQUENCE`, dan trigger PL/pgSQL. |

#### Frontend (`frontend/package.json`)
| Komponen / Paket | Versi Aktual | Peran & Alasan Pemilihan |
|------------------|--------------|--------------------------|
| **React** & `react-dom` | `^19.3.1` | Pustaka UI deklaratif berbasis komponen dengan dukungan hooks modern dan performa render stabil untuk dasbor padat data. |
| **TypeScript** | `^7.1.2` | Pemeriksaan tipe statis ketat (`strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`) yang menyinkronkan kontrak API backend dan frontend. |
| **Vite** & `@vitejs/plugin-react` | `^8.4.6` / `^6.4.0` | Dev server HMR instan dan bundler produksi ringan tanpa konfigurasi rumit. |
| **React Router** | `^8.5.5` | Routing SPA deklaratif dengan dukungan nested layout (`AppLayout`, `ProtectedRoute`), sinkronisasi query URL (`useSearchParams`), dan navigasi terprogram. |
| `@tanstack/react-query` | `^5.109.0` | Manajemen *server-state* deklaratif (caching `staleTime` 30 detik, *smart retry* menolak 4xx, `keepPreviousData`, `refetchInterval` otomatis untuk batch monitoring, invalidasi lintas domain, & `queryClient.clear()` untuk isolasi sesi RBAC). |
| `@tanstack/react-query-devtools` | `^5.109.0` | *(devDependencies)* Inspektor cache & query yang hanya dirender saat `import.meta.env.DEV` sehingga tidak masuk ke *production bundle*. |
| **Tailwind CSS** & `@tailwindcss/vite` | `^4.3.5` | Utilitas CSS modern (CSS-first `@import 'tailwindcss'` dan `@theme` EMQX-Warm Emerald) termasuk fallback `@media print` A4 Landscape. |
| **Lucide React** | `^1.96.0` | Set ikon SVG konsisten, ringan, dan *tree-shakeable* untuk seluruh navigasi, status badge, dan aksi tabel. |
| **jsPDF** | `^4.2.1` | Generasi langsung file PDF Laporan Eksekutif (A4 Landscape, kop berlogo PRIMA, footer nomor halaman) di sisi klien tanpa watermark header/footer bawaan browser. |
| **jsPDF-AutoTable** | `^5.0.9` | Penyusunan tabel ringkasan KPI dan tabel Layanan Prioritas Bermasalah otomatis di PDF dengan `overflow: 'linebreak'`, pengulangan header per halaman, dan proteksi baris tidak terbelah. |
| `@playwright/test` | `^1.66.1` | *(devDependencies)* Pengujian End-to-End otomatis lintas peran (`admin_kominfo`, `tim_csirt`, `operator_opd`) serta utilitas tangkapan layar dokumentasi. |

### 3.2 Architecture Decision Records (ADR)

| ID | Keputusan Arsitektur | Rasional & Konsekuensi |
|----|----------------------|------------------------|
| **ADR-01** | Menggunakan `chi v5` + `pgxpool` dengan SQL eksplisit | Memudahkan penggunaan fitur native PostgreSQL (`FILTER (WHERE ...)`, `ON CONFLICT DO UPDATE`, GIN `pg_trgm`, partial unique index, deteksi `SQLSTATE 23505`), serta menjamin performa dan keterbacaan kueri saat *handover*. |
| **ADR-02** | Kolom `name` dan `url` pada tabel `services` **sengaja tidak `UNIQUE`** | Mendeteksi duplikat entri dan duplikat URL di katalog Pemdigi adalah tugas inti **Pilar 2 (Data Hygiene)** dan **Pilar 3 (Similarity)**. Bila diblokir di level DB, data kotor dari Pemdigi tidak bisa diimpor untuk diaudit. Sebagai gantinya, disediakan index fungsional `idx_services_lower_name` dan `idx_services_lower_url`. |
| **ADR-03** | Memakai `CHECK` constraint alih-alih `CREATE TYPE ... ENUM` PostgreSQL | `CHECK` constraint pada kolom `VARCHAR` jauh lebih fleksibel untuk diubah via migrasi transaksional (seperti pada Migrasi `003` dan `004` saat memperluas nilai `review_status` dan `action` log) tanpa kerumitan `ALTER TYPE ... ADD VALUE` di luar blok transaksi. |
| **ADR-04** | Invariant `CHECK (service_a_id < service_b_id)` + `UNIQUE (service_a_id, service_b_id)` pada `similarity_pairs` | Memastikan setiap pasangan layanan $\{A, B\}$ hanya disimpan tepat satu baris (tidak pernah muncul ganda sebagai $(A,B)$ dan $(B,A)$) dan mencegah perbandingan layanan dengan dirinya sendiri, sehingga `UPSERT` deterministik dan aman. |
| **ADR-05** | Trigger *append-only* (`trg_ticket_logs_append_only`) + `ON DELETE RESTRICT` pada `ticket_logs` & `tickets` | Menjamin integritas *audit trail* tindak lanjut insiden dan eskalasi CSIRT langsung di level mesin database: setiap percobaan `UPDATE` atau `DELETE` pada `ticket_logs` otomatis digagalkan oleh PL/pgSQL `RAISE EXCEPTION`, dan layanan/tiket/aktor yang sudah memiliki catatan audit tidak dapat dihapus permanen. |
| **ADR-06** | *Soft delete* katalog layanan (`lifecycle_status = 'diarsipkan'` + `monitoring_enabled = FALSE`) | Menghapus layanan secara fisik akan merusak riwayat *health check*, histori tiket (`ON DELETE RESTRICT`), dan jejak audit SPBE. Pengarsipan menjaga integritas historis sekaligus otomatis mengeluarkan layanan dari target monitoring dan audit aktif. |
| **ADR-07** | Algoritma kemiripan TF-IDF Cosine + Jaccard ditulis murni di Go | Proses 101 layanan (5.050 pasangan) selesai dalam ~10 ms secara deterministik dengan bukti `shared_keywords` yang dapat diaudit. |
| **ADR-08** | Sesi autentikasi JWT HS256 disimpan di **`HttpOnly` cookie (`prima_session`)** dengan `SameSite=Lax`, verifikasi live `token_version`, & proteksi CSRF eksplisit | Melindungi token dari pencurian via XSS dibandingkan `localStorage`/`sessionStorage`, memungkinkan revokasi sesi seketika saat logout/reset sandi/ubah role (`token_version`), serta memitigasi CSRF lintas-origin maupun lintas-subdomain melalui `SameSite=Lax` + `Origin`/`Sec-Fetch-Site` + custom header `X-PRIMA-CSRF: 1` + `RequireContentType`. |
| **ADR-09** | *In-memory sliding-window rate limiter* murni Go pada login (per-IP & per-username) serta endpoint berat/ekspor (per-user) (`AUTH_RATE_LIMIT_TRUST_PROXY=false` default) | Meredam serangan *brute-force* dan penyalahgunaan proses berat pada deployment *single-node* lokal. Ekstraksi IP secara default hanya membaca `r.RemoteAddr` agar kebal *IP spoofing* (mendukung `TRUSTED_PROXY_COUNT` & `TRUSTED_PROXY_CIDRS` bila di belakang reverse proxy), dilengkapi batas 10.000 entri dengan *eviction* anti-OOM dan pembersihan berkala yang berhenti bersih saat `ctx.Done()`. |
| **ADR-10** | Migrasi *data fetching* ke **TanStack Query v5** + isolasi cache `queryClient.clear()` + modularisasi *Feature Slices* (`< 400` baris/halaman) | Menghapus seluruh boilerplate `useEffect` + `AbortController` dan `setInterval` manual, menyinkronkan invalidasi cache lintas domain secara deterministik, mencegah kebocoran data lintas peran (`admin_kominfo`/`tim_csirt`/`operator_opd`) di peramban bersama, serta memangkas 8 berkas UI terbesar dari 5.930 menjadi 2.638 baris (-55,5%) tanpa regresi visual. |

---

## 4. Arsitektur Backend & Struktur Kode

### 4.1 Pola Berlapis (*Layered Architecture*) & Batasan Tanggung Jawab

Backend PRIMA menerapkan pemisahan tanggung jawab searah:
`cmd` → `router` → `middleware` → `handler` → `service` *(bergantung pada interface)* → `repository` → `PostgreSQL`

| Lapisan | Tanggung Jawab Utama | Larangan Tegas |
|---------|----------------------|----------------|
| `cmd/api`, `cmd/migrate`, & `cmd/seed` | *Bootstrap*, muat konfigurasi, migrasi SQL idempoten, inisialisasi `pgxpool`, *dependency injection*, manajemen sinyal OS & *graceful shutdown*. | Tidak berisi logika bisnis maupun kueri SQL domain langsung. |
| `router` | Merakit urutan middleware global dan mendaftarkan seluruh 42 rute `/api/v1` beserta proteksi `RequireAuth`, `EnforcePasswordChanged`, `RequireRole`, & rate limiter. | Tidak memproses payload HTTP atau memanggil database. |
| `middleware` | Urusan lintas-endpoint: `RequestID`, `Logging`, `Recoverer`, `SecurityHeadersWithConfig`, `CORS`, `CSRFProtection`, `RequireContentType`, `Compress`, `NewLoginRateLimiter`, `NewRateLimiter`, `RequireAuth` (live `token_version`), `EnforcePasswordChanged`, `RequireRole`. | Tidak boleh mengubah logika domain bisnis. |
| `handler` | Decode JSON/query/multipart (dengan batas `MaxBytesReader`), panggil interface service, petakan error domain ke kode HTTP & envelope `httpx`. | **Dilarang** mengakses `pgxpool`/SQL langsung atau menulis aturan bisnis/state machine. |
| `service` | Orkestrasi aturan bisnis, validasi domain, pembatasan scope `operator_opd`/`tim_csirt`, *state machine* tiket, worker pool, ekspor CSV. Bergantung pada **interface** (bukan struct repository konkret). | **Dilarang** mengimpor `net/http` atau menulis SQL langsung. |
| `monitor`, `hygiene`, `similarity` | Mesin domain murni Go (*pure domain engines*) untuk Anti-SSRF/HTTP/TLS/Anomali, Audit Data Hygiene, dan TF-IDF Cosine/Jaccard. | Tidak bergantung pada PostgreSQL maupun HTTP handler. |
| `repository` | Eksekusi kueri SQL terparameterisasi (`$1, $2, ...`), manajemen transaksi `pgx.Tx`, pemetaan `pgx.ErrNoRows` & `pgconn.PgError` (`23505`). | **Dilarang** mengetahui detail HTTP status code, JSON envelope, atau cookie. |

### 4.2 Peta Lengkap Package & File Backend

```text
backend/
├── cmd/
│   ├── api/main.go                      # Entry point REST API server (appVersion = "0.5.0", wiring, scheduler, pruner, & shutdown)
│   ├── migrate/                         # CLI migrator SQL transaksional & idempoten (schema_migrations + advisory lock)
│   │   ├── main.go
│   │   └── main_test.go
│   ├── seed/                            # CLI seeder akun admin_kominfo, opt-in -e2e-users, -csv/-force-csv, & -reset-admin-password
│   │   ├── main.go
│   │   └── main_test.go
│   └── mocksite/                        # Server Virtual Mock Website Sandbox terpisah (127.0.0.1:9090)
│       ├── main.go                      # State runtime thread-safe, /control, /api/control, & 11 /sites/*
│       ├── templates.go                 # Template HTML/CSS/JS EMQX-Warm Emerald + favicon SVG PRIMA
│       └── main_test.go                 # Uji seluruh skenario mocksite terhadap monitor.Checker
├── seed/
│   ├── pemdigi_katalog.csv              # 101 layanan digital Pemdigi lintas 21 OPD (14 kolom; pic_name & pic_contact kosong)
│   └── sandbox_mock_services.csv        # 12 layanan sandbox uji Pilar 1-4 (127.0.0.1:9090/sites/*)
└── internal/
    ├── auth/
    │   ├── context.go                   # Konstanta 3 role (admin_kominfo, tim_csirt, operator_opd) & context Identity
    │   └── jwt.go                       # CookieName ("prima_session"), Claims (+token_version), TokenManager (Sign/Verify HS256)
    ├── config/
    │   ├── config.go                    # Config.Load(), validasi APP_ENV, DB_*, CORS, JWT, RATE_LIMIT_*, CSV_*, HYGIENE_*, MONITOR_*, TELEGRAM_*
    │   └── config_test.go               # Unit test validasi konfigurasi development vs production & fail-closed guards
    ├── database/
    │   └── postgres.go                  # NewPool()/NewPoolWithOptions() pgxpool (default MaxConns=25, MinConns=2, TimeZone=Asia/Jakarta)
    ├── httpx/
    │   ├── response.go                  # OK(), DecodeJSON(), IsTechnicalMessage(), sanitizeClientMessage(), Error/ErrorWithDetails (+request_id), & 15 kode error
    │   └── response_test.go             # Unit test sanitasi pesan error teknis, DecodeJSON (400/413), & request_id
    ├── notifier/
    │   ├── notifier.go                  # Kontrak Notifier, event Pilar 1 & 4, TelegramStatus, & NoopNotifier
    │   ├── telegram.go                  # TelegramNotifier async bounded worker pool, HTML escaping, retry, token redaction, & cooldown
    │   └── telegram_test.go             # Unit test payload JSON, escaping, cooldown/recovery reset, retry 500/429, & redaksi token
    ├── middleware/
    │   ├── auth.go                      # RequireAuth (JWT + live DB token_version/is_active), EnforcePasswordChanged (403), & RequireRole
    │   ├── auth_test.go                 # Unit test CORS (+Retry-After), RequireAuth (live session), EnforcePasswordChanged, & RequireRole
    │   ├── cors.go                      # CORS allowlist eksplisit + AllowCredentials + Expose-Headers (X-Request-Id, Retry-After)
    │   ├── csrf.go                      # CSRFProtection (Origin/Sec-Fetch-Site + X-PRIMA-CSRF: 1) & RequireContentType (415)
    │   ├── csrf_test.go                 # Unit test proteksi CSRF & validasi Content-Type (JSON/multipart)
    │   ├── logging.go                   # Access log terstruktur slog (tanpa query string agar rahasia aman)
    │   ├── logging_test.go              # Unit test logging middleware
    │   ├── ratelimit.go                 # Sliding-window rate limiter login (IP+username) & operasional (KeyByUserOrIP), 429, anti-spoofing, anti-OOM
    │   ├── ratelimit_test.go            # Unit test rate limiter (kuota, isolasi IP/username, trusted proxy CIDR, concurrency -race)
    │   ├── recoverer.go                 # Tangkap panic, catat stack trace ke log, balas JSON 500 ramah pengguna (+request_id)
    │   ├── recoverer_test.go            # Unit test pemulihan panic tanpa kebocoran detail teknis
    │   └── security_headers.go          # SecurityHeadersWithConfig (nosniff, DENY, CSP none, no-store, & HSTS khusus production)
    ├── monitor/
    │   ├── ssrf.go                      # ValidateIP, ValidateURL, SafeDialContext, extraBlockedPrefixes, MaxRedirects=5
    │   ├── checker.go                   # Checker HTTP/TLS, klasifikasi 6 status, ekstraksi SSL, sanitasi error
    │   ├── analyzer.go                  # ExtractTitle (maks. 500 rune), DetectAnomalies (28 aturan, batas 256 KB)
    │   └── monitor_test.go              # Unit test Anti-SSRF, redirect guard, SSL, & deteksi anomali konten
    ├── hygiene/
    │   ├── auditor.go                   # Audit() deterministik 7 aturan, NormalizeURL/Name, skor 0–100, ranking OPD
    │   └── auditor_test.go              # Unit test 7 aturan Data Hygiene & deteksi duplikat lintas-OPD
    ├── similarity/
    │   ├── stopwords.go                 # GovernmentStopwords (kosakata generik Pemkab Bekasi & Bahasa Indonesia)
    │   ├── engine.go                    # Tokenize, buildTFIDFVectors, cosine/jaccard, ComputePairs, classifyPair
    │   └── engine_test.go               # Unit test TF-IDF Cosine/Jaccard & dataset nyata Pemdigi (101 layanan)
    ├── router/
    │   └── router.go                    # Perakitan middleware global & registrasi seluruh 42 endpoint /api/v1
    ├── handler/
    │   ├── audit_handler.go             # GET /audit-logs (admin_kominfo, read-only)
    │   ├── health_handler.go            # GET /health (minimal di production) & GET /health/details (admin_kominfo)
    │   ├── auth_handler.go              # POST /auth/login, POST /auth/logout, GET /auth/me, POST /auth/change-password
    │   ├── service_handler.go           # CRUD /services, /services/opds, /services/import-csv (maks. 5 MB + batas baris)
    │   ├── monitoring_handler.go        # /dashboard/summary, /health-checks/*, /services/{id}/check & health-checks
    │   ├── hygiene_handler.go           # /hygiene/summary, /hygiene/issues
    │   ├── similarity_handler.go        # POST /similarity/run (202 async), GET /similarity/status, /pairs, PATCH /pairs/{id}/review
    │   ├── ticket_handler.go            # /tickets, /tickets/assignees, /{id}, /{id}/status, /{id}/comments (+ 409)
    │   ├── report_handler.go            # /reports/services.csv, /reports/similarity.csv, /reports/tickets.csv, /reports/tickets.json
    │   ├── notification_handler.go      # GET /notifications/telegram/status & POST /notifications/telegram/test (admin_kominfo)
    │   ├── user_handler.go              # CRUD /users, PATCH /users/{id}/status, POST /users/{id}/reset-password (admin_kominfo)
    │   └── *_test.go                    # error_response_test, notification_handler_test, ticket_handler_test, user_handler_test
    ├── service/
    │   ├── password_policy.go           # ValidatePassword (min. 12 char, maks. 72 byte, kompleksitas, blocklist) & DefaultBcryptCost=12
    │   ├── auth_service.go              # Verifikasi bcrypt tahan timing-attack, JWT + token_version, ChangePassword, Logout
    │   ├── health_service.go            # Cek Ping DB (timeout 3s), versi PostgreSQL, status scheduler, & cek 7 tabel inti
    │   ├── service_service.go           # Validasi katalog, masking pic_contact lintas-OPD, scope operator_opd, ImportCSV (+batas baris)
    │   ├── monitoring_service.go        # CheckOne, worker pool StartRunAll anti-overlap, StartScheduler, & StartRetentionPruner (5.000/batch)
    │   ├── hygiene_service.go           # Orkestrasi audit hygiene, cache TTL + singleflight + invalidasi, filter/pagination, scope OPD
    │   ├── similarity_service.go        # Eksekusi asinkron StartRun/GetRunStatus/WaitActiveRun + SyncPairs & validasi review manusia
    │   ├── ticket_service.go            # State machine, RBAC 3 role, eskalasi CSIRT, penyusunan log audit
    │   ├── report_service.go            # Encoder CSV UTF-8 BOM, format WIB, sanitasi CSV formula injection, & ExportTicketsJSON
    │   ├── user_service.go              # CRUD pengguna, validasi domain email (@bekasikab.go.id/@gmail.com), anti-lockout, reset sandi lokal
    │   └── *_test.go                    # 10 file unit test (auth, health, hygiene, monitoring, password_policy, report, service, similarity, ticket, user)
    └── repository/
        ├── audit_repository.go          # Pencatatan & query read-only tabel append-only audit_logs
        ├── health_repository.go         # Ping, server_version, to_regclass cek 7 tabel inti
        ├── user_repository.go           # FindByUsername/ID, FindSessionStateByID, IncrementTokenVersion, CRUD user, EnsureAdmin/User
        ├── service_repository.go        # CRUD services + kolom denormalisasi health terakhir (tanpa LATERAL) + export
        ├── health_check_repository.go   # Transaksi RecordCheck (update 11 kolom denorm services), DeleteOlderThanBatch, GetDashboardSummary
        ├── hygiene_repository.go        # ListActiveForAudit langsung dari kolom denormalisasi tabel services
        ├── similarity_repository.go     # SyncPairs (UPSERT preservasi review + bersihkan stale), ListPairs, UpdateReview
        ├── ticket_repository.go         # Create (seq_ticket_code + anti-duplikasi + 23505), UpdateStatus, AddComment
        ├── sql_util.go                  # Helper normalisasi/escape LIKE SQL aman
        └── *_test.go                    # 5 file unit test (health_check, similarity, sql_util, ticket, user)
```

### 4.3 Siklus Hidup Server (`backend/cmd/api/main.go`)

1. **Pemuatan & Validasi Konfigurasi (`config.Load`):** Membaca `.env` (jika ada, tanpa menimpa env OS) lalu memvalidasi seluruh parameter wajib (`APP_ENV`, `DATABASE_URL`, `DB_MAX_CONNS > MONITOR_WORKERS`, `CORS_ALLOWED_ORIGINS` tanpa wildcard & wajib `https://` saat `production`, `JWT_SECRET` minimal 32 karakter, rentang `JWT_TTL_HOURS`, `AUTH_RATE_LIMIT_*`, `RATE_LIMIT_*`, `CSV_IMPORT_MAX_ROWS`, `HYGIENE_CACHE_TTL_SECONDS`, `MONITOR_*`, `HEALTH_CHECK_RETENTION_DAYS`, dan `TELEGRAM_*`). Pada `APP_ENV=production`, `DATABASE_URL` dengan `sslmode=disable` ditolak kecuali `DB_ALLOW_INSECURE_SSL=true` diset eksplisit. Untuk `MONITOR_DEV_ALLOWLIST_HOSTS`, `config.Load()` memberlakukan aturan *fail-fast*: startup langsung gagal jika diisi pada `APP_ENV=production` atau memuat host non-loopback/tanpa port. Pada `cmd/api/main.go`, allowlist ini hanya diteruskan ke `monitor.Checker` saat `APP_ENV=development` (tidak pernah aktif di produksi).
2. **Inisialisasi Logger & Sinyal OS:** Menggunakan `log/slog` berformat teks (`LevelDebug`) pada `development` dan JSON (`LevelInfo`) pada `production`, serta `signal.NotifyContext` untuk menangkap `os.Interrupt` dan `syscall.SIGTERM`.
3. **Inisialisasi Pool PostgreSQL (`database.NewPoolWithOptions`):** Membentuk `pgxpool` bersifat *lazy* dengan konfigurasi `MaxConns = DB_MAX_CONNS` (default `25`, wajib `> MONITOR_WORKERS`), `MinConns = DB_MIN_CONNS` (default `2`), `MaxConnLifetime = 1 jam`, `MaxConnIdleTime = 5 menit`, `HealthCheckPeriod = 30 detik`, `ConnectTimeout = 5 detik`, dan `RuntimeParams["TimeZone"] = "Asia/Jakarta"`. Dilakukan uji `pool.Ping` awal (timeout 5 detik); jika DB belum siap, server **tetap menyala** sambil mencatat peringatan agar `GET /api/v1/health` dapat melaporkan kondisi `503 DATABASE_UNAVAILABLE`.
4. **Wiring Dependency, Rate Limiters, Cache Hygiene, Scheduler, & Retention Pruner:** Merakit seluruh repository → service → handler (termasuk `auditRepo` ke `AuthHandler`, `ServiceHandler`, `UserHandler`, dan `AuditHandler`), menyetel `CSV_IMPORT_MAX_ROWS` dan cache `HygieneService` (`HYGIENE_CACHE_TTL_SECONDS` + invalidasi otomatis dari `ServiceCatalogService` & `MonitoringService`), serta menginisialisasi 4 rate limiter (`NewLoginRateLimiter` per-IP & per-username, serta `CheckRateLimit`, `HeavyRateLimit`, dan `ReportsRateLimit` berbasis `KeyByUserOrIP`). Bila `MONITOR_ENABLED=true`, `monitoringSvc.StartScheduler(ctx, cfg.MonitorInterval)` dijalankan; selanjutnya `monitoringSvc.StartRetentionPruner(ctx, cfg.HealthCheckRetentionDays, 24*time.Hour)` dijalankan untuk pemangkasan riwayat `health_checks` berkala per 5.000 baris.
5. **Konfigurasi HTTP Server Timeouts:**
   - `ReadHeaderTimeout`: `5 detik` (mitigasi *Slowloris*)
   - `ReadTimeout`: `15 detik`
   - `WriteTimeout`: `60 detik` (mengakomodasi unggah/impor CSV dan health check tunggal)
   - `IdleTimeout`: `60 detik`
   - `MaxHeaderBytes`: `1 MiB` (`1 << 20`)
6. **Graceful Shutdown:** Saat sinyal berhenti diterima, server memanggil `srv.Shutdown` dengan batas waktu `10 detik`, lalu menunggu secara aman dengan `waitWithTimeout`: `monitoringSvc.WaitActiveBatch()` (`20 detik`), `similaritySvc.WaitActiveRun()` (`20 detik`), dan `tgNotifier.Wait()` + `closeNotifier()` (`10 detik`) sebelum `pool.Close()` dieksekusi.

---

## 5. Desain Database, Skema Relasional, & Migrasi

### 5.1 Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    users {
        BIGINT id PK
        VARCHAR_50 username UK
        VARCHAR_255 password_hash
        VARCHAR_120 full_name
        VARCHAR_160 email UK
        VARCHAR_20 role
        VARCHAR_160 opd_name
        BOOLEAN is_active
        INTEGER token_version
        BOOLEAN must_change_password
        TIMESTAMPTZ last_login_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    services {
        BIGINT id PK
        VARCHAR_160 name
        VARCHAR_40 acronym
        VARCHAR_255 url
        TEXT description
        VARCHAR_160 opd_name
        VARCHAR_30 category
        VARCHAR_20 ownership
        VARCHAR_20 access_scope
        VARCHAR_20 lifecycle_status
        VARCHAR_120 pic_name
        VARCHAR_120 pic_contact
        SMALLINT release_year
        VARCHAR_25 catalog_source
        BOOLEAN monitoring_enabled
        VARCHAR_20 last_health_status
        TIMESTAMPTZ last_checked_at
        SMALLINT last_http_status_code
        INTEGER last_latency_ms
        VARCHAR_255 last_ssl_issuer
        TIMESTAMPTZ last_ssl_expires_at
        INTEGER last_ssl_days_remaining
        TEXT_ARRAY last_anomaly_flags
        INTEGER last_anomaly_count
        VARCHAR_500 last_page_title
        TEXT last_error_message
        BIGINT created_by FK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    health_checks {
        BIGINT id PK
        BIGINT service_id FK
        TIMESTAMPTZ checked_at
        VARCHAR_20 status
        SMALLINT http_status_code
        INTEGER latency_ms
        VARCHAR_500 final_url
        VARCHAR_255 ssl_issuer
        TIMESTAMPTZ ssl_expires_at
        INTEGER ssl_days_remaining
        VARCHAR_500 page_title
        TEXT_ARRAY anomaly_flags
        TEXT error_message
        VARCHAR_20 trigger_source
        BIGINT triggered_by FK
    }

    similarity_pairs {
        BIGINT id PK
        BIGINT service_a_id FK
        BIGINT service_b_id FK
        NUMERIC_5_4 cosine_score
        NUMERIC_5_4 jaccard_score
        NUMERIC_5_4 combined_score
        NUMERIC_5_4 description_cosine
        VARCHAR_30 category
        TEXT_ARRAY shared_keywords
        BOOLEAN same_url
        VARCHAR_20 algorithm_version
        VARCHAR_40 review_status
        TEXT review_note
        BIGINT reviewed_by FK
        TIMESTAMPTZ reviewed_at
        TIMESTAMPTZ computed_at
    }

    tickets {
        BIGINT id PK
        VARCHAR_20 ticket_code UK
        BIGINT service_id FK
        BIGINT health_check_id FK
        BIGINT similarity_pair_id FK
        VARCHAR_40 hygiene_issue_type
        VARCHAR_30 source
        VARCHAR_200 title
        TEXT description
        VARCHAR_20 category
        VARCHAR_10 priority
        VARCHAR_15 status
        VARCHAR_20 escalation_target
        TIMESTAMPTZ escalated_at
        BIGINT reporter_id FK
        BIGINT assignee_id FK
        TEXT resolution_note
        TIMESTAMPTZ resolved_at
        TIMESTAMPTZ closed_at
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    ticket_logs {
        BIGINT id PK
        BIGINT ticket_id FK
        BIGINT actor_id FK
        VARCHAR_20 action
        VARCHAR_15 from_status
        VARCHAR_15 to_status
        TEXT note
        TIMESTAMPTZ created_at
    }

    audit_logs {
        BIGINT id PK
        BIGINT actor_user_id FK
        VARCHAR_80 actor_username
        VARCHAR_50 action
        VARCHAR_40 target_type
        VARCHAR_64 target_id
        VARCHAR_64 ip_address
        VARCHAR_300 user_agent
        VARCHAR_16 status
        TEXT summary
        JSONB metadata
        TIMESTAMPTZ created_at
    }

    users ||--o{ services : "created_by (SET NULL)"
    users ||--o{ health_checks : "triggered_by (SET NULL)"
    users ||--o{ similarity_pairs : "reviewed_by (SET NULL)"
    users ||--o{ tickets : "reporter_id (RESTRICT)"
    users ||--o{ tickets : "assignee_id (SET NULL)"
    users ||--o{ ticket_logs : "actor_id (RESTRICT)"
    users ||--o{ audit_logs : "actor_user_id (SET NULL)"

    services ||--o{ health_checks : "service_id (CASCADE)"
    services ||--o{ similarity_pairs : "service_a_id (CASCADE)"
    services ||--o{ similarity_pairs : "service_b_id (CASCADE)"
    services ||--o{ tickets : "service_id (RESTRICT)"

    health_checks ||--o{ tickets : "health_check_id (SET NULL)"
    similarity_pairs ||--o{ tickets : "similarity_pair_id (SET NULL)"
    tickets ||--o{ ticket_logs : "ticket_id (RESTRICT)"
```

### 5.2 Spesifikasi Detail 7 Tabel Inti (Kondisi Final Pasca Migrasi `001`–`011`)

#### 1. Tabel `users`
Menyimpan akun pengguna lokal (`bcrypt` + JWT `HttpOnly` cookie) dan peran akses RBAC.

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `username` | `VARCHAR(50)` | `NOT NULL` | `CHECK (username ~ '^[a-z0-9_.]{3,50}$')`; unik case-insensitive via `uq_users_username`. |
| `password_hash` | `VARCHAR(255)` | `NOT NULL` | Hash `bcrypt` (tidak pernah diserialisasi ke JSON: `json:"-"`). Wajib tidak kosong via `chk_users_password_hash_not_blank` *(Migrasi 011)*. |
| `full_name` | `VARCHAR(120)` | `NOT NULL` | Nama lengkap tampilan pengguna. |
| `email` | `VARCHAR(160)` | `NULL` | *(Migrasi 005)* `CHECK (email IS NULL OR btrim(email) <> '')`; unik case-insensitive via partial index `uq_users_email`. |
| `role` | `VARCHAR(20)` | `NOT NULL`, `'operator_opd'` | `CHECK (role IN ('admin_kominfo', 'tim_csirt', 'operator_opd'))`. |
| `opd_name` | `VARCHAR(160)` | `NULL` | Wajib terisi jika `role = 'operator_opd'` (`chk_users_operator_has_opd`). |
| `is_active` | `BOOLEAN` | `NOT NULL`, `TRUE` | Status aktif akun; akun nonaktif ditolak login & `/auth/me`. |
| `token_version` | `INTEGER` | `NOT NULL`, `1` | *(Migrasi 006)* Versi sesi JWT untuk revokasi seketika saat logout, ubah role/OPD, nonaktifkan akun, atau ganti/reset sandi. |
| `must_change_password` | `BOOLEAN` | `NOT NULL`, `FALSE` | *(Migrasi 007)* Memaksa ganti sandi melalui `/auth/change-password` pasca reset sandi oleh admin. |
| `last_login_at` | `TIMESTAMPTZ` | `NULL` | Diperbarui setiap login berhasil. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Waktu pembuatan akun. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Diperbarui otomatis oleh trigger `trg_users_updated_at`. |

**Index `users`:** `uq_users_username ON users (lower(username))` (UNIQUE), `uq_users_email ON users (lower(email)) WHERE email IS NOT NULL` (UNIQUE), `idx_users_role ON users (role)`, `idx_users_is_active ON users (is_active)`, `idx_users_opd_name ON users (opd_name) WHERE opd_name IS NOT NULL`, `idx_users_opd_norm ON users (lower(COALESCE(btrim(opd_name), '')))` *(Migrasi 009)*.

#### 2. Tabel `services`
Katalog utama layanan digital (Pemdigi & inventaris internal). Kolom `name` dan `url` sengaja tidak unik agar duplikat dapat diaudit Pilar 2 & 3.

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `name` | `VARCHAR(160)` | `NOT NULL` | `CHECK (btrim(name) <> '')`. |
| `acronym` | `VARCHAR(40)` | `NULL` | Singkatan layanan (mis. `SIASN`, `SIMPAD`). |
| `url` | `VARCHAR(255)` | `NULL` | `CHECK (url IS NULL OR url ~* '^https?://')`. |
| `description` | `TEXT` | `NOT NULL`, `''` | Deskripsi fungsi layanan (masukan utama Pilar 2 & 3). |
| `opd_name` | `VARCHAR(160)` | `NOT NULL` | Nama Perangkat Daerah pengelola layanan. |
| `category` | `VARCHAR(30)` | `NOT NULL`, `'layanan_publik'` | `CHECK (category IN ('layanan_publik', 'administrasi_pemerintahan'))`. |
| `ownership` | `VARCHAR(20)` | `NOT NULL`, `'lokal_pemkab'` | `CHECK (ownership IN ('lokal_pemkab', 'aplikasi_pusat', 'non_web'))`. |
| `access_scope` | `VARCHAR(20)` | `NOT NULL`, `'publik'` | `CHECK (access_scope IN ('publik', 'intranet', 'desktop_mobile'))`. |
| `lifecycle_status` | `VARCHAR(20)` | `NOT NULL`, `'aktif'` | `CHECK (lifecycle_status IN ('aktif', 'perlu_evaluasi', 'kaji_konsolidasi', 'diarsipkan'))`. |
| `pic_name` | `VARCHAR(120)` | `NULL` | Nama PIC OPD. |
| `pic_contact` | `VARCHAR(120)` | `NULL` | Kontak/nomor PIC OPD. |
| `release_year` | `SMALLINT` | `NULL` | `CHECK (release_year IS NULL OR release_year BETWEEN 1990 AND 2100)`. |
| `catalog_source` | `VARCHAR(25)` | `NOT NULL`, `'pemdigi'` | `CHECK (catalog_source IN ('pemdigi', 'inventaris_internal'))`. |
| `monitoring_enabled` | `BOOLEAN` | `NOT NULL`, `TRUE` | Menentukan apakah layanan diikutkan dalam *run-all* Pilar 1. |
| `last_health_status` | `VARCHAR(20)` | `NULL` | `CHECK (NULL OR IN ('up', 'down', 'degraded', 'anomaly', 'error', 'skipped'))`. |
| `last_checked_at` | `TIMESTAMPTZ` | `NULL` | Waktu pengecekan kesehatan terakhir (denormalisasi terindeks). |
| `last_http_status_code` | `SMALLINT` | `NULL` | *(Migrasi 010)* Kode status HTTP pengecekan terakhir. |
| `last_latency_ms` | `INTEGER` | `NULL` | *(Migrasi 010)* Latensi respons (ms) pengecekan terakhir. |
| `last_ssl_issuer` | `VARCHAR(255)` | `NULL` | *(Migrasi 010)* Penerbit sertifikat TLS/SSL terakhir. |
| `last_ssl_expires_at` | `TIMESTAMPTZ` | `NULL` | *(Migrasi 010)* Tanggal kedaluwarsa sertifikat TLS/SSL terakhir. |
| `last_ssl_days_remaining` | `INTEGER` | `NULL` | *(Migrasi 010)* Sisa hari masa aktif sertifikat TLS/SSL terakhir. |
| `last_anomaly_flags` | `TEXT[]` | `NULL` | *(Migrasi 010)* Daftar temuan anomali terakhir. |
| `last_anomaly_count` | `INTEGER` | `NULL`, `0` | *(Migrasi 010)* Jumlah temuan anomali terakhir. |
| `last_page_title` | `VARCHAR(500)` | `NULL` | *(Migrasi 010)* Judul halaman (`<title>`) terakhir untuk audit Pilar 2. |
| `last_error_message` | `TEXT` | `NULL` | *(Migrasi 010)* Pesan error jaringan/TLS/SSRF terakhir. |
| `created_by` | `BIGINT` | `NULL` | FK → `users(id) ON DELETE SET NULL`. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Waktu dibuat. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Diperbarui otomatis oleh trigger `trg_services_updated_at`. |

**Index `services`:**
- `idx_services_opd_name (opd_name)` & `idx_services_opd_norm (lower(btrim(opd_name)))` *(Migrasi 009)*
- `idx_services_lifecycle_status (lifecycle_status)`
- `idx_services_health_status (last_health_status)`
- `idx_services_last_checked_at (last_checked_at DESC) WHERE last_checked_at IS NOT NULL` *(Migrasi 010)*
- `idx_services_created_by (created_by)`
- `idx_services_lower_name (lower(name))` *(index fungsional audit duplikat nama)*
- `idx_services_lower_url (lower(url)) WHERE url IS NOT NULL` *(index fungsional parsial audit duplikat URL)*
- `idx_services_monitorable (id) WHERE monitoring_enabled AND url IS NOT NULL AND lifecycle_status <> 'diarsipkan'` *(index parsial worker Pilar 1)*
- `idx_services_name_trgm USING GIN (name gin_trgm_ops)` & `idx_services_opd_name_trgm USING GIN (opd_name gin_trgm_ops)` *(Migrasi 009)*

#### 3. Tabel `health_checks`
Riwayat lengkap setiap pengecekan eksternal HTTP/TLS/anomali konten (Pilar 1).

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `service_id` | `BIGINT` | `NOT NULL` | FK → `services(id) ON DELETE CASCADE`. |
| `checked_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Stempel waktu pengecekan (UTC di DB, ditampilkan WIB). |
| `status` | `VARCHAR(20)` | `NOT NULL` | `CHECK (status IN ('up', 'down', 'degraded', 'anomaly', 'error', 'skipped'))`. |
| `http_status_code` | `SMALLINT` | `NULL` | `CHECK (NULL OR BETWEEN 100 AND 599)`. |
| `latency_ms` | `INTEGER` | `NULL` | `CHECK (NULL OR >= 0)`. |
| `final_url` | `VARCHAR(500)` | `NULL` | *(Migrasi 002)* URL akhir setelah mengikuti HTTP redirect. |
| `ssl_issuer` | `VARCHAR(255)` | `NULL` | *(Migrasi 002)* Penerbit sertifikat TLS/SSL (`CommonName (Organization)`). |
| `ssl_expires_at` | `TIMESTAMPTZ` | `NULL` | Tanggal kedaluwarsa sertifikat (`cert.NotAfter`). |
| `ssl_days_remaining` | `INTEGER` | `NULL` | Sisa hari aktif sertifikat (bisa negatif bila kedaluwarsa). |
| `page_title` | `VARCHAR(500)` | `NULL` | Ekstraksi tag `<title>` HTML (dipakai juga oleh Pilar 2 *metadata mismatch*). |
| `anomaly_flags` | `TEXT[]` | `NOT NULL`, `'{}'` | Daftar temuan anomali berformat `kategori:frasa` (mis. `judol:slot gacor`). |
| `error_message` | `TEXT` | `NULL` | Pesan kegagalan jaringan/TLS/SSRF yang sudah disanitasi. |
| `trigger_source` | `VARCHAR(20)` | `NOT NULL`, `'scheduler'` | `CHECK (trigger_source IN ('scheduler', 'manual'))`. |
| `triggered_by` | `BIGINT` | `NULL` | FK → `users(id) ON DELETE SET NULL` (`NULL` untuk scheduler). |

**Index `health_checks`:** `idx_health_checks_service_time (service_id, checked_at DESC, id DESC)` *(diselaraskan Migrasi 008)*, `idx_health_checks_checked_at (checked_at DESC)` *(Migrasi 008)*, `idx_health_checks_status_time (status, checked_at DESC)`, `idx_health_checks_triggered_by (triggered_by)`.

#### 4. Tabel `similarity_pairs`
Hasil pemindaian kemiripan fungsi TF-IDF Cosine + Jaccard beserta keputusan tinjauan manusia (Pilar 3).

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `service_a_id` | `BIGINT` | `NOT NULL` | FK → `services(id) ON DELETE CASCADE`. |
| `service_b_id` | `BIGINT` | `NOT NULL` | FK → `services(id) ON DELETE CASCADE`; `CHECK (service_a_id < service_b_id)` & `UNIQUE (service_a_id, service_b_id)`. |
| `cosine_score` | `NUMERIC(5,4)` | `NOT NULL` | Skor Cosine teks gabungan (`BETWEEN 0 AND 1`). |
| `jaccard_score` | `NUMERIC(5,4)` | `NOT NULL` | Skor Jaccard himpunan token (`BETWEEN 0 AND 1`). |
| `combined_score` | `NUMERIC(5,4)` | `NOT NULL` | `0.7*cosine + 0.3*jaccard` (`BETWEEN 0 AND 1`). |
| `description_cosine` | `NUMERIC(5,4)` | `NOT NULL`, `0` | *(Migrasi 003)* Skor Cosine khusus teks deskripsi (`BETWEEN 0 AND 1`). |
| `category` | `VARCHAR(30)` | `NOT NULL`, `'potensi_irisan_fungsi'` | *(Migrasi 003)* `CHECK (category IN ('duplikat_entri', 'indikasi_copy_paste', 'potensi_irisan_fungsi'))`. |
| `shared_keywords` | `TEXT[]` | `NOT NULL`, `'{}'` | *(Migrasi 003)* Maksimal 15 kata kunci beririsan teratas sebagai bukti transparansi. |
| `same_url` | `BOOLEAN` | `NOT NULL`, `FALSE` | *(Migrasi 003)* `TRUE` bila URL ternormalisasi identik. |
| `algorithm_version` | `VARCHAR(20)` | `NOT NULL` | Versi mesin algoritma (`tfidf-cj-v1`). |
| `review_status` | `VARCHAR(40)` | `NOT NULL`, `'perlu_ditinjau'` | *(Migrasi 003)* `CHECK (IN ('perlu_ditinjau', 'duplikat_dikonfirmasi', 'irisan_rekomendasi_integrasi', 'beda_fungsi_abaikan'))`. |
| `review_note` | `TEXT` | `NULL` | Catatan keputusan tinjauan manusia. |
| `reviewed_by` | `BIGINT` | `NULL` | FK → `users(id) ON DELETE SET NULL`. Wajib `NOT NULL` jika `review_status <> 'perlu_ditinjau'`. |
| `reviewed_at` | `TIMESTAMPTZ` | `NULL` | Wajib `NOT NULL` bersama `reviewed_by` jika sudah ditinjau (`chk_similarity_pairs_review_complete`). |
| `computed_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Waktu eksekusi analisis terakhir. |

**Index `similarity_pairs`:** `uq_similarity_pairs_pair (service_a_id, service_b_id)` (UNIQUE), `idx_similarity_pairs_service_b (service_b_id)`, `idx_similarity_pairs_review_rank (review_status, combined_score DESC)`, `idx_similarity_pairs_reviewed_by (reviewed_by)`, `idx_similarity_pairs_category_score (category, combined_score DESC)`, `idx_similarity_pairs_review_computed (review_status, computed_at)` *(Migrasi 009)*.

#### 5. Tabel `tickets`
Catatan tiket insiden, temuan kualitas data, dan tindak lanjut rasionalisasi lintas pilar (Pilar 4).

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `ticket_code` | `VARCHAR(20)` | `NOT NULL`, `UNIQUE` | Format `INC-YYYY-0001` (`CHECK (ticket_code ~ '^INC-[0-9]{4}-[0-9]{4,}$')`), diisi dari `seq_ticket_code`. |
| `service_id` | `BIGINT` | `NOT NULL` | FK → `services(id) ON DELETE RESTRICT`. |
| `health_check_id` | `BIGINT` | `NULL` | FK → `health_checks(id) ON DELETE SET NULL`. |
| `similarity_pair_id` | `BIGINT` | `NULL` | *(Migrasi 004)* FK → `similarity_pairs(id) ON DELETE SET NULL`. |
| `hygiene_issue_type` | `VARCHAR(40)` | `NULL` | *(Migrasi 004)* `CHECK (NULL OR IN 7 jenis isu Data Hygiene)`. |
| `source` | `VARCHAR(30)` | `NOT NULL`, `'manual'` | *(Migrasi 004)* `CHECK (source IN ('manual', 'health_check', 'data_hygiene', 'similarity'))`. |
| `title` | `VARCHAR(200)` | `NOT NULL` | `CHECK (btrim(title) <> '')`. |
| `description` | `TEXT` | `NOT NULL`, `''` | Detail kronologi/temuan tiket. |
| `category` | `VARCHAR(20)` | `NOT NULL` | `CHECK (category IN ('downtime', 'ssl', 'content_anomaly', 'data_hygiene', 'rationalization', 'other'))`. |
| `priority` | `VARCHAR(10)` | `NOT NULL`, `'medium'` | `CHECK (priority IN ('low', 'medium', 'high', 'critical'))`. |
| `status` | `VARCHAR(15)` | `NOT NULL`, `'open'` | `CHECK (status IN ('open', 'in_progress', 'resolved', 'closed'))`. |
| `escalation_target` | `VARCHAR(20)` | `NOT NULL`, `'pic_opd'` | `CHECK (escalation_target IN ('pic_opd', 'admin_pemdigi', 'bekasikab_csirt'))`. |
| `escalated_at` | `TIMESTAMPTZ` | `NULL` | *(Migrasi 004)* Stempel waktu saat dieskalasi ke `bekasikab_csirt`. |
| `reporter_id` | `BIGINT` | `NOT NULL` | FK → `users(id) ON DELETE RESTRICT`. |
| `assignee_id` | `BIGINT` | `NULL` | FK → `users(id) ON DELETE SET NULL`. |
| `resolution_note` | `TEXT` | `NULL` | Catatan/bukti perbaikan saat status diubah menjadi `resolved`. |
| `resolved_at` | `TIMESTAMPTZ` | `NULL` | Wajib `NOT NULL` jika `status IN ('resolved', 'closed')` (`chk_tickets_resolved_timestamp`). |
| `closed_at` | `TIMESTAMPTZ` | `NULL` | Wajib `NOT NULL` jika `status = 'closed'` (`chk_tickets_closed_timestamp`). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Waktu tiket dibuat. |
| `updated_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Diperbarui otomatis oleh trigger `trg_tickets_updated_at`. |

**Index `tickets`:**
- `uq_tickets_ticket_code (ticket_code)` (UNIQUE)
- `uq_tickets_active_service_category (service_id, category) WHERE status IN ('open', 'in_progress')` *(Partial Unique Index anti-duplikasi tiket aktif — Migrasi 004)*
- `idx_tickets_status_created (status, created_at DESC)`
- `idx_tickets_service_id (service_id)`
- `idx_tickets_health_check_id (health_check_id)`
- `idx_tickets_reporter_id (reporter_id)`
- `idx_tickets_assignee_id (assignee_id)`
- `idx_tickets_escalation (escalation_target) WHERE status IN ('open', 'in_progress')`
- `idx_tickets_source (source)`
- `idx_tickets_similarity_pair_id (similarity_pair_id) WHERE similarity_pair_id IS NOT NULL`
- `idx_tickets_title_trgm USING GIN (title gin_trgm_ops)` & `idx_tickets_ticket_code_trgm USING GIN (ticket_code gin_trgm_ops)` *(Migrasi 009)*

#### 6. Tabel `ticket_logs`
Log kronologi tindak lanjut bersifat **append-only** untuk seluruh perubahan pada tiket.

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `ticket_id` | `BIGINT` | `NOT NULL` | FK → `tickets(id) ON DELETE RESTRICT`. |
| `actor_id` | `BIGINT` | `NOT NULL` | FK → `users(id) ON DELETE RESTRICT`. |
| `action` | `VARCHAR(20)` | `NOT NULL` | *(Migrasi 004)* `CHECK (action IN ('created', 'status_changed', 'assigned', 'escalated', 'priority_changed', 'commented'))`. |
| `from_status` | `VARCHAR(15)` | `NULL` | Status sebelum perubahan (`open`/`in_progress`/`resolved`/`closed`). |
| `to_status` | `VARCHAR(15)` | `NULL` | Status sesudah perubahan; wajib bersama `from_status` jika `action = 'status_changed'`. |
| `note` | `TEXT` | `NULL` | Catatan perubahan, bukti perbaikan, alasan eskalasi, atau komentar. |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Stempel waktu permanen. |

**Index `ticket_logs`:** `idx_ticket_logs_ticket_time (ticket_id, created_at)`, `idx_ticket_logs_actor_id (actor_id)`.

#### 7. Tabel `audit_logs`
Log forensik keamanan dan administrasi akun bersifat **append-only** *(Migrasi 007)* untuk mencatat login (berhasil/gagal), logout, ganti kata sandi, manajemen pengguna, dan impor CSV.

| Kolom | Tipe Data | Null / Default | Keterangan & Constraint |
|-------|-----------|----------------|-------------------------|
| `id` | `BIGINT` | `NOT NULL`, `GENERATED ALWAYS AS IDENTITY` | Primary Key. |
| `actor_user_id` | `BIGINT` | `NULL` | FK → `users(id) ON DELETE SET NULL`. |
| `actor_username` | `VARCHAR(80)` | `NULL` | Username aktor pada saat kejadian. |
| `action` | `VARCHAR(50)` | `NOT NULL` | `CHECK (btrim(action) <> '')` (mis. `auth.login`, `user.create`, `service.import_csv`). |
| `target_type` | `VARCHAR(40)` | `NULL` | Jenis entitas target (mis. `user`, `service_catalog`). |
| `target_id` | `VARCHAR(64)` | `NULL` | Pengenal target kejadian. |
| `ip_address` | `VARCHAR(64)` | `NULL` | IP klien hasil ekstraksi `ExtractClientIP`. |
| `user_agent` | `VARCHAR(300)` | `NULL` | User-Agent permintaan HTTP. |
| `status` | `VARCHAR(16)` | `NOT NULL` | `CHECK (status IN ('success', 'failure'))`. |
| `summary` | `TEXT` | `NOT NULL`, `''` | Ringkasan kejadian ramah audit. |
| `metadata` | `JSONB` | `NOT NULL`, `'{}'::jsonb` | Metadata terstruktur tambahan (tanpa kata sandi/rahasia). |
| `created_at` | `TIMESTAMPTZ` | `NOT NULL`, `now()` | Stempel waktu permanen. |

**Index `audit_logs`:** `idx_audit_logs_created_at (created_at DESC, id DESC)`, `idx_audit_logs_action_time (action, created_at DESC)`, `idx_audit_logs_actor_user_id (actor_user_id, created_at DESC) WHERE actor_user_id IS NOT NULL`.

### 5.3 Trigger, Sequence, & Kebijakan Integritas Referensial
- **Auto-Timestamp (`set_updated_at()`):** Terpasang `BEFORE UPDATE` pada `users`, `services`, dan `tickets`.
- **Append-Only Guard (`ticket_logs` & `audit_logs`):**
  - `prevent_ticket_log_mutation()` + `trg_ticket_logs_append_only` (`BEFORE UPDATE OR DELETE ON ticket_logs`): mengeksekusi `RAISE EXCEPTION 'ticket_logs bersifat append-only: % tidak diizinkan', TG_OP`.
  - `prevent_audit_log_mutation()` + `trg_audit_logs_append_only` (`BEFORE UPDATE OR DELETE ON audit_logs`, *Migrasi 007*): mengeksekusi `RAISE EXCEPTION 'audit_logs bersifat append-only: % tidak diizinkan', TG_OP`.
- **Sequence Kode Tiket (`seq_ticket_code`):** Dimulai dari `1`, *increment* `1` (`Migrasi 004`). Dipanggil via `SELECT nextval('seq_ticket_code')` sehingga kode `INC-YYYY-0001` bebas *race condition* pada pembuatan tiket bersamaan.
- **Kebijakan `ON DELETE`:**
  - `ON DELETE RESTRICT`: pada `tickets.service_id`, `tickets.reporter_id`, `ticket_logs.ticket_id`, dan `ticket_logs.actor_id` agar entitas yang memiliki jejak audit/insiden tidak pernah terhapus permanen.
  - `ON DELETE CASCADE`: pada `health_checks.service_id` dan `similarity_pairs.service_a_id / service_b_id` (data turunan teknis).
  - `ON DELETE SET NULL`: pada kolom referensi opsional (`created_by`, `triggered_by`, `reviewed_by`, `assignee_id`, `health_check_id`, `similarity_pair_id`).

### 5.4 Kronologi File Migrasi (`migrations/`)

| No | File Migrasi | Sifat | Perubahan Utama |
|----|--------------|-------|-----------------|
| 1 | `001_init_schema.sql` | Transaksional (`BEGIN..COMMIT`) | Membuat fungsi `set_updated_at()`, 6 tabel inti (`users`, `services`, `health_checks`, `similarity_pairs`, `tickets`, `ticket_logs`), seluruh `CHECK` constraint awal, index fungsional & parsial, serta trigger *append-only* `trg_ticket_logs_append_only`. |
| 2 | `002_health_checks_metadata.sql` | Transaksional | Menambahkan kolom `final_url VARCHAR(500)` dan `ssl_issuer VARCHAR(255)` pada `health_checks` untuk mencatat tujuan akhir redirect dan penerbit sertifikat TLS/SSL. |
| 3 | `003_similarity_metadata.sql` | Transaksional | Menambahkan kolom `category`, `shared_keywords`, `description_cosine`, `same_url` pada `similarity_pairs`; memigrasikan `review_status` ke istilah resmi Bahasa Indonesia (`perlu_ditinjau`, `duplikat_dikonfirmasi`, `irisan_rekomendasi_integrasi`, `beda_fungsi_abaikan`); menambahkan index `idx_similarity_pairs_category_score`. |
| 4 | `004_tickets_metadata.sql` | Transaksional | Membuat sequence `seq_ticket_code`; menambahkan kolom lintas pilar (`source`, `similarity_pair_id`, `hygiene_issue_type`, `escalated_at`) pada `tickets`; membuat partial unique index `uq_tickets_active_service_category`; memperluas `chk_ticket_logs_action` dengan `'priority_changed'`. |
| 5 | `005_users_management_and_sso.sql` | Transaksional | *(Historis)* Menambahkan kolom manajemen pengguna (`email`, `uq_users_email`, `chk_users_email_not_blank`, `idx_users_is_active`, `idx_users_opd_name`) serta kolom kesiapan SSO yang kemudian dihapus pada Migrasi `011`. |
| 6 | `006_users_token_version.sql` | Transaksional | Menambahkan kolom `token_version` (`>= 1`) pada `users` untuk pencabutan sesi JWT seketika. |
| 7 | `007_audit_logs_and_password_policy.sql` | Transaksional | Membuat tabel `audit_logs` (*append-only* + trigger `trg_audit_logs_append_only`) dan menambahkan flag `must_change_password` pada `users`. |
| 8 | `008_health_checks_perf_indexes.sql` | Transaksional | Menambahkan index `idx_health_checks_checked_at` dan menyelaraskan `idx_health_checks_service_time (service_id, checked_at DESC, id DESC)`. |
| 9 | `009_search_and_opd_indexes.sql` | Transaksional | Mengaktifkan ekstensi `pg_trgm`, menambahkan functional index OPD (`idx_services_opd_norm`, `idx_users_opd_norm`), GIN trigram index pencarian (`services`/`tickets`), dan `idx_similarity_pairs_review_computed`. |
| 10 | `010_services_latest_health_denorm.sql` | Transaksional | Menambahkan 9 kolom denormalisasi ringkasan health check terakhir pada `services`, backfill idempoten, & index parsial `idx_services_last_checked_at` untuk menggantikan `LEFT JOIN LATERAL`. |
| 11 | `011_remove_sso.sql` | Transaksional & Idempoten | Menghapus total indeks, constraint, dan kolom SSO (`uq_users_external_subject`, `chk_users_auth_provider`, `chk_users_auth_credentials`, `auth_provider`, `external_subject_id`), memverifikasi seluruh akun memiliki `password_hash` valid, serta mengembalikan `password_hash NOT NULL` dengan `chk_users_password_hash_not_blank`. |

---

## 6. Bedah Mendalam Cara Kerja Seluruh Fitur & Algoritma Inti

### 6.1 Modul 0 — Autentikasi, Sesi, & Manajemen Katalog (+ Import CSV)

- **Alur Login (`POST /api/v1/auth/login`):** Menerima JSON `{username, password}` (maks. 4 KB via `httpx.DecodeJSON`), menormalisasi `username` ke *lowercase*, mencari baris di `users` via `lower(username)`, dan memverifikasi `password_hash` menggunakan `bcrypt.CompareHashAndPassword` (memakai *precomputed dummy hash* cost `12` bila akun tak ditemukan serta selalu memeriksa kata sandi sebelum `is_active` agar tahan *username enumeration* dan *timing side-channel*). Endpoint login **tidak** membatasi kompleksitas kata sandi agar akun eksisting tetap dapat masuk. Bila cocok dan aktif, `TokenManager.Sign` menerbitkan JWT HS256 (klaim `uid`, `username`, `role`, `opd_name`, `token_version`, `iss: "prima-api"`, masa berlaku `JWT_TTL_HOURS`) melalui `Set-Cookie: prima_session=...; Path=/; HttpOnly; SameSite=Lax` (ditambah `Secure` bila `APP_ENV=production`), sekaligus memperbarui `last_login_at` dan mencatat `audit_logs`.
- **Validasi Sesi (`GET /api/v1/auth/me`), Ganti Sandi (`POST /api/v1/auth/change-password`), & Logout (`POST /api/v1/auth/logout`):** Middleware `RequireAuth` memverifikasi tanda tangan JWT **dan** memeriksa `is_active`, `token_version`, serta role secara live ke database (`FindSessionStateByID`). `/logout` menaikkan `token_version` secara atomik untuk mencabut seluruh sesi lama dan menghapus cookie (`MaxAge: -1`). `/change-password` memverifikasi kata sandi lama, menerapkan `ValidatePassword`, menyetel `must_change_password = false`, menaikkan `token_version`, dan menerbitkan cookie JWT baru.
- **Impor Massal CSV (`POST /api/v1/services/import-csv`):** Khusus `admin_kominfo`, menerima `multipart/form-data` field `file` berekstensi `.csv` maksimal **5 MB** dan maksimal **`CSV_IMPORT_MAX_ROWS` baris data** (default `1.000`, rentang `1–50.000`; pelanggaran batas ukuran atau baris mengembalikan `413 PAYLOAD_TOO_LARGE`). Parser otomatis menghapus prefix UTF-8 BOM (`\ufeff`) dari header Excel Windows, mendeteksi delimiter (`,`/`;`), dan mendukung alias kolom berbahasa Inggris maupun Indonesia pada seluruh 14 atribut (`name`/`nama`/`nama_layanan`/`nama_aplikasi`, `acronym`/`akronim`/`singkatan`, `url`/`tautan`/`alamat_url`, `description`/`deskripsi`, `opd_name`/`opd`/`nama_opd`/`perangkat_daerah`, `category`/`kategori`, `ownership`/`kepemilikan`, `access_scope`/`akses`/`lingkup_akses`, `lifecycle_status`/`status`/`status_siklus`, `pic_name`/`pic`/`nama_pic`, `pic_contact`/`kontak_pic`, `release_year`/`tahun_rilis`/`tahun`, `catalog_source`/`sumber`/`sumber_katalog`, dan `monitoring_enabled`/`pantau`). Baris kosong dilewati, baris invalid dicatat pada `errors[]` tanpa membatalkan baris yang valid, dan **nama/URL duplikat sengaja diizinkan masuk** agar dapat ditemukan oleh Pilar 2 dan Pilar 3.
- **Isolasi OPD, Privasi Kontak PIC, & Soft Delete:** Pada `POST`/`PUT`/`DELETE /api/v1/services`, `operator_opd` hanya diizinkan mengelola layanan yang `opd_name`-nya cocok (*case-insensitive*) dengan `actor.OPDName`. Pada operasi baca katalog (`GET /services` & `GET /services/{id}`), `sanitizeServiceForActor` menyamarkan (`nil`) kolom `pic_contact` milik OPD lain bagi `operator_opd`. Penghapusan (`DELETE /services/{id}`) mengeksekusi `Archive` yang menyetel `lifecycle_status = 'diarsipkan'` dan `monitoring_enabled = FALSE`.

### 6.2 Pilar 1 — External Health Check, SSL, & Deteksi Anomali Konten

#### Arsitektur Worker Pool, Proteksi Overlap, & Live Polling
Pengecekan massal menggunakan pola *bounded worker pool* dengan jumlah goroutine dikonfigurasi via `MONITOR_WORKERS` (default `8`, rentang `1–32`) agar ramah terhadap infrastruktur server OPD.

```mermaid
sequenceDiagram
    participant UI as Browser (DashboardPage)
    participant H as MonitoringHandler
    participant S as MonitoringService
    participant WP as Worker Pool (N Workers)
    participant C as monitor.Checker (Anti-SSRF)
    participant DB as PostgreSQL

    UI->>H: POST /api/v1/health-checks/run-all
    H->>S: StartRunAll(appCtx, actor, "manual")
    alt Batch sebelumnya masih berjalan
        S-->>H: ErrBatchAlreadyRunning
        H-->>UI: 409 CONFLICT
    else Tidak ada batch aktif
        S->>DB: ListMonitorableServices()
        DB-->>S: Daftar layanan (monitoring_enabled=TRUE, url!=NULL, non-arsip)
        S->>WP: Spawn goroutine executePool(appCtx, targets)
        S-->>H: BatchRunStatus (running=true, total=N)
        H-->>UI: 202 Accepted
        loop Polling tiap 1.500 ms selama running=true
            UI->>H: GET /api/v1/health-checks/status
            H->>S: GetRunStatus() (thread-safe mutex)
            S-->>UI: 200 OK (completed/total + counts)
        end
        par Untuk setiap layanan di channel jobs
            WP->>C: Check(ctx, rawURL)
            C-->>WP: CheckResult (status, latency, SSL, title, anomaly_flags)
            WP->>DB: RecordCheck() [TX: INSERT health_checks + UPDATE services]
            WP->>S: recordBatchProgress(status)
        end
        WP->>S: Set running=false, finished_at=now()
        UI->>H: GET /api/v1/dashboard/summary
        H-->>UI: KPI & daftar layanan prioritas terbaru
    end
```

- **Scheduler Opsional:** Jika `MONITOR_ENABLED=true`, `StartScheduler` menggunakan `time.NewTicker(MONITOR_INTERVAL_MINUTES)` dan memanggil `StartRunAll(ctx, nil, "scheduler")`. Bila batch sebelumnya belum selesai, siklus jadwal dilewati secara aman tanpa menumpuk.
- **Konteks Terpisah untuk Background & Penyimpanan:** `MonitoringHandler` meneruskan `appCtx` (bukan `r.Context()`) ke `StartRunAll` agar worker pool tetap hidup setelah respons HTTP `202 Accepted` dikirim. Saat menyimpan tiap hasil ke DB, worker memakai `saveCtx` berbatas 10 detik agar *graceful shutdown* tidak memotong transaksi yang sedang berlangsung.

#### Mekanisme HTTP/TLS Checker & Klasifikasi 6 Status (`monitor/checker.go`)
- **Identitas & Timeout:** Mengirim `HTTP GET` dengan `User-Agent: PRIMA-HealthMonitor/1.0 (+Diskominfosantik Kab. Bekasi)`, `MinVersion: TLS 1.2`, `DisableKeepAlives: true`, `Proxy: nil`, dan timeout total `MONITOR_TIMEOUT_SECONDS` (default 15 detik; batas dial & TLS handshake `min(timeout, 8s)`).
- **Ekstraksi Sertifikat SSL/TLS:** Jika koneksi HTTPS berhasil (`resp.TLS.PeerCertificates[0]`), sistem mengekstrak `ssl_issuer` (`CommonName (Organization)`), `ssl_expires_at` (`cert.NotAfter.UTC()`), dan `ssl_days_remaining = floor(time.Until(NotAfter).Hours() / 24)`. Nilai `< 30` dihitung sebagai *SSL Kritis* dan `< 0` sebagai *SSL Kedaluwarsa* pada KPI Dashboard.
- **Aturan Klasifikasi Status (`classifyStatus` & error handling):**
  1. `skipped`: URL layanan kosong.
  2. `error`: Format URL tidak valid (`ErrInvalidURL`) atau diblokir kebijakan Anti-SSRF (`ErrSSRFBlocked`, latensi diset `nil`).
  3. `down`: Gagal koneksi/DNS/timeout/TLS/terlalu banyak redirect, ATAU HTTP status `>= 500`, `404 Not Found`, atau `410 Gone`.
  4. `anomaly`: Terdeteksi minimal satu `anomaly_flags` (memiliki prioritas tertinggi di atas status HTTP normal).
  5. `degraded`: HTTP status `4xx` selain `404`/`410` (mis. `401`, `403`, `429`), ATAU `latency_ms >= MONITOR_SLOW_MS` (default `3000 ms`).
  6. `up`: Respons HTTP `2xx`/`3xx` di bawah ambang lambat tanpa anomali konten.

#### Ekstraksi `<title>` & Deteksi Dini Anomali Konten (`monitor/analyzer.go`)
- **Batas Baca Memori:** Body respons dibatasi secara ketat via `io.LimitReader(resp.Body, 256 * 1024)` (**256 KB**) agar respons berukuran besar tidak membebani RAM.
- **Ekstraksi Judul (`ExtractTitle`):** Mencari `<title>...</title>` secara *case-insensitive*, melakukan `html.UnescapeString`, membersihkan tag dalam & spasi berlebih, lalu memotong maksimal `500` rune.
- **Pemindaian Anomali (`DetectAnomalies`):** Menghapus blok `<script>`, `<style>`, dan `<noscript>`, menghapus tag HTML, menggabungkan `<title>` + teks bersih menjadi *lowercase*, lalu mencocokkan terhadap **28 pola frasa spesifik** untuk meminimalkan *false positive* pada situs pemerintahan:
  - **20 frasa `judol`:** `slot gacor`, `judi online`, `situs judi`, `situs slot`, `daftar slot`, `rtp slot`, `rtp live slot`, `bandar togel`, `togel online`, `toto togel`, `sbobet`, `maxwin`, `scatter hitam`, `zeus slot`, `slot88`, `gacor hari ini`, `casino online`, `poker online`, `deposit pulsa tanpa potongan`, `pragmatic play`.
  - **8 frasa `defacement`:** `hacked by`, `defaced by`, `owned by`, `pwned by`, `touched by`, `you have been hacked`, `system hacked`, `greetz to`.
  - Setiap kecocokan dicatat unik dan terurut alfabetis dalam format `<kategori>:<frasa>` (contoh: `judol:slot gacor`, `defacement:hacked by`).

#### Penyimpanan Atomik, Denormalisasi `services`, & Pemangkasan Retensi (`health_checks`)
- `HealthCheckRepository.RecordCheck` menjalankan transaksi tunggal: (1) `INSERT INTO health_checks ... RETURNING ...` dan (2) `UPDATE services SET last_health_status, last_checked_at, last_http_status_code, last_latency_ms, last_ssl_issuer, last_ssl_expires_at, last_ssl_days_remaining, last_anomaly_flags, last_anomaly_count, last_page_title, last_error_message WHERE id = ...`.
- Pasca **Migrasi `010`**, katalog (`/services`), dashboard (`/dashboard/summary`), dan audit hygiene (`/hygiene/*`) membaca ringkasan cek terakhir **langsung dari kolom denormalisasi tabel `services`** tanpa lagi memerlukan `LEFT JOIN LATERAL` ke `health_checks`, sehingga kueri tetap cepat meski tabel `health_checks` tumbuh besar.
- **Pemangkasan Retensi Terjadwal (`StartRetentionPruner`):** Bila `HEALTH_CHECK_RETENTION_DAYS > 0` (default `90` hari), pruner berjalan pertama kali `1 menit` setelah startup lalu berkala setiap `24 jam` untuk menghapus baris `health_checks` kedaluwarsa secara bertahap per **5.000 baris** (`DeleteOlderThanBatch`, timeout 30 detik per batch) agar tidak mengunci tabel.

### 6.3 Pilar 2 — Data Hygiene Audit (`internal/hygiene/auditor.go`)

Audit dijalankan secara deterministik terhadap seluruh layanan non-arsip (`lifecycle_status <> 'diarsipkan'`) yang digabung dengan hasil `health_checks` terakhir.

#### 7 Aturan Audit Deterministik & Bobot Penalti

| No | `issue_type` | Kondisi Pemicu | Severity | Penalti |
|----|--------------|----------------|----------|---------|
| 1 | `missing_or_invalid_url` | URL kosong pada layanan `non_web` | `medium` | `-15` |
| | | URL kosong pada layanan web (`lokal_pemkab`/`aplikasi_pusat`) | `high` | `-25` |
| | | Format URL tidak valid (mengandung spasi, bukan `http`/`https`, atau host tidak memiliki domain bertitik valid) | `high` | `-25` |
| 2 | `duplicate_url` | URL valid yang memiliki hasil `NormalizeURL` sama pada $\ge 2$ layanan aktif. Normalisasi: *lowercase*, trim spasi, hapus skema `http://`/`https://`, hapus port default `:80`/`:443`, trim *trailing slash* `/`, pertahankan path & query. | `high` | `-20` |
| 3 | `duplicate_name` | Nama layanan dengan hasil `NormalizeName` (*lowercase*, trim, satukan spasi ganda) sama pada $\ge 2$ layanan aktif. | `medium` | `-15` |
| 4 | `missing_pic` | `pic_name` dan `pic_contact` keduanya kosong | `high` | `-15` |
| | | Hanya `pic_name` kosong ATAU hanya `pic_contact` kosong | `medium` | `-10` |
| 5 | `short_or_missing_description` | Deskripsi kosong (`0` karakter) | `high` | `-15` |
| | | Panjang deskripsi `< 30` karakter (`MinDescriptionRunes = 30`) | `medium` | `-10` |
| 6 | `dead_url` | `last_health_status` terakhir adalah `'down'` atau `'error'` | `high` | `-25` |
| 7 | `metadata_mismatch` | Layanan memiliki `page_title` (dan status bukan `down`/`error`/`skipped`), lalu: (a) judul mengandung salah satu dari 16 penanda halaman default/error/parkir (`welcome to nginx`, `apache2 ubuntu default page`, `apache2 debian default page`, `iis windows server`, `index of /`, `default web site page`, `account suspended`, `domain expired`, `coming soon`, `under construction`, `404 not found`, `page not found`, `403 forbidden`, `502 bad gateway`, `503 service unavailable`, `500 internal server error`), **ATAU** (b) judul memiliki $\ge 2$ token bermakna (panjang $\ge 3$, di luar *metadataStopwords*) yang tidak satu pun beririsan (tepat maupun substring $\ge 4$ char) dengan teks katalog (`name + acronym + description + opd_name + host + path`). | `medium` | `-15` |

#### Rumus Skor Kebersihan Data (0–100) & Cakupan Lintas-OPD
- **Skor per Layanan:** $\text{ServiceScore}_i = \max\left(0,\; 100 - \sum \text{penalti}_i\right)$
- **Skor Keseluruhan / per OPD:** $\text{HygieneScore} = \text{round}_1\!\left(\frac{1}{M}\sum_{i=1}^{M} \text{ServiceScore}_i\right)$ (dibulatkan 1 angka di belakang koma; bernilai `100.0` bila $M = 0$).
- **Peringkat OPD (`opd_rankings`):** Diurutkan dari `hygiene_score` tertinggi → `issue_count` tersedikit → `total_services` terbanyak → nama OPD alfabetis.
- **Pelestarian Deteksi Duplikat Lintas-OPD (`operator_opd`):** Saat `operator_opd` mengakses `/hygiene/summary` atau `/hygiene/issues`, `hygiene.Audit` **terlebih dahulu membangun indeks global** `urlGroups` dan `nameGroups` dari seluruh layanan aktif lintas 21 OPD, baru kemudian menyaring hasil evaluasi ke `scopedOPD`. Dengan demikian, jika sebuah layanan milik OPD A memiliki URL atau nama yang bertabrakan dengan layanan milik OPD B, isu duplikat tetap terdeteksi secara akurat.
- **Baseline Data PIC (`missing_pic`):** Dataset awal `backend/seed/pemdigi_katalog.csv` sengaja mengosongkan kolom `pic_name` dan `pic_contact` (tidak menggunakan nama/nomor telepon simulasi), sehingga hasil pemindaian awal Data Hygiene secara objektif menandai `missing_pic` (`-15` poin) pada seluruh 101 layanan hingga kontak PIC resmi OPD terverifikasi dan dilengkapi melalui katalog.

### 6.4 Pilar 3 — Penyaring Kemiripan Fungsi & Rasionalisasi SPBE (`internal/similarity/`)

#### Pipeline Pemrosesan Teks Murni Go
1. **Penyusunan Dokumen:** Untuk setiap layanan aktif (diurutkan menaik berdasarkan `id` agar `service_a_id < service_b_id` selalu terjaga), dibentuk dua representasi:
   - *Teks Gabungan:* `name + " " + acronym + " " + description`
   - *Teks Deskripsi:* `description` saja (untuk mendeteksi indikasi *copy-paste* deskripsi antar layanan beda nama/URL)
2. **Tokenisasi (`Tokenize`):** Mengubah seluruh karakter non-alfanumerik menjadi spasi, mengonversi ke *lowercase*, membuang token dengan panjang `< 2`, lalu menyaring seluruh **132 kata** dalam `GovernmentStopwords` (`stopwords.go`) yang mencakup kosakata generik pemerintahan/Pemkab Bekasi (antara lain `sistem`, `informasi`, `aplikasi`, `layanan`, `kabupaten`, `bekasi`, `pemerintah`, `pemkab`, `bekasikab`, `digital`, `online`, `portal`, `dinas`, `badan`, `opd`, `skpd`, `terintegrasi`, `terpadu`) serta stopword umum Bahasa Indonesia (antara lain `yang`, `dan`, `untuk`, `dengan`, `berfungsi`, `memudahkan`, `pengelolaan`, `data`, `cepat`, `mudah`, `aman`).

#### Formulasi Matematis (`AlgorithmVersion = "tfidf-cj-v1"`)
Untuk korpus berisi $N$ layanan aktif:

- **Term Frequency (TF):**
  $$\text{TF}(t, d) = \frac{\text{count}(t, d)}{|d|}$$
- **Smooth Inverse Document Frequency (IDF)** (selalu positif dan stabil untuk korpus berukuran sedang $N \approx 101$):
  $$\text{IDF}(t) = \ln\!\left(\frac{N + 1}{\text{df}(t) + 1}\right) + 1$$
- **Bobot TF-IDF & Cosine Similarity:**
  $$w(t, d) = \text{TF}(t, d) \times \text{IDF}(t), \qquad \text{Cosine}(A, B) = \frac{\sum_{t} w(t, A)\,w(t, B)}{\|\mathbf{w}_A\|_2 \cdot \|\mathbf{w}_B\|_2}$$
- **Jaccard Similarity** (atas himpunan token unik $T_A, T_B$ dari teks gabungan):
  $$\text{Jaccard}(A, B) = \frac{|T_A \cap T_B|}{|T_A \cup T_B|}$$
- **Skor Gabungan (*Combined Score*):**
  $$\text{Combined}(A, B) = \text{clamp}_{[0,1]}\big(0.7 \times \text{Cosine}(A, B) + 0.3 \times \text{Jaccard}(A, B)\big)$$
- **Ekstraksi `shared_keywords`:** Seluruh term $t \in \mathbf{w}_A \cap \mathbf{w}_B$ diurutkan berdasarkan kontribusi dot-product $w(t, A) \cdot w(t, B)$ terbesar dan diambil maksimal **15 kata kunci** teratas.

#### Ambang Batas & Klasifikasi 3 Kategori Bisnis
Dengan `DefaultThreshold = 0.45`, sebuah pasangan $(A, B)$ disertakan ke hasil apabila memenuhi salah satu kondisi: `sameURL == true`, ATAU `combined >= 0.45`, ATAU (`descCosine >= 0.85 && !sameURL && !sameName`). Klasifikasi kategori ditentukan berurutan oleh `classifyPair`:

| Kategori (`category`) | Aturan Pasti | Makna Operasional |
|-----------------------|--------------|-------------------|
| `duplikat_entri` | `sameURL == true` **ATAU** `combined >= 0.90` | Indikasi kuat entri katalog ganda atau dua nama menunjuk ke aplikasi yang sama persis. |
| `indikasi_copy_paste` | `descCosine >= 0.85` **DAN** `!sameName` **DAN** `!sameURL` | Dua layanan berbeda nama dan URL, namun deskripsinya nyaris identik (kesalahan input metadata katalog). |
| `potensi_irisan_fungsi` | Memenuhi `combined >= 0.45` selain dua kategori di atas | Kandidat tumpang tindih fungsi bisnis lintas/intra OPD untuk dikaji integrasi SPBE. |

> **Verifikasi pada Dataset Nyata Pemdigi (101 Layanan, 5.050 Pasangan):** Pengujian otomatis `TestComputePairs_RealPemdigiCSVDataset` menyaring 5.050 kombinasi menjadi tepat **17 pasangan terdeteksi** dalam ~10 ms, termasuk temuan nyata *SIASN ↔ Sistem Informasi Aparatur Sipil Negara (SIASN)* (`duplikat_entri`, `same_url=true`), *SLiMS/Inlislite/Dapobud/Aplikasi Elegan* (`indikasi_copy_paste`, `descCosine=1.0000`), *ATISISBADA ↔ SIMBAPE*, *KIOSK GPP ↔ GPP*, *SIM ANTUN ↔ SIMTUN GTK*, dan *Geoportal ↔ Satu Peta*. Entri *Banpin* sudah dibersihkan dari duplikasi (tersisa 1 entri resmi milik Dinas Kebudayaan, Pemuda dan Olahraga).

#### Pemisahan Kode Enum DB/API vs Label UI Tinjauan
Untuk menjaga stabilitas kontrak database dan REST API tanpa migrasi ulang, nilai enum `review_status` dipertahankan tetap di backend, sedangkan label tampilan pada antarmuka dipusatkan pada `SIMILARITY_REVIEW_LABELS` (`frontend/src/features/similarity/types.ts`):

| Kode Enum (DB & API) | Label Tampilan UI |
|----------------------|-------------------|
| `perlu_ditinjau` | `Perlu Ditinjau` |
| `duplikat_dikonfirmasi` | `Duplikat Dikonfirmasi` |
| `irisan_rekomendasi_integrasi` | `Beririsan dapat di Integrasikan` |
| `beda_fungsi_abaikan` | `Beda Fungsi` |

#### Mekanisme `UPSERT` Preservasi Review Manusia (`SyncPairs`)
Saat `POST /api/v1/similarity/run` dijalankan ulang:
1. Seluruh pasangan terdeteksi di-`UPSERT` dengan `ON CONFLICT (service_a_id, service_b_id) DO UPDATE`, yang **hanya** memperbarui kolom skor, `category`, `shared_keywords`, `same_url`, `algorithm_version`, dan `computed_at`—**tanpa menimpa** `review_status`, `review_note`, `reviewed_by`, dan `reviewed_at`.
2. Baris lama yang sudah tidak melewati ambang batas hanya dihapus bila `review_status = 'perlu_ditinjau' AND computed_at < $1`. Pasangan yang sudah diberi keputusan manusia (`duplikat_dikonfirmasi`, `irisan_rekomendasi_integrasi`, `beda_fungsi_abaikan`) tetap dipertahankan sebagai jejak keputusan rasionalisasi.

### 6.5 Pilar 4 — Manajemen Tiket, Eskalasi BEKASIKAB-CSIRT, & Audit Trail

#### State Machine Status Tiket

```mermaid
stateDiagram-v2
    [*] --> open : POST /api/v1/tickets<br/>(log created [+ escalated / assigned])
    open --> in_progress : PATCH /{id}/status<br/>(Admin / CSIRT* / Operator OPD**)
    in_progress --> resolved : PATCH /{id}/status<br/>(WAJIB note bukti perbaikan;<br/>set resolved_at & resolution_note)
    resolved --> closed : PATCH /{id}/status<br/>(KHUSUS Admin Kominfo / Tim CSIRT*;<br/>set closed_at)
    closed --> [*] : Terminal (immutable —<br/>tidak dapat diubah atau dikomentari)

    note right of open
        Eskalasi ke BEKASIKAB-CSIRT hanya diizinkan
        pada status open / in_progress oleh Admin Kominfo
        atau Tim CSIRT, WAJIB menyertakan catatan alasan.
    end note
```

*\*Tim CSIRT hanya dapat menindaklanjuti tiket dengan `escalation_target = 'bekasikab_csirt'` atau `category = 'content_anomaly'`.*  
*\*\*Operator OPD hanya dapat menindaklanjuti tiket milik OPD-nya, hingga tahap `resolved` (tidak dapat mengubah ke `closed`, tidak dapat eskalasi, tidak dapat mengubah prioritas/assignee).*

#### Integrasi 1-Klik (*Prefill*) Lintas Pilar
Komponen `CreateTicketModal` menerima objek `TicketPrefill` dari seluruh modul analisis:
- **Dari Pilar 1 (`ServiceDetailPage`):** Mengirim `source: "health_check"`, `health_check_id`, serta pemetaan kategori otomatis (`content_anomaly` dengan `suggest_csirt: true` dan prioritas `critical`, `ssl`, atau `downtime`).
- **Dari Pilar 2 (`DataHygienePage`):** Mengirim `source: "data_hygiene"`, `hygiene_issue_type` (salah satu dari 7 jenis isu), `category: "data_hygiene"`, beserta detail temuan & layanan terkait.
- **Dari Pilar 3 (`SimilarityPage`):** Mengirim `source: "similarity"`, `similarity_pair_id`, `category: "rationalization"`, serta `service_choices` berisi pilihan Layanan A dan Layanan B dari pasangan terkait.

#### Proteksi Anti-Duplikasi Tiket Aktif Berlapis (HTTP `409 Conflict`)
Untuk mencegah banjir tiket ganda pada `(service_id, category)` yang sama selama masih ada tiket berstatus aktif (`open` atau `in_progress`), PRIMA menerapkan **3 lapis proteksi**:
1. **Pengecekan Pra-Insert dalam Transaksi (`findActiveDuplicate`):** Sebelum `INSERT`, `TicketRepository.Create` mencari tiket aktif pada `(service_id, lower(btrim(category)))`. Bila ditemukan, mengembalikan `*DuplicateActiveTicketError` berisi `ExistingTicketID` dan `ExistingTicketCode`.
2. **Partial Unique Index PostgreSQL (`uq_tickets_active_service_category`):** Menjamin *race condition* antar permintaan paralel tetap ditolak atomik oleh PostgreSQL dengan `SQLSTATE 23505`.
3. **Fallback Deteksi `23505` & Respons `409 Conflict` Terstruktur:** Bila `INSERT` mengenai `uq_tickets_active_service_category`, transaksi di-*rollback*, repository mencari ulang tiket aktif eksisting (`r.pool`), dan `TicketHandler` membalas HTTP `409 Conflict` dengan `error.details = { "existing_ticket_id": ..., "existing_ticket_code": "..." }`. Frontend menampilkan banner peringatan otomatis (*auto-scroll*) dilengkapi tombol **"Buka Tiket yang Ada"**.

#### Audit Trail Transaksional Atomik
Setiap aksi pembuatan tiket (`Create`), perubahan status/eskalasi/prioritas/penugasan (`UpdateStatus`), maupun komentar (`AddComment`) mengeksekusi mutasi tabel `tickets` dan penyisipan baris ke `ticket_logs` dalam **satu transaksi database (`pgx.Tx`)**. Jenis aksi yang dicatat: `created`, `status_changed`, `assigned`, `escalated`, `priority_changed`, dan `commented`.

### 6.6 Modul Pelaporan & Ekspor (`internal/service/report_service.go`)
- **Ekspor CSV Murni Go (`encoding/csv`):** Menghasilkan 3 laporan (`prima-services-YYYYMMDD.csv`, `prima-similarity-YYYYMMDD.csv`, `prima-tickets-YYYYMMDD.csv`) dengan prefix **UTF-8 BOM (`0xEF 0xBB 0xBF`)** agar Microsoft Excel di Windows otomatis membaca karakter UTF-8 dengan kolom rapi.
- **Konversi Zona Waktu WIB (`UTC+7`):** Seluruh kolom stempel waktu pada CSV diformat ke `YYYY-MM-DD HH:MM:SS WIB` (`time.FixedZone("WIB", 7*3600)`).
- **Sanitasi *CSV Formula Injection* (`sanitizeCSVText`):** Mengganti karakter baris baru (`\r`/`\n`) dengan spasi, dan menambahkan prefiks apostrof (`'`) pada teks bebas yang diawali `\t` atau — setelah mengabaikan whitespace di sisi kiri (`strings.TrimLeft`) — diawali `=`, `+`, `@`, `\t`, atau `-` yang diikuti karakter non-digit agar tidak dieksekusi sebagai rumus berbahaya oleh Excel (angka negatif valid tetap dipertahankan).
- **Ekspor PDF Laporan Eksekutif & Fallback Cetak (`exportExecutivePdf.ts` & `@media print`):** Halaman Dashboard menyediakan tombol **Ekspor PDF** yang menghasilkan file unduhan langsung `prima-laporan-eksekutif-YYYYMMDD.pdf` berformat **A4 Landscape** (`jsPDF` + `jsPDF-AutoTable`) lengkap dengan kop berlogo PRIMA, ringkasan KPI, tabel Layanan Prioritas Bermasalah dengan auto-wrap dan pengulangan header per halaman, serta footer `Halaman X dari Y` tanpa header/footer URL bawaan browser. Sebagai cadangan jika pengguna tetap menekan `Ctrl+P`, stylesheet `@media print` di `frontend/src/index.css` diatur ke `A4 landscape` dengan `margin: 0` dan padding internal `12mm`.

---

## 7. Arsitektur Keamanan & Matriks Hak Akses (RBAC)

### 7.1 Proteksi Anti-SSRF (`internal/monitor/ssrf.go` & `checker.go`)
Karena server backend melakukan *outbound HTTP GET* terhadap URL yang berasal dari katalog/input pengguna, Pilar 1 menerapkan pertahanan Anti-SSRF berlapis:

1. **Validasi Sintaks & Skema (`ValidateURL`):**
   - Hanya mengizinkan skema `http` dan `https` (menolak seluruh skema lain seperti `file://`, `gopher://`, `ftp://`, atau `data:`).
   - Menolak *userinfo*/kredensial dalam URL (`user:pass@host`).
   - Menolak `localhost` dan seluruh subdomain `*.localhost`.
   - Jika host berupa IP literal, langsung divalidasi dengan `ValidateIP`.
2. **Daftar Lengkap Blok IP yang Diblokir (`ValidateIP` dengan `net/netip`):**
   - **Normalisasi IPv4-mapped IPv6:** Memanggil `raw.Unmap()` sehingga alamat seperti `::ffff:127.0.0.1` atau `::ffff:169.254.169.254` dievaluasi dengan aturan IPv4 asli.
   - **Klasifikasi Bawaan `netip.Addr`:**
     - Loopback (`127.0.0.0/8`, `::1/128`)
     - Privat (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `fc00::/7`)
     - Link-Local / Cloud Metadata (`169.254.0.0/16` termasuk `169.254.169.254`, `fe80::/10`, multicast link-local)
     - Multicast & Interface-Local Multicast (`224.0.0.0/4`, `ff00::/8`)
     - Unspecified (`0.0.0.0`, `::`)
   - **10 Rentang CIDR Tambahan (`extraBlockedPrefixes`):**
     - `0.0.0.0/8` (This network — RFC 1122)
     - `100.64.0.0/10` (Shared Address Space / CGNAT — RFC 6598)
     - `192.0.0.0/24` (IETF Protocol Assignments)
     - `192.0.2.0/24` (TEST-NET-1)
     - `198.18.0.0/15` (Benchmarking)
     - `198.51.100.0/24` (TEST-NET-2)
     - `203.0.113.0/24` (TEST-NET-3)
     - `240.0.0.0/4` (Reserved & Limited Broadcast `255.255.255.255`)
     - `100::/64` (IPv6 Discard-Only — RFC 6666)
     - `2001:db8::/32` (IPv6 Documentation)
3. **Proteksi DNS Rebinding (`SafeDialContext`):** Melakukan resolusi DNS (`LookupNetIP`), memvalidasi **seluruh** alamat IP yang dikembalikan DNS (bila satu saja tidak aman, koneksi langsung ditolak), lalu membuka soket TCP langsung ke IP literal yang telah lolos validasi. `http.Transport.Proxy` diset `nil` agar proxy lingkungan tidak mem-bypass validasi.
4. **Proteksi Redirect (`CheckRedirect`):** Membatasi maksimal **5 hop redirect** (`MaxRedirects = 5`) dan menjalankan ulang `ValidateURL` (serta `SafeDialContext` otomatis di lapisan transport) pada setiap hop redirect.
5. **Gerbang Dev Allowlist Khusus Pengembangan (`MONITOR_DEV_ALLOWLIST_HOSTS`):** Bersifat *fail-closed* dan kosong secara default. Hanya aktif pada `APP_ENV=development` untuk mengizinkan pasangan `host:port` loopback (misalnya `127.0.0.1:9090` untuk Virtual Mock Website `cmd/mocksite`), divalidasi di tiga titik (`ValidateURL`, `CheckRedirect`, dan `DialContext`). Jika variabel ini terisi saat `APP_ENV=production` atau memuat host non-loopback, `config.Load()` langsung menghentikan startup (*fail-fast*). Fungsi package-level `monitor.ValidateURL` dan `monitor.SafeDialContext` tetap memblokir seluruh loopback secara mutlak.

### 7.2 Keamanan Autentikasi, Sesi, Validasi, HTTP, & Penanganan Error
- **Autentikasi Lokal Murni (Tanpa SSO):** Seluruh fitur dan dependensi SSO (OAuth2/OIDC) telah dihapus total pada Migrasi `011_remove_sso.sql`; seluruh akun beroperasi dengan autentikasi lokal (`bcrypt` cost `12` — `DefaultBcryptCost = 12`) + JWT HS256 (`JWT_SECRET >= 32` karakter, validasi eksplisit `alg=HS256`, `iss="prima-api"`, dan `token_version >= 1`). Login tahan *username enumeration* & *timing side-channel* berkat *precomputed dummy hash* serta pengecekan password sebelum `is_active`.
- **Kebijakan Kata Sandi & Pembatasan Domain Email (`password_policy.go`, `user_service.go`, `validation.ts`):**
  - **Kata Sandi:** Minimal **12 karakter**, maksimal **72 byte** (batas bcrypt), wajib mengandung huruf kecil (`a-z`), huruf besar (`A-Z`), angka (`0-9`), simbol, tanpa spasi, tidak boleh mengandung `username` (panjang `>= 3`), dan tidak termasuk *blocklist* kata sandi umum (`commonWeakPasswords`). Diterapkan saat pembuatan pengguna (`POST /users`), reset sandi (`POST /users/{id}/reset-password`), ganti sandi (`POST /auth/change-password`), dan `cmd/seed` (`-reset-admin-password` / `production`), namun **tidak membatasi `POST /auth/login`** agar akun eksisting tetap dapat masuk.
  - **Domain Email:** Pada Manajemen Pengguna, email bersifat opsional namun bila diisi wajib menggunakan domain **`@bekasikab.go.id`** atau **`@gmail.com`** (maks. 160 karakter, unik *case-insensitive*).
- **Cookie Sesi (`prima_session`), Revokasi `token_version`, & `must_change_password`:** Cookie disetel `HttpOnly: true`, `SameSite: Lax`, `Path: "/"`, dan `Secure: true` otomatis aktif pada `APP_ENV=production`. Middleware `RequireAuth` memeriksa `is_active` dan `token_version` secara *live* ke DB pada tiap permintaan, sehingga logout, reset sandi, ganti sandi, perubahan role/OPD, atau penonaktifan akun langsung mencabut sesi lama. Bila `must_change_password = true`, `EnforcePasswordChanged` memblokir seluruh endpoint operasional (`403 PASSWORD_CHANGE_REQUIRED`) hingga pengguna mengganti sandi via `/change-password`.
- **Proteksi CSRF & Validasi Content-Type (`middleware/csrf.go`):** Untuk seluruh metode mutasi (`POST`, `PUT`, `PATCH`, `DELETE`), `CSRFProtection` memvalidasi `Origin` terhadap `CORS_ALLOWED_ORIGINS` (atau `Sec-Fetch-Site: same-origin` bila `Origin` tidak ada) serta mewajibkan custom header `X-PRIMA-CSRF: 1` (atau `X-Requested-With: XMLHttpRequest`). `RequireContentType` mewajibkan `application/json` pada mutasi ber-body dan `multipart/form-data` khusus pada `/api/v1/services/import-csv` (`415 UNSUPPORTED_MEDIA_TYPE` jika tidak sesuai).
- **Rate Limiting Berlapis (`middleware/ratelimit.go`):**
  - **Login (`NewLoginRateLimiter`):** *In-memory sliding-window* ganda pada `POST /api/v1/auth/login` — per-IP (default `5/60s` via `AUTH_RATE_LIMIT_MAX` & `AUTH_RATE_LIMIT_WINDOW_SECONDS`) **dan** per-username (default dev `15/60s`, production `5/300s` via `AUTH_RATE_LIMIT_USERNAME_*`). Ekstraksi IP secara default ketat dari `r.RemoteAddr` (`AUTH_RATE_LIMIT_TRUST_PROXY=false`); bila di belakang reverse proxy, mendukung `TRUSTED_PROXY_COUNT` dan `TRUSTED_PROXY_CIDRS` untuk mencegah *IP spoofing*.
  - **Operasional & Ekspor (`NewRateLimiter` dengan `KeyByUserOrIP=true`):** Dipasang pada `POST /services/{id}/check` (`RATE_LIMIT_CHECK_*`, dev `60/60s`, prod `10/60s`), operasi berat `POST /health-checks/run-all`, `/similarity/run`, `/services/import-csv`, `/notifications/telegram/test` (`RATE_LIMIT_HEAVY_*`, dev `20/60s`, prod `5/60s`), dan seluruh `/reports/*` (`RATE_LIMIT_REPORTS_*`, dev `60/60s`, prod `15/60s`).
  - Seluruh limiter memiliki batas kapasitas `10.000` entri dengan *eviction* anti-OOM, pembersihan berkala yang berhenti bersih saat `ctx.Done()`, dan membalas HTTP `429 Too Many Requests` (`TOO_MANY_REQUESTS`) + header `Retry-After` + `details.retry_after_seconds`.
- **Isolasi Cache Frontend Lintas-Role (`AuthContext.tsx`):** Setiap pemanggilan `logout()`, `login()`, maupun callback global `setOnUnauthorized` (`401`) mengeksekusi `queryClient.clear()` agar data cache dari peran sebelumnya (`admin_kominfo`, `tim_csirt`, `operator_opd`) tidak pernah tersisa di memori browser saat pergantian akun.
- **CORS Ketat (`middleware/cors.go`):** Allowlist eksplisit dari `CORS_ALLOWED_ORIGINS` (wildcard `*` ditolak saat startup; wajib `https://` saat `production`), `Access-Control-Allow-Credentials: true`, `Access-Control-Allow-Headers: Accept, Authorization, Content-Type, X-Request-Id, X-PRIMA-CSRF, X-Requested-With`, `Access-Control-Expose-Headers: X-Request-Id, Retry-After`, `Access-Control-Max-Age: 600`, dan `403` untuk *preflight* origin tak terdaftar.
- **HTTP Security Headers (`middleware/security_headers.go`):**
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: no-referrer`
  - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'`
  - `Cache-Control: no-store`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains` *(khusus `APP_ENV=production`)*
- **Ketahanan, Sanitasi Error, & Privasi:** Seluruh SQL menggunakan *parameterized query* `$1, $2, ...`; `httpx.DecodeJSON` membatasi payload (4 KB auth, 1 MB JSON, 5 MB & maks. `CSV_IMPORT_MAX_ROWS` baris untuk CSV) serta menerjemahkan `MaxBytesError` menjadi `413 PAYLOAD_TOO_LARGE` ramah pengguna; `httpx.IsTechnicalMessage` & `sanitizeClientMessage` mencegah pesan teknis (`sqlstate`, `pgx`, `json:`, `dial tcp`, dll.) bocor ke klien dan menyematkan `error.request_id`; `Recoverer` menangkap panic tanpa membocorkan stack trace; `Logging` tidak mencatat query string; ekspor CSV disanitasi terhadap *formula injection*; `ticket_logs` dan `audit_logs` dilindungi trigger *append-only*.

### 7.3 Alur Otoritas 3 Peran & Matriks Hak Akses Lengkap (RBAC)

Model otoritas PRIMA dirancang agar pemisahan tugas tata kelola, respons insiden keamanan siber, dan operasional perangkat daerah berjalan jelas tanpa tumpang tindih:

1. **Provisioning Berawal dari `admin_kominfo`:** Akun administrator awal dibuat melalui CLI `cmd/seed`. Selanjutnya seluruh akun operasional lokal (`admin_kominfo` tambahan, `tim_csirt`, dan `operator_opd`) dibuat, diedit, direset sandinya, dan dinonaktifkan (*soft-disable*) melalui menu **Manajemen Pengguna** (`/users`, `/api/v1/users/*`) khusus `admin_kominfo` dengan guard anti-lockout (melindungi akun sendiri dan admin aktif terakhir).
2. **Operasional Berdampingan (`admin_kominfo` & `tim_csirt`):** `admin_kominfo` memegang kendali penuh tata kelola katalog, impor CSV, rasionalisasi SPBE, manajemen pengguna, audit log, dan administrasi notifikasi. `tim_csirt` berjalan berdampingan pada cakupan keamanan lintas OPD: memantau ketersediaan seluruh layanan (`run-all` dan cek manual), melihat hasil kemiripan & mengekspor laporan, membuat tiket keamanan (`content_anomaly`, `ssl`, `downtime`) atau eskalasi CSIRT, serta menindaklanjuti hingga `closed` tiket yang dieskalasi ke `BEKASIKAB-CSIRT` atau berkategori `content_anomaly` (tanpa hak mengubah metadata katalog layanan, menjalankan analisis/review rasionalisasi, atau mengelola pengguna/notifikasi/audit log).
3. **Sinkronisasi Matriks Eksekusi Tiket (Backend ↔ Frontend):** Seluruh aturan RBAC pada `backend/internal/service/ticket_service.go` dicerminkan 1:1 melalui helper tunggal `frontend/src/features/tickets/permissions.ts` yang digunakan secara konsisten di `TicketsPage`, `TicketDetailPage`, `TicketWorkflowPanel`, `CreateTicketModal`, serta tombol aksi lintas pilar pada `ServiceDetailPage`, `DataHygienePage` (`HygieneIssuesSection`), dan `SimilarityPage`.

| Modul / Tindakan | `admin_kominfo` | `tim_csirt` | `operator_opd` |
|------------------|:---------------:|:-----------:|:--------------:|
| Diagnostik Kesehatan Lengkap & Audit Log (`/health/details`, `/audit-logs`) | Ya | Tidak (`403`) | Tidak (`403`) |
| Lihat Dashboard Summary (`/dashboard/summary`) | Semua data | Semua data | Layanan global + **ringkasan tiket OPD sendiri** |
| Lihat Katalog Layanan, Detail, OPD, & Riwayat Health Check | Semua OPD | Semua OPD | Semua OPD (baca; `pic_contact` OPD lain disamarkan) |
| Tambah / Ubah / Arsip Layanan (`/services`) | Semua OPD | Tidak diizinkan (`403`) | **Hanya OPD sendiri** |
| Impor Massal CSV Pemdigi (`/services/import-csv`) | Ya | Tidak (`403`) | Tidak (`403`) |
| Health Check Manual 1 Layanan (`POST /services/{id}/check`) | Semua OPD | Semua OPD | **Hanya OPD sendiri** |
| Health Check Massal (`POST /health-checks/run-all`) | Ya | Ya | Tidak (`403`) |
| Lihat Status Batch (`GET /health-checks/status`) | Ya | Ya | Ya |
| Audit Data Hygiene (`/hygiene/summary`, `/hygiene/issues`) | Semua OPD | Semua OPD | **Skor & isu OPD sendiri** *(tetap mendeteksi duplikat lintas-OPD)* |
| Lihat Daftar & Status Kemiripan (`/similarity/pairs`, `/similarity/status`) | Ya | Ya | Tidak (`403`, menu disembunyikan) |
| Jalankan Analisis & Review Kemiripan (`/similarity/run`, `/review`) | Ya | Tidak (`403`) | Tidak (`403`) |
| Lihat Daftar & Detail Tiket (`/tickets`, `/tickets/{id}`) | Semua OPD | Semua OPD | **Hanya tiket OPD sendiri** |
| Lihat Daftar Penanggung Jawab (`/tickets/assignees`) | Ya | Ya | Tidak (`403`) |
| Buat Tiket (`POST /tickets`) | Semua OPD, semua kategori, boleh eskalasi & assign | Kategori keamanan (`content_anomaly`, `ssl`, `downtime`) atau eskalasi CSIRT | **Hanya OPD sendiri**, tanpa eskalasi lintas OPD/CSIRT, tanpa assign |
| Ubah Status / Eskalasi / Prioritas / Assign (`PATCH /tickets/{id}/status`) | Penuh (`open`→`closed`), eskalasi, prioritas, assign | Hanya tiket **CSIRT** (`bekasikab_csirt` atau `content_anomaly`), boleh hingga `closed` | **Hanya OPD sendiri**, hanya `open`→`in_progress`→`resolved` (tidak boleh `closed`, eskalasi, prioritas, assign) |
| Tambah Komentar Tiket (`POST /tickets/{id}/comments`) | Semua tiket non-closed | Hanya tiket CSIRT non-closed | Hanya tiket OPD sendiri non-closed |
| Ekspor CSV & JSON Katalog/Tiket (`/reports/services.csv`, `tickets.csv`, `tickets.json`) | Semua OPD | Semua OPD | **Otomatis dibatasi OPD sendiri** |
| Ekspor CSV Kemiripan (`/reports/similarity.csv`) | Ya | Ya | Tidak (`403`) |
| Status & Uji Notifikasi Telegram (`/notifications/telegram/*`) | Ya | Tidak (`403`) | Tidak (`403`) |
| Manajemen Pengguna (`/users`, `/api/v1/users/*`) | Penuh (CRUD, *soft-disable*, reset sandi lokal, guard anti-lockout) | Tidak (`403`, menu disembunyikan) | Tidak (`403`, menu disembunyikan) |

---

## 8. Kontrak API & Katalog Lengkap Endpoint REST (`/api/v1`)

### 8.1 Format Standar Envelope JSON (`internal/httpx/response.go`)

**Respons Sukses (non-paginasi):**
```json
{
  "success": true,
  "message": "Layanan berjalan normal",
  "data": { },
  "meta": null
}
```

**Respons Sukses (paginasi standar):**
```json
{
  "success": true,
  "message": "Daftar layanan berhasil dimuat",
  "data": [ ],
  "meta": {
    "page": 1,
    "per_page": 20,
    "total": 101,
    "total_pages": 6
  }
}
```
*(Khusus `GET /similarity/pairs` dan `GET /tickets`, objek `meta` menyertakan properti tambahan `summary` berisi agregasi kategori/status).*

**Respons Gagal Standar & Contoh `409 Conflict` Anti-Duplikasi Tiket (`error.request_id` terisi otomatis dari `X-Request-Id`):**
```json
{
  "success": false,
  "error": {
    "code": "CONFLICT",
    "message": "Tiket aktif untuk layanan dan kategori ini sudah ada",
    "request_id": "prima-host/abc123-000042",
    "details": {
      "existing_ticket_id": 12,
      "existing_ticket_code": "INC-2026-0012"
    }
  }
}
```

### 8.2 Daftar 15 Kode Error & Status HTTP

| Kode Error (`error.code`) | HTTP Status | Keterangan |
|---------------------------|-------------|------------|
| `BAD_REQUEST` | `400` | Format JSON tidak valid (via `httpx.DecodeJSON`), ID path bukan bilangan bulat positif, atau unggahan multipart gagal. |
| `UNAUTHORIZED` | `401` | Cookie `prima_session` tidak ada, JWT rusak/kedaluwarsa, `token_version` dicabut, atau kredensial login salah. |
| `FORBIDDEN` | `403` | Role tidak berhak, akun dinonaktifkan, melanggar cakupan akses OPD/CSIRT, atau ditolak `CSRFProtection`. |
| `PASSWORD_CHANGE_REQUIRED` | `403` | Akun wajib memperbarui kata sandi melalui `POST /api/v1/auth/change-password` (`must_change_password=true`) sebelum mengakses endpoint operasional. |
| `NOT_FOUND` | `404` | Endpoint tidak ditemukan atau ID layanan/pasangan/tiket/pengguna tidak ada. |
| `METHOD_NOT_ALLOWED` | `405` | Metode HTTP tidak didukung oleh rute tersebut. |
| `CONFLICT` | `409` | Batch *run-all*/analisis kemiripan sedang berjalan, username/email duplikat, ATAU tiket aktif untuk `(service_id, category)` sudah ada (`error.details`). |
| `PAYLOAD_TOO_LARGE` | `413` | Ukuran body JSON, ukuran berkas CSV (`> 5 MB`), atau jumlah baris CSV (`> CSV_IMPORT_MAX_ROWS`) melebihi batas. |
| `UNSUPPORTED_MEDIA_TYPE` | `415` | Header `Content-Type` pada request mutasi tidak sesuai (`application/json` atau `multipart/form-data` khusus `/services/import-csv`). |
| `VALIDATION_ERROR` | `422` | Validasi field/filter/kebijakan kata sandi/domain email/state machine gagal (contoh: transisi status tak sah, catatan resolve kosong). |
| `TOO_MANY_REQUESTS` | `429` | Batas kuota rate limiter (login IP/username, cek manual, operasi berat, atau ekspor laporan) terlampaui; disertai header `Retry-After` dan `error.details.retry_after_seconds`. |
| `INTERNAL_ERROR` | `500` | Kesalahan server/database tak terduga (pesan teknis disaring otomatis oleh `httpx`, dilengkapi `error.request_id` untuk pelacakan admin). |
| `NOT_IMPLEMENTED` | `501` | Fitur/operasi belum diimplementasikan (kode standar di `httpx`). |
| `BAD_GATEWAY` | `502` | Pengiriman pesan uji sinkron ke layanan eksternal (Telegram Bot API) gagal atau tidak terjangkau. |
| `DATABASE_UNAVAILABLE` | `503` | PostgreSQL tidak dapat dihubungi saat pemeriksaan `GET /api/v1/health`. |

### 8.3 Katalog Lengkap 42 Endpoint REST (`/api/v1`)

Seluruh rute berikut terverifikasi langsung pada `backend/internal/router/router.go`:

#### A. Kesehatan Sistem, Audit Keamanan, & Autentikasi (7 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/health` | Publik | — | `200` (`status: ok\|degraded`; di production ringkas tanpa detail DB/versi) atau `503`. |
| `GET` | `/api/v1/health/details` | `admin_kominfo` | — | `200` laporan lengkap kesehatan DB, versi PostgreSQL, & status scheduler. |
| `GET` | `/api/v1/audit-logs` | `admin_kominfo` | Query: `action`, `status` (`success`/`failure`), `actor_username`, `target_type`, `page` (1), `per_page` (25, maks. 100) | `200` daftar log keamanan *append-only* (`audit_logs`) + `meta`. |
| `POST` | `/api/v1/auth/login` | Publik *(Rate Limited)* | JSON `{username, password}` (maks. 4 KB) | `200` + `Set-Cookie: prima_session` (`HttpOnly`) + data `AuthUser`, atau `429 TOO_MANY_REQUESTS` + `Retry-After` bila kuota terlampaui. |
| `POST` | `/api/v1/auth/logout` | Publik | — | `200` + mencabut `token_version` & menghapus cookie `prima_session` (`MaxAge=-1`). |
| `GET` | `/api/v1/auth/me` | Semua role (`RequireAuth`) | — | `200` profil terbaru `AuthUser` dari database. |
| `POST` | `/api/v1/auth/change-password` | Semua role (`RequireAuth`) | JSON `{current_password, new_password}` | `200` + rotasi `token_version` & cookie sesi baru (`must_change_password=false`). |

#### B. Katalog Layanan Digital (7 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/services` | Semua role | Query: `page` (1), `per_page` (20, maks. 100), `search`, `category`, `opd`, `lifecycle_status`, `health_status` (`up`, `degraded`, `down`, `down_or_error`, `anomaly`, `error`, `skipped`, `unchecked`, `ssl_critical`), `include_archived` (`true`/`1`) | `200` daftar `ServiceRecord[]` (beserta ringkasan latensi/HTTP/SSL/anomali terakhir langsung dari kolom denormalisasi `services`) + `meta` pagination (`pic_contact` OPD lain disamarkan bagi `operator_opd`). |
| `GET` | `/api/v1/services/opds` | Semua role | — | `200` daftar unik `string[]` nama OPD terurut alfabetis. |
| `GET` | `/api/v1/services/{id}` | Semua role | Path: `id` | `200` detail `ServiceRecord` beserta metrik health check terakhir (`pic_contact` OPD lain disamarkan bagi `operator_opd`). |
| `POST` | `/api/v1/services` | `admin_kominfo`, `operator_opd` | JSON `ServicePayload` (`name`, `acronym`, `url`, `description`, `opd_name`, `category`, `ownership`, `access_scope`, `lifecycle_status`, `pic_name`, `pic_contact`, `release_year`, `catalog_source`, `monitoring_enabled`) | `201` `ServiceRecord` baru (`operator_opd` wajib OPD sendiri). |
| `PUT` | `/api/v1/services/{id}` | `admin_kominfo`, `operator_opd` | Path: `id`; JSON `ServicePayload` | `200` `ServiceRecord` terbarui (`operator_opd` wajib OPD sendiri). |
| `DELETE` | `/api/v1/services/{id}` | `admin_kominfo`, `operator_opd` | Path: `id` | `200` `ServiceRecord` hasil *soft delete* (`lifecycle_status='diarsipkan'`, `monitoring_enabled=false`). |
| `POST` | `/api/v1/services/import-csv` | `admin_kominfo` *(Heavy Rate Limited)* | `multipart/form-data` field `file` (`.csv`, maks. 5 MB & maks. `CSV_IMPORT_MAX_ROWS` baris) | `200` `CSVImportResult` (`total_rows`, `imported_count`, `failed_count`, `errors[]`) atau `413 PAYLOAD_TOO_LARGE`. |

#### C. Pilar 1 — External Health Check & Dashboard Monitoring (5 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/dashboard/summary` | Semua role | — | `200` `DashboardSummaryResponse`: total aktif/monitorable, `status_counts`, `ssl_critical_count`, `ssl_expired_count`, `anomaly_count`, `last_run_at`, 20 `priority_issues`, `ticket_summary` (scoped OPD untuk `operator_opd`), & `batch_status`. |
| `GET` | `/api/v1/health-checks/status` | Semua role | — | `200` `BatchRunStatus` (`running`, `trigger_source`, `total`, `completed`, `started_at`, `finished_at`, `counts`). |
| `POST` | `/api/v1/health-checks/run-all` | `admin_kominfo`, `tim_csirt` *(Heavy Rate Limited)* | — | `202 Accepted` (memulai worker pool) atau `200` (jika 0 target) atau `409 Conflict` (jika masih berjalan). |
| `POST` | `/api/v1/services/{id}/check` | `admin_kominfo`, `tim_csirt`, `operator_opd` *(Check Rate Limited)* | Path: `id` | `200` `HealthCheckRecord` hasil pengecekan langsung (`operator_opd` dibatasi OPD sendiri). |
| `GET` | `/api/v1/services/{id}/health-checks` | Semua role | Path: `id`; Query: `page` (1), `per_page` atau `limit` (20, maks. 100) | `200` daftar riwayat `HealthCheckRecord[]` terbaru + `meta` pagination. |

#### D. Pilar 2 — Data Hygiene Audit (2 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/hygiene/summary` | Semua role | — | `200` `hygiene.Summary`: `hygiene_score` (0–100), `total_services`, `clean_services`, `affected_services`, `total_issues`, `issue_counts` (7 kategori), `opd_rankings[]`, `scoped_opd`, `audited_at`. |
| `GET` | `/api/v1/hygiene/issues` | Semua role | Query: `issue_type`, `opd_name` (alias `opd`), `search`, `page` (1), `per_page` (20, maks. 100) | `200` daftar `hygiene.Issue[]` terurut severity `high→medium→low` + `meta` pagination. |

#### E. Pilar 3 — Penyaring Kemiripan Fungsi & Rasionalisasi SPBE (4 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/similarity/pairs` | `admin_kominfo`, `tim_csirt` | Query: `category`, `review_status`, `search`, `page` (1), `per_page` (15, maks. 100) | `200` daftar `SimilarityPairRecord[]` (lengkap dengan snapshot `service_a`, `service_b`, skor, `shared_keywords`, review) + `meta` (`PaginationMeta` + `summary`). |
| `GET` | `/api/v1/similarity/status` | `admin_kominfo`, `tim_csirt` | — | `200` `SimilarityRunStatus` (progres & hasil eksekusi asinkron analisis kemiripan). |
| `POST` | `/api/v1/similarity/run` | `admin_kominfo` *(Heavy Rate Limited)* | — | `202 Accepted` (`SimilarityRunStatus`, berjalan asinkron di latar belakang) atau `409 Conflict` bila proses sebelumnya masih berjalan. |
| `PATCH` | `/api/v1/similarity/pairs/{id}/review` | `admin_kominfo` | Path: `id`; JSON `{review_status, review_note}` (`review_note` maks. 1000 char) | `200` `SimilarityPairRecord` dengan `review_status`, `review_note`, `reviewed_by`, `reviewed_at` terbarui. |

#### F. Pilar 4 — Manajemen Tiket, Eskalasi BEKASIKAB-CSIRT, & Audit Trail (6 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/tickets` | Semua role | Query: `status` (termasuk `active`), `priority`, `category`, `source`, `escalated_csirt` (`true`/`false`), `opd_name` (alias `opd`), `service_id`, `search`, `page` (1), `per_page` (15, maks. 100) | `200` daftar `TicketRecord[]` terurut prioritas aktif & CSIRT + `meta` (`PaginationMeta` + `summary`). |
| `GET` | `/api/v1/tickets/assignees` | `admin_kominfo`, `tim_csirt` | — | `200` daftar `AssigneeOption[]` akun aktif terurut role (`admin_kominfo` → `tim_csirt` → `operator_opd`). |
| `POST` | `/api/v1/tickets` | Semua role *(aturan RBAC per role)* | JSON `CreateTicketPayload` (`service_id`, `health_check_id`, `similarity_pair_id`, `hygiene_issue_type`, `source`, `title`, `description`, `category`, `priority`, `escalation_target`, `escalate_csirt`, `assignee_id`) | `201` `TicketDetail` (dengan `logs[]` awal) atau `409 Conflict` (`existing_ticket_id`, `existing_ticket_code`). |
| `GET` | `/api/v1/tickets/{id}` | Semua role *(OPD scoped untuk `operator_opd`)* | Path: `id` | `200` `TicketDetail` beserta kronologi lengkap `logs[]` (`ticket_logs`). |
| `PATCH` | `/api/v1/tickets/{id}/status` | Semua role *(aturan RBAC & state machine)* | Path: `id`; JSON `{status, escalate_csirt, escalation_target, priority, assignee_id, clear_assignee, note}` | `200` `TicketDetail` terbarui beserta entri `ticket_logs` baru yang tercatat atomik. |
| `POST` | `/api/v1/tickets/{id}/comments` | Semua role *(aturan RBAC, tiket non-closed)* | Path: `id`; JSON `{note}` (wajib, maks. 2000 char) | `201` `TicketLogRecord` baru (`action: "commented"`). |

#### G. Ekspor Laporan Eksekutif (CSV UTF-8 BOM & JSON Non-Paginasi PDF — 4 Endpoint, *Reports Rate Limited*)
| Method | Path | Akses / Role | Parameter Query | Respons & Nama File |
|--------|------|--------------|-----------------|---------------------|
| `GET` | `/api/v1/reports/services.csv` | Semua role (`operator_opd` otomatis scoped) | `search`, `category`, `opd`/`opd_name`, `lifecycle_status`, `health_status` (`up`, `degraded`, `down`, `down_or_error`, `anomaly`, `error`, `skipped`, `unchecked`, `ssl_critical`), `include_archived` | `200 text/csv; charset=utf-8`, `prima-services-YYYYMMDD.csv` (18 kolom, UTF-8 BOM). |
| `GET` | `/api/v1/reports/similarity.csv` | `admin_kominfo`, `tim_csirt` | `category`, `review_status`, `search` | `200 text/csv; charset=utf-8`, `prima-similarity-YYYYMMDD.csv` (19 kolom, UTF-8 BOM). |
| `GET` | `/api/v1/reports/tickets.csv` | Semua role (`operator_opd` otomatis scoped) | `status`, `priority`, `category`, `source`, `escalated_csirt`, `opd_name`/`opd`, `service_id`, `search` | `200 text/csv; charset=utf-8`, `prima-tickets-YYYYMMDD.csv` (17 kolom, UTF-8 BOM). |
| `GET` | `/api/v1/reports/tickets.json` | Semua role (`operator_opd` otomatis scoped) | Identik dengan `tickets.csv` (tanpa batas paginasi 100 baris) | `200 application/json` envelope `httpx.OK`: seluruh tiket (`open`, `in_progress`, `resolved`, `closed`) + `meta: {total, scoped_opd, summary}` untuk generator PDF Dashboard & Halaman Tiket. |

#### H. Administrasi Notifikasi Telegram & Manajemen Pengguna (7 Endpoint)
| Method | Path | Akses / Role | Parameter / Request Body | Ringkasan Respons |
|--------|------|--------------|--------------------------|-------------------|
| `GET` | `/api/v1/notifications/telegram/status` | `admin_kominfo` | — | `200` `{enabled, configured, chat_id_masked, cooldown_minutes, ssl_warn_days}` (tidak pernah mengembalikan `bot_token`). |
| `POST` | `/api/v1/notifications/telegram/test` | `admin_kominfo` *(Heavy Rate Limited)* | — | `200` `{sent: true}`, `422` jika `TELEGRAM_ENABLED=false`, atau `502 BAD_GATEWAY` jika Telegram Bot API gagal dijangkau. |
| `GET` | `/api/v1/users` | `admin_kominfo` | Query: `search`, `role`, `opd`, `is_active`, `page`, `per_page` | `200` daftar `UserRecord[]` + `meta` pagination & `summary`. |
| `POST` | `/api/v1/users` | `admin_kominfo` | JSON `{username, full_name, email?, role, opd_name?, password}` | `201` `UserRecord` lokal baru (password wajib sesuai kebijakan 12+ char; email bila diisi wajib `@bekasikab.go.id` atau `@gmail.com`). |
| `PUT` | `/api/v1/users/{id}` | `admin_kominfo` | Path `id`; JSON `{full_name, email?, role, opd_name?}` | `200` `UserRecord` terbarui (validasi domain email & guard anti-lockout diri sendiri serta admin aktif terakhir). |
| `PATCH` | `/api/v1/users/{id}/status` | `admin_kominfo` | Path `id`; JSON `{is_active}` | `200` *soft-disable* / aktivasi akun (tanpa hard delete, mencabut sesi, guard anti-lockout). |
| `POST` | `/api/v1/users/{id}/reset-password` | `admin_kominfo` | Path `id`; JSON `{new_password}` | `200` reset sandi akun lokal (`must_change_password=true`, sesi lama dicabut via `token_version`). |

> **Rincian Filter `health_status` (Sinkron dengan KPI Dashboard):** `down_or_error` menyaring `s.last_health_status IN ('down', 'error')`; `ssl_critical` menyaring `s.last_ssl_days_remaining IS NOT NULL AND s.last_ssl_days_remaining < 30`; `anomaly` menyaring `s.last_health_status = 'anomaly' OR COALESCE(s.last_anomaly_count, 0) > 0`; `unchecked` menyaring `s.last_health_status IS NULL`.

### 8.4 Endpoint Lokal Virtual Mock Website (`cmd/mocksite`, `127.0.0.1:9090`)

Biner sandbox terpisah ini hanya dijalankan secara lokal saat pengembangan/demo deterministik dan tidak tergabung dalam biner produksi `cmd/api`:

| Method & Path | Fungsi |
|---------------|--------|
| `GET /`, `GET /control` | Panel kontrol web EMQX-Warm Emerald untuk mengatur mode `/sites/dinamis`, delay lambat, dan kode status down serta melihat 11 skenario uji. |
| `GET /api/control`, `POST /api/control` | Membaca dan mengubah konfigurasi runtime sandbox secara real-time dalam format JSON. |
| `POST /control/update` | Fallback form standar untuk memperbarui konfigurasi sandbox. |
| `GET /health` | Pemeriksaan status JSON kesiapan server `prima-mocksite`. |
| `GET /sites/*` (11 skenario) | `/sites/normal` (`up`), `/sites/lambat` (`degraded`), `/sites/down-500` (`down`/`dead_url`), `/sites/anomali-judol` & `/sites/anomali-deface` (`anomaly` + uji eskalasi CSIRT), `/sites/salah-judul` (`metadata_mismatch`), `/sites/redirect-loop` (uji batas 5 redirect), `/sites/dinamis` (ubah status real-time), `/sites/duplikat-katalog` (`duplicate_url`/`duplikat_entri`), serta `/sites/persuratan-a` & `/sites/persuratan-b` (`indikasi_copy_paste`). |

---

## 9. Arsitektur Frontend (React + Vite + TypeScript + Tailwind CSS v4)

### 9.1 Organisasi Folder Berbasis *Feature Slices*
Frontend diorganisasi berdasarkan arsitektur berlapis *Feature Slices* (`pages/` orkestrator tipis `< 400` baris → `features/<domain>/queries.ts` + `components/` + `api.ts`) agar kohesi tinggi dan bebas dari *boilerplate* `useEffect` + `AbortController` manual:
- `src/features/auth/` — `AuthContext.tsx` (terintegrasi `queryClient.clear()`), `ProtectedRoute.tsx`, `api.ts`, `types.ts` (termasuk `formatUserIdentity` untuk mencegah duplikasi nama & label role).
- `src/features/health/` — Pemantauan konektivitas API & DB terpusat berbasis `useQuery` (`useHealth.ts`, `staleTime: 10_000`, `api.ts`, `types.ts`) yang menyediakan status `isServerOffline`, `isChecking`, dan `refetch` untuk *SystemHealthStrip* di Dashboard, banner offline global di `AppLayout.tsx`, proteksi offline di `ImportCsvModal.tsx`, serta invalidasi ulang otomatis seluruh query aktif ketika koneksi pulih.
- `src/features/services/` — `api.ts`, `queries.ts` (`keepPreviousData`, invalidasi lintas domain `services`, `opds`, `dashboard`, `hygiene`), `ServiceFormModal.tsx`, `ImportCsvModal.tsx`, `types.ts`, serta `components/` (`ServicesFilterBar.tsx`, `ServicesTable.tsx`, `ServiceDetailInfoGrid.tsx`, `ServiceHealthHistorySection.tsx`).
- `src/features/monitoring/` — `api.ts`, `queries.ts` (dashboard summary, polling otomatis batch run via `refetchInterval` 1.500 ms saat aktif + auto-invalidasi saat selesai, mutasi `run-all` & cek tunggal), `HealthStatusBadge.tsx`, `LatencyChart.tsx`, serta `components/` (`DashboardExportToolbar.tsx`, `DashboardGovernancePanel.tsx`, `DashboardPriorityIssuesTable.tsx`, `DashboardTelemetryPanel.tsx`).
- `src/features/hygiene/` — `api.ts`, `queries.ts` (summary + issues `keepPreviousData`), `types.ts`, serta `components/` (`HygieneSummaryCards.tsx`, `HygieneOpdRankingsTable.tsx`, `HygieneIssuesSection.tsx`, `hygieneStyle.ts`).
- `src/features/similarity/` — `api.ts`, `queries.ts` (pairs list, polling `GET /similarity/status` tiap `1.000 ms` saat berjalan, mutasi `run` & `review`), `types.ts`, `SimilarityReviewModal.tsx`, serta `components/` (`SimilarityKpiAndFilterBar.tsx`, `SimilarityPairCard.tsx`).
- `src/features/tickets/` — `api.ts`, `permissions.ts` (helper RBAC 1:1 dengan `ticket_service.go`), `queries.ts` (list, detail, assignees, create/status/comment mutations), `types.ts`, `TicketBadges.tsx`, `CreateTicketModal.tsx` (menjaga penanganan `409 Conflict` & `err.details`), serta `components/` (`TicketsSummaryAndFilterBar.tsx`, `TicketsTable.tsx`, `TicketWorkflowPanel.tsx`, `TicketAuditTimeline.tsx`, `TicketDetailSidebar.tsx`, `CreateTicketServiceField.tsx`, `CreateTicketEscalationFields.tsx`).
- `src/features/users/` — `api.ts`, `queries.ts` (invalidasi `queryKeys.users.all` dan `queryKeys.tickets.assignees()`), `types.ts`, `validation.ts` (aturan kata sandi 12+ char & domain email `@bekasikab.go.id`/`@gmail.com` sinkron dengan backend), serta `components/` (`UsersFilterBar.tsx`, `UsersTable.tsx`, `UserFormModal.tsx`, `ResetPasswordModal.tsx`).
- `src/features/reports/` — `api.ts` (helper `downloadServicesReportCsv`, `downloadSimilarityReportCsv`, `downloadTicketsReportCsv`, serta `fetchTicketsReportJson` untuk ekspor non-paginasi) dan **`exportExecutivePdf.ts`** (`exportExecutivePdf` memakai `jsPDF` + `jsPDF-AutoTable`).
- `src/hooks/` — Shared utility hooks (`useDebouncedValue.ts` dan `useScrollToError.ts` yang menyediakan `useScrollToError` & `useErrorAlert` untuk auto-scroll/fokus aksesibel ke pesan galat).
- `src/components/layout/` — `AppLayout.tsx` (`.skip-link`, banner peringatan & kunci interaksi `inert` saat `isServerOffline` dari `useHealth`, serta `<ErrorBoundary variant="page">`), `Sidebar.tsx` (logo resmi PRIMA di atas & logo Diskominfo di footer), `Header.tsx`.
- `src/components/ui/` — `ErrorAlert.tsx` (komponen alert galat terpusat dengan `useScrollToError`), `ErrorBoundary.tsx` (varian `fullscreen` di `App.tsx` & `page` dengan `resetKey` di `AppLayout.tsx`), `Toast.tsx` (`ToastProvider` & `useToast`), dan `CursorLogoTrail.tsx` (efek siluet kursor opsional yang nonaktif otomatis pada perangkat sentuh dan `prefers-reduced-motion`).
- `src/pages/` — 8 halaman operasional dalam `AppLayout` (`DashboardPage`, `ServicesPage`, `ServiceDetailPage`, `DataHygienePage`, `SimilarityPage`, `TicketsPage`, `TicketDetailPage`, `UsersPage`), ditambah `LoginPage`, `ChangePasswordPage`, dan `NotFoundPage` (seluruhnya dimuat secara *lazy* via `React.lazy` + `Suspense`).
- `src/lib/` — `api-client.ts`, `error-messages.ts` (`getFriendlyErrorMessage`, sanitasi pesan teknis, dan lampiran `Kode referensi untuk admin: <request_id>.` pada error 5xx), `query-client.ts`, `query-keys.ts`, `format-date.ts`, `safe-url.ts`; `src/config/` — `env.ts`, `navigation.ts`; `src/types/api.ts`.

### 9.2 API Client Terpusat (`src/lib/api-client.ts`), Penanganan Error Ramah Pengguna, & TanStack Query v5
Seluruh panggilan REST JSON melewati objek tunggal `apiClient` (`get`, `post`, `put`, `patch`, `delete`) yang dikonsumsi secara deklaratif melalui **TanStack Query v5** (`@tanstack/react-query`):
- **Cookie, CSRF Header, & Timeout:** Selalu mengirim `credentials: 'include'`, otomatis menyertakan header anti-CSRF `X-PRIMA-CSRF: 1` pada seluruh request mutasi (non-`GET`/non-`HEAD`), dan menerapkan `AbortSignal.timeout` (default `10.000 ms`; dioverride per operasi panjang: `checkSingleService` `45.000 ms`, `importServicesCSV` `60.000 ms`, `fetchTicketsReportJson` `25.000 ms`, `downloadCsv` `20.000 ms`), digabungkan via `AbortSignal.any` dengan `signal` pembatalan otomatis dari TanStack Query.
- **Konfigurasi `QueryClient` (`src/lib/query-client.ts`):** Menerapkan `staleTime: 30_000` (30 detik), `refetchOnWindowFocus: false`, serta *smart retry* yang mengembalikan `false` untuk `ApiError` berstatus `400, 401, 403, 404, 409, 422, 429` dan maksimal `1` kali percobaan ulang untuk kesalahan jaringan/5xx.
- **Query Keys Terpusat (`src/lib/query-keys.ts`):** Menyediakan *typed query key factory* untuk seluruh 8 domain (`health`, `dashboard`, `monitoring`, `services`, `hygiene`, `similarity`, `tickets`, `users`) sehingga invalidasi cache lintas domain konsisten dan aman tipe.
- **Error Terstruktur (`ApiError`) & Translasi Ramah Pengguna (`error-messages.ts`, `ErrorAlert.tsx`, `useScrollToError.ts`):** `ApiError` membawa `code`, `message`, `status`, `details?: Record<string, unknown>`, dan `requestId?: string` (dibaca dari `payload.error.request_id` atau header `X-Request-Id`). `getFriendlyErrorMessage()` menyaring pola pesan teknis (SQL/pgx/JSON/stack/network) menjadi pesan Bahasa Indonesia yang jelas dan secara otomatis menyertakan `Kode referensi untuk admin: <request_id>.` pada error `5xx`. Seluruh formulir/halaman menampilkan galat via `ErrorAlert` + `useScrollToError`/`useErrorAlert` agar layar otomatis menggulir dan memfokuskan pesan error (menghormati `prefers-reduced-motion`).
- **Penanganan `401` Bebas Redirect Loop & Isolasi Cache:** Callback global `setOnUnauthorized` hanya dipicu saat status `401` berasal dari endpoint non-autentikasi (`path !== '/auth/login' && path !== '/auth/me'`), dan langsung memanggil `queryClient.clear()` bersamaan dengan `setUser(null)`.

### 9.3 Autentikasi, Routing, Layout, & Deteksi Koneksi Terputus
- **`ErrorBoundary`, `AuthProvider`, `QueryClientProvider`, & `ProtectedRoute`:** `src/main.tsx` membungkus `<App />` dengan `<QueryClientProvider client={queryClient}>` (dan `<ReactQueryDevtools />` khusus `import.meta.env.DEV`), sedangkan `App.tsx` membungkus seluruh pohon aplikasi dengan `<ErrorBoundary variant="fullscreen">` dan `Suspense` untuk seluruh rute *lazy-loaded*. `AuthProvider` memanggil `GET /api/v1/auth/me` dan menjamin pembersihan cache `queryClient.clear()` pada `logout()`, `login()`, serta callback `401`. `ProtectedRoute` menampilkan indikator verifikasi sesi saat `isLoading`, mengalihkan ke `/login` (menyimpan `state.from`) bila belum terautentikasi, memaksa redirect ke `/change-password` bila `user.must_change_password === true` (kecuali rute dengan `allowPasswordChange`), dan memvalidasi `allowedRoles`.
- **Definisi Rute (`src/App.tsx` & `src/config/navigation.ts`):**
  - Publik: `/login` (`LoginPage` — layout kartu satu kolom terpusat dengan logo PRIMA dan footer Diskominfosantik)
  - Terproteksi wajib ganti sandi (`allowPasswordChange`): `/change-password` (`ChangePasswordPage`)
  - Terproteksi dalam `AppLayout`: `/` (`DashboardPage`), `/services` (`ServicesPage`), `/services/:id` (`ServiceDetailPage`), `/hygiene` (`DataHygienePage`), `/similarity` (`SimilarityPage`, dijaga `ProtectedRoute allowedRoles={['admin_kominfo', 'tim_csirt']}`), `/tickets` (`TicketsPage`), `/tickets/:id` (`TicketDetailPage`), dan `/users` (`UsersPage`, label menu **Manajemen Pengguna**, dijaga `ProtectedRoute allowedRoles={['admin_kominfo']}`).
  - Alias redirect rute lama: `/monitoring` → `/`, `/data-hygiene` → `/hygiene`, `/rasionalisasi` → `/similarity`, `/tiket` → `/tickets`, serta `*` → `NotFoundPage`.
- **Kerangka Layout, Sidebar Tetap, & Deteksi Offline (`useHealth`):** `AppLayout` menggunakan `h-dvh overflow-hidden` dengan area konten utama (`<main>`) bergulir independen (`overflow-y-auto overscroll-y-contain`) dan dibungkus `<ErrorBoundary variant="page" resetKey={location.pathname}>`. Ketika `useHealth()` mendeteksi koneksi ke backend terputus (`isServerOffline`), `AppLayout` menampilkan banner peringatan global (`role="alert"`) disertai tombol **"Coba Hubungkan Ulang"** dan menonaktifkan area `<main>` (`inert`, `aria-disabled`, `pointer-events-none opacity-60`); begitu server kembali terhubung, `useHealth` otomatis menginvalidasi seluruh query aktif agar data halaman langsung segar. Hal yang sama diterapkan pada `ImportCsvModal.tsx` (menampilkan peringatan offline dan menonaktifkan unduh template maupun impor CSV saat offline). `Sidebar` tetap setinggi layar (`lg:sticky lg:top-0 h-screen select-none`) menampilkan identitas PRIMA, navigasi terfilter peran, serta logo resmi `/logo-diskominfo.png` di footer.

### 9.4 Sistem Desain EMQX-Warm Emerald, Identitas Visual, Ekspor PDF, & Perbaikan UX
- **Sistem Desain EMQX-Warm Emerald (`src/index.css` & `index.html`):** Seluruh token desain dipusatkan pada blok `@theme` Tailwind CSS v4 (latar `#F7F6F2`, permukaan `#FFFDF9`, sidebar `#182320`, aksen primer emerald `#0B7B5E`, serta semantik status dengan rasio kontras WCAG AA `>= 4.5:1`), dipadukan dengan tipografi 3 font (`Plus Jakarta Sans` untuk display, `IBM Plex Sans` untuk teks body/tabel, `JetBrains Mono` untuk data numerik/URL). Aksesibilitas didukung oleh `.skip-link`, indikator `:focus-visible` kontras tinggi, `cursor: pointer` pada lapisan base, dan penghormatan `prefers-reduced-motion`.
- **Identitas Visual & Pemisahan Peran Logo (`frontend/public/`):** Aset logo resmi PRIMA (`logo-prima.webp` + fallback `logo-prima.png` untuk `LoginPage`, `logo-prima-mark.webp` + fallback `logo-prima-mark.png` untuk lencana `Sidebar` dan kop PDF, serta `favicon-prima.png` untuk tab browser) digunakan sebagai identitas aplikasi, terpisah secara konsisten dari `logo-diskominfo.png` yang berfungsi sebagai identitas instansi di footer Sidebar, footer Login, dan `CursorLogoTrail`.
- **Ekspor PDF Laporan Eksekutif (`src/features/reports/exportExecutivePdf.ts`):** Khusus tersedia dari Dashboard Utama dan menghasilkan satu file unduhan langsung `prima-laporan-eksekutif-YYYYMMDD.pdf` berformat A4 Landscape (297mm x 210mm, margin 14mm) berisi kop berlogo PRIMA (dengan label `Cakupan OPD` bila dicetak oleh `operator_opd`), ringkasan KPI 2 baris (termasuk rekap tiket semua status), tabel Layanan Prioritas Bermasalah, dan seksi **Rekapitulasi Tiket Insiden (Semua Status)** via `jspdf-autotable` (`overflow: 'linebreak'`, `showHead: 'everyPage'`, `rowPageBreak: 'avoid'`, empty state rapi). Fallback `@media print` di `src/index.css` juga disetel ke A4 Landscape (`margin: 0` + padding body `12mm`) dengan pembungkusan baris teks dan URL panjang.
- **Standardisasi Waktu WIB (`src/lib/format-date.ts`):** Menggunakan `Intl.DateTimeFormat` dengan `timeZone: 'Asia/Jakarta'` untuk format konsisten tanpa detik: `formatDateTimeWIB` (`"24 Des 2026, 13.59"`), `formatObservationTime` (`"Pengamatan : 24 Des 2026, 13.59"`), dan `formatDateWIB` (`"24 Des 2026"`).
- **Perbaikan Alur UX Lintas Halaman:**
  - **Dashboard ke Katalog (`DashboardPage` & `ServicesPage`):** Seluruh 6 kartu status pemantauan (`UP`, `Lambat`, `DOWN`, `Belum Dicek`, `SSL Kritis`, `Anomali Konten`) dapat diklik menuju `/services?health_status=...` dan disinkronkan dua arah melalui `useSearchParams` dengan dropdown Filter Kesehatan.
  - **Audit Kebersihan Data (`DataHygienePage`):** Memilih kategori pada *Temuan per Kategori Isu* atau memilih OPD pada *Peringkat Skor Kebersihan per OPD* otomatis menggulir halaman secara halus (`scrollIntoView`, menghormati `prefers-reduced-motion`) ke bagian Daftar Temuan; kolom `Aksi` beserta seluruh tombolnya diratakan tengah (`text-center` + `justify-center`).
  - **Kemiripan & Rasionalisasi (`SimilarityPage` & `similarity/types.ts`):** Deskripsi 5 kartu KPI disederhanakan bagi pengguna non-teknis (`Total Pasangan` tanpa teks ambang teknis, `Duplikat Entri` memakai `"Kesamaan URL"`, `Copy-Paste` memakai `"Kesamaan Deskripsi Website di Katalog Pemdigi"`), dan dropdown Filter Status Tinjauan, badge kartu, serta `SimilarityReviewModal` seluruhnya bersumber tunggal dari `SIMILARITY_REVIEW_LABELS`.
  - **Modal Impor CSV (`ImportCsvModal`):** Antarmuka dua tab (`Unggah CSV` dan `Template & Panduan`) lengkap dengan unduh `template-katalog-prima.csv`, validasi berkas `.csv` maksimal `5 MB`, integrasi `ErrorAlert`, serta penguncian kontrol otomatis saat `useHealth().isServerOffline` aktif.
  - **Modal Tiket (`CreateTicketModal`):** Auto-scroll otomatis menuju banner error/conflict `409` (`ErrorAlert` + `useScrollToError`) lengkap dengan tombol aksi langsung **"Buka Tiket yang Ada"**.

### 9.5 Audit Modularisasi Komponen Frontend
Delapan berkas antarmuka terbesar (`557–850` baris) telah direfaktorisasi menjadi halaman orkestrator tipis di bawah `400` baris dengan memisahkan `queries.ts` dan **20 sub-komponen React** (+ `hygieneStyle.ts`) pada `src/features/<domain>/components/` tanpa regresi visual maupun RBAC:

| Berkas Target (`frontend/src/`) | Sebelum | Sesudah | Selisih | Reduksi |
|---------------------------------|--------:|--------:|--------:|--------:|
| `pages/DashboardPage.tsx` | 811 | 296 | -515 | -63,5% |
| `pages/ServicesPage.tsx` | 642 | 314 | -328 | -51,1% |
| `pages/ServiceDetailPage.tsx` | 793 | 392 | -401 | -50,6% |
| `pages/DataHygienePage.tsx` | 840 | 286 | -554 | -66,0% |
| `pages/SimilarityPage.tsx` | 761 | 362 | -399 | -52,4% |
| `pages/TicketsPage.tsx` | 676 | 242 | -434 | -64,2% |
| `pages/TicketDetailPage.tsx` | 850 | 366 | -484 | -56,9% |
| `features/tickets/CreateTicketModal.tsx` | 557 | 380 | -177 | -31,8% |
| **Total 8 Berkas Target** | **5.930** | **2.638** | **-3.292** | **-55,5%** |

---

## 10. Konfigurasi Lingkungan & Operasional

### 10.1 Variabel Environment Backend (`backend/.env.example`)

| Variabel | Default | Wajib | Validasi (`config.go`) & Dampak |
|----------|---------|:-----:|---------------------------------|
| `APP_ENV` | `development` | Opsional | Harus `'development'` atau `'production'`. Mode `production` mengaktifkan flag `Secure` pada cookie `prima_session`, HSTS, payload `/health` ringkas, dan format log JSON (`LevelInfo`). |
| `HTTP_ADDR` | `:8080` | Opsional | Alamat listen HTTP server Go. |
| `DATABASE_URL` | *(kosong)* | **Wajib** | URL koneksi PostgreSQL format `pgx`, mis. `postgres://prima:...@localhost:5432/prima_db?sslmode=disable`. Di `production`, `sslmode=disable` ditolak kecuali `DB_ALLOW_INSECURE_SSL=true`. |
| `DB_ALLOW_INSECURE_SSL` | `false` | Opsional | Boolean (`true`/`false`); opt-out darurat bila database internal di `production` belum memakai TLS (sangat disarankan tetap `false`). |
| `DB_MAX_CONNS` | `25` | Opsional | Bilangan bulat `2–200`; batas maksimum koneksi `pgxpool`, wajib **lebih besar dari `MONITOR_WORKERS`**. |
| `DB_MIN_CONNS` | `2` | Opsional | Bilangan bulat `0–100`; jumlah koneksi hangat minimum `pgxpool` (`<= DB_MAX_CONNS`). |
| `CORS_ALLOWED_ORIGINS` | *(kosong)* | **Wajib** | Daftar origin dipisah koma (format `http(s)://host[:port]`). Minimal 1 origin; wildcard `*` ditolak saat startup; di `production` seluruh origin wajib `https://`. |
| `JWT_SECRET` | *(kosong)* | **Wajib** | Rahasia penandatanganan HS256, **minimal 32 karakter**. |
| `JWT_TTL_HOURS` | `24` | Opsional | Bilangan bulat `1–168` jam; mengatur masa berlaku JWT & `MaxAge` cookie sesi. |
| `AUTH_RATE_LIMIT_MAX` | `5` | Opsional | Bilangan bulat `1–100`; batas maksimal percobaan login per IP dalam satu jendela waktu pada `POST /api/v1/auth/login`. |
| `AUTH_RATE_LIMIT_WINDOW_SECONDS` | `60` | Opsional | Bilangan bulat `1–3600` detik; durasi jendela *sliding-window* rate limiter login per IP. |
| `AUTH_RATE_LIMIT_USERNAME_MAX` | `15` *(dev)* / `5` *(prod)* | Opsional | Bilangan bulat `1–200`; batas maksimal percobaan login per username dalam satu jendela waktu. |
| `AUTH_RATE_LIMIT_USERNAME_WINDOW_SECONDS` | `60` *(dev)* / `300` *(prod)* | Opsional | Bilangan bulat `1–3600` detik; durasi jendela rate limiter login per username. |
| `AUTH_RATE_LIMIT_TRUST_PROXY` | `false` | Opsional | Boolean (`true`/`false`); jika `false`, header `X-Forwarded-For`/`X-Real-IP` diabaikan dan IP diambil ketat dari `r.RemoteAddr`. Aktifkan hanya di belakang reverse proxy terpercaya. |
| `TRUSTED_PROXY_COUNT` | `1` | Opsional | Bilangan bulat `1–10` (alias `AUTH_RATE_LIMIT_TRUSTED_PROXY_COUNT`); jumlah hop proxy terpercaya untuk membaca `X-Forwarded-For` dari sisi kanan. |
| `TRUSTED_PROXY_CIDRS` | *(kosong)* | Opsional | Daftar IP/CIDR reverse proxy terpercaya dipisah koma (alias `AUTH_RATE_LIMIT_TRUSTED_PROXY_CIDRS`), mis. `127.0.0.1/32,10.0.0.0/8`. |
| `RATE_LIMIT_CHECK_MAX` / `RATE_LIMIT_CHECK_WINDOW_SECONDS` | `60` / `60` *(dev)*; `10` / `60` *(prod)* | Opsional | Rentang `1–1000` & `1–3600` detik; kuota per user untuk `POST /api/v1/services/{id}/check`. |
| `RATE_LIMIT_HEAVY_MAX` / `RATE_LIMIT_HEAVY_WINDOW_SECONDS` | `20` / `60` *(dev)*; `5` / `60` *(prod)* | Opsional | Rentang `1–1000` & `1–3600` detik; kuota per user untuk operasi berat (`run-all`, `similarity/run`, `import-csv`, `telegram/test`). |
| `RATE_LIMIT_REPORTS_MAX` / `RATE_LIMIT_REPORTS_WINDOW_SECONDS` | `60` / `60` *(dev)*; `15` / `60` *(prod)* | Opsional | Rentang `1–1000` & `1–3600` detik; kuota per user untuk seluruh endpoint `/api/v1/reports/*`. |
| `CSV_IMPORT_MAX_ROWS` | `1000` | Opsional | Bilangan bulat `1–50000`; batas maksimum baris data per unggahan CSV pada `POST /api/v1/services/import-csv` (`413` jika terlampaui). |
| `HYGIENE_CACHE_TTL_SECONDS` | `45` | Opsional | Bilangan bulat `0–3600` detik (`0` = nonaktif); masa berlaku cache in-memory `HygieneService` (dengan `singleflight` & invalidasi otomatis). |
| `SEED_ADMIN_USERNAME` | `admin` | Opsional | Dipakai hanya oleh `cmd/seed`; dinormalisasi ke *lowercase*. |
| `SEED_ADMIN_PASSWORD` | `AdminPRIMA2026!` *(dev only)* | Wajib di `production` | Dipakai hanya oleh `cmd/seed`; minimal **12 karakter** di `development`. Di `production` wajib diset eksplisit memenuhi seluruh aturan `ValidatePassword` (fallback hardcoded ditolak). |
| `SEED_ADMIN_FULL_NAME` | `Administrator Diskominfosantik` | Opsional | Dipakai hanya oleh `cmd/seed` sebagai `full_name` akun awal. |
| `MONITOR_ENABLED` | `false` | Opsional | Boolean (`true`/`false`); mengaktifkan scheduler pengecekan berkala otomatis saat startup. |
| `MONITOR_INTERVAL_MINUTES` | `30` | Opsional | Bilangan bulat `1–1440` menit; interval ticker scheduler Pilar 1. |
| `MONITOR_WORKERS` | `8` | Opsional | Bilangan bulat `1–32`; jumlah goroutine paralel pada worker pool Pilar 1 (wajib `< DB_MAX_CONNS`). |
| `MONITOR_TIMEOUT_SECONDS` | `15` | Opsional | Bilangan bulat `3–60` detik; batas waktu per permintaan HTTP/TLS Pilar 1. |
| `MONITOR_SLOW_MS` | `3000` | Opsional | Bilangan bulat `100–60000` ms; ambang latensi yang menandai status `degraded`. |
| `HEALTH_CHECK_RETENTION_DAYS` | `90` | Opsional | Bilangan bulat `0–3650` hari (`0` = nonaktif); masa retensi `health_checks` untuk *scheduled retention pruner* (jalan berkala tiap 24 jam per 5.000 baris). |
| `MONITOR_DEV_ALLOWLIST_HOSTS` | *(kosong)* | Opsional | Khusus `APP_ENV=development`: daftar `host:port` loopback dipisah koma (mis. `127.0.0.1:9090` untuk `cmd/mocksite`). Bersifat *fail-closed*; startup ditolak jika diisi di `APP_ENV=production` atau memuat host non-loopback. |
| `TELEGRAM_ENABLED` | `false` | Opsional | Boolean (`true`/`false`); mengaktifkan `TelegramNotifier` (worker pool non-blocking) untuk alert Pilar 1 & Pilar 4. Default `false` agar dev/CI berjalan tanpa token. |
| `TELEGRAM_BOT_TOKEN` | *(kosong)* | Wajib bila `TELEGRAM_ENABLED=true` | Token Bot Telegram; tidak pernah dicatat di `slog`, pesan error, atau respons HTTP (selalu diredaksi). |
| `TELEGRAM_CHAT_ID` | *(kosong)* | Wajib bila `TELEGRAM_ENABLED=true` | ID chat/grup/supergroup (mendukung angka negatif seperti `-100...`) atau `@channel`. |
| `TELEGRAM_THREAD_ID` | `0` | Opsional | Bilangan bulat `>= 0`; bila `> 0` dikirim sebagai `message_thread_id` untuk grup Forum/Topic Telegram. |
| `TELEGRAM_API_BASE_URL` | `https://api.telegram.org` | Opsional | Validasi *fail-closed*: di `production` wajib `https://` & non-loopback/non-privat; di `development` boleh `http://127.0.0.1:<port>` atau `http://localhost:<port>` untuk mock server. |
| `TELEGRAM_TIMEOUT_SECONDS` | `10` | Opsional | Bilangan bulat `3–30` detik; batas waktu per percobaan HTTP ke Telegram Bot API. |
| `TELEGRAM_COOLDOWN_MINUTES` | `30` | Opsional | Bilangan bulat `0–1440` menit; anti-spam deduplikasi per `(event_kind, service_id)` untuk alert `down`, `anomaly`, & `ssl_warning` (notifikasi `recovery` selalu langsung dikirim dan mereset cooldown insiden). |
| `TELEGRAM_SSL_WARN_DAYS` | `14` | Opsional | Bilangan bulat `1–90` hari; ambang sisa masa aktif SSL untuk memicu notifikasi `ssl_warning`. |
| `TELEGRAM_APP_BASE_URL` | *(kosong)* | Opsional | URL dasar frontend (`http(s)://...`, mis. `http://localhost:5173`) untuk menyertakan tautan langsung `/services/{id}` dan `/tickets/{id}` di pesan Telegram. |

### 10.2 Variabel Environment Frontend (`frontend/.env.example`)

| Variabel | Contoh | Wajib | Validasi (`src/config/env.ts`) & Dampak |
|----------|--------|:-----:|-----------------------------------------|
| `VITE_API_BASE_URL` | `http://localhost:8080/api/v1` | **Wajib** | Divalidasi sekali saat bootstrap: wajib tidak kosong dan diawali `http://` atau `https://` (trailing slash dihapus otomatis). |

### 10.3 CLI Seeder (`backend/cmd/seed/main.go`) & Operasional Lokal Windows
- **Idempotensi Akun Admin, Akun Uji Multi-Role, & Reset Darurat:** `userRepo.EnsureUser` / `EnsureAdmin` memeriksa keberadaan username secara *case-insensitive*. Jika sudah ada, seeder melompati pembuatan akun (`[SKIP]`) tanpa menimpa password. Flag opt-in `-e2e-users` (default `false`, ditolak di `production`) menambahkan akun `tim_csirt` (`csirt_e2e`) dan `operator_opd` (`operator_e2e`, OPD `Dinas Komunikasi, Informatika, Persandian dan Statistik`) dengan override env `SEED_CSIRT_*` dan `SEED_OPERATOR_*`. Tersedia pula flag `-reset-admin-password` untuk pemulihan darurat akun `admin_kominfo` (membaca sandi baru dari `RESET_ADMIN_PASSWORD` atau stdin, memvalidasi dengan `ValidatePassword`, mengaktifkan kembali akun, menaikkan `token_version`, dan menyetel `must_change_password=true`).
- **Impor Katalog Awal:** Menambahkan flag `-csv seed/pemdigi_katalog.csv` memanfaatkan `ServiceCatalogService.ImportCSV` secara langsung untuk mengimpor **101 layanan Pemdigi** atas nama akun admin tersebut (secara default dilewati jika tabel `services` sudah berisi data; tambahkan `-force-csv` untuk memaksa impor ulang; kolom `pic_name` & `pic_contact` sengaja dikosongkan agar bebas dari data PIC fiktif). Khusus pengujian lokal sandbox & E2E, tersedia `go run ./cmd/seed -e2e-users -csv seed/sandbox_mock_services.csv` (12 layanan uji virtual).
- **Operasional Produksi Lokal Windows:** Kompilasi biner API (`go build -ldflags "-X main.appVersion=1.0.0" -o bin/prima-api.exe ./cmd/api`) dan hasil build statis frontend (`npm run build` → `frontend/dist/`) dapat disajikan di balik reverse proxy lokal (mis. Nginx/IIS dengan HTTPS), dengan `APP_ENV=production` dan `MONITOR_ENABLED=true`.

---

## 11. Strategi Pengujian & Verifikasi Kualitas

Seluruh logika keamanan, algoritma domain, state machine, notifikasi Telegram, dan kontrak HTTP diuji otomatis pada backend unit test serta pengujian End-to-End **Playwright** multi-role tanpa ketergantungan jaringan eksternal.

### 11.1 Daftar Paket & Skenario Pengujian Backend (13 Paket · 33 File)

| Paket Go | File Test | Skenario Kritis yang Diuji |
|----------|-----------|----------------------------|
| `cmd/migrate` | `main_test.go` | Eksekusi migrasi SQL berurutan, idempotensi `schema_migrations`, & deteksi baseline skema lama. |
| `cmd/mocksite` | `main_test.go` | Integrasi seluruh 11 skenario Virtual Mock Website (`/sites/*` dan perubahan mode real-time `/api/control`) langsung terhadap `monitor.Checker`. |
| `cmd/seed` | `main_test.go` | Resolusi kredensial dev vs production (penolakan fallback hardcoded & `--e2e-users` di production), skip CSV idempoten (`-force-csv`), & reset password darurat admin. |
| `internal/config` | `config_test.go` | Validasi `DB_MAX_CONNS`/`DB_ALLOW_INSECURE_SSL`, `CORS_ALLOWED_ORIGINS` HTTPS di production, `MONITOR_DEV_ALLOWLIST_HOSTS`, `AUTH_RATE_LIMIT_*`, `TRUSTED_PROXY_*`, `RATE_LIMIT_*`, `CSV_IMPORT_MAX_ROWS`, `HYGIENE_CACHE_TTL_SECONDS`, `HEALTH_CHECK_RETENTION_DAYS`, serta seluruh variabel `TELEGRAM_*`. |
| `internal/httpx` | `response_test.go` | Sanitasi pesan teknis (`IsTechnicalMessage`), `DecodeJSON` (`400`/`413` ramah pengguna), dan penyematan `error.request_id` dari `X-Request-Id`. |
| `internal/notifier` | `telegram_test.go` | Verifikasi payload JSON `sendMessage` (`chat_id`, `message_thread_id`, `parse_mode: HTML`, `disable_web_page_preview`), HTML escaping XSS, cooldown anti-spam + reset pada `recovery`, retry HTTP `500`/`429`, serta redaksi ketat `TELEGRAM_BOT_TOKEN`. |
| `internal/middleware` | `auth_test.go`, `csrf_test.go`, `logging_test.go`, `ratelimit_test.go`, `recoverer_test.go` | Allowlist CORS (+`Retry-After`), `RequireAuth` (live `token_version`), `EnforcePasswordChanged`, `RequireRole`, `CSRFProtection` & `RequireContentType`, access logging aman, *sliding-window rate limiter* (IP+username, trusted proxy CIDR, `KeyByUserOrIP`, concurrency `-race`), & pemulihan panic tanpa kebocoran detail teknis. |
| `internal/monitor` | `monitor_test.go` | Blokir seluruh rentang IP tidak aman & IPv4-mapped IPv6 (`ValidateIP`), tolak skema non-HTTP/userinfo/localhost, blokir DNS privat/metadata (`SafeDialContext`), validasi SSRF pada redirect & batas `MaxRedirects=5`, ekstraksi `<title>`, deteksi anomali `judol`/`defacement`, serta kebijakan `ssrfPolicy` dev allowlist. |
| `internal/hygiene` | `auditor_test.go` | Normalisasi & validasi URL, seluruh 7 aturan deteksi Data Hygiene + bobot penalti & skor 0-100, serta pelestarian deteksi duplikat lintas-OPD saat dibatasi `scopedOPD` untuk `operator_opd`. |
| `internal/similarity` | `engine_test.go` | Tokenisasi & stopword Pemkab Bekasi, skor TF-IDF Cosine/Jaccard/Combined & invariant `service_a_id < service_b_id`, serta pengujian langsung terhadap dataset nyata **101 layanan `seed/pemdigi_katalog.csv`**. |
| `internal/service` | `auth_service_test.go`, `health_service_test.go`, `hygiene_service_test.go`, `monitoring_service_test.go`, `password_policy_test.go`, `report_service_test.go`, `service_service_test.go`, `similarity_service_test.go`, `ticket_service_test.go`, `user_service_test.go` | Autentikasi tahan timing-attack & rotasi `token_version`; kebijakan kata sandi 12+ char; health check 7 tabel; impor CSV (+batas baris) & masking `pic_contact`; worker pool monitoring, pruner retensi 5.000 baris, & pemicu notifikasi Telegram; cache hygiene + invalidasi; analisis kemiripan asinkron & review; state machine tiket & RBAC 3 role; ekspor CSV/JSON anti formula injection; serta Manajemen Pengguna (validasi domain email, anti-lockout, reset sandi). |
| `internal/repository` | `health_check_repository_test.go`, `similarity_repository_test.go`, `sql_util_test.go`, `ticket_repository_test.go`, `user_repository_test.go` | Kueri retensi & ringkasan health check, preservasi review kemiripan, escape LIKE SQL, deteksi `SQLSTATE 23505` tiket aktif, & normalisasi/query pengguna. |
| `internal/handler` | `error_response_test.go`, `notification_handler_test.go`, `ticket_handler_test.go`, `user_handler_test.go` | Sanitasi respons error & `request_id`, respons HTTP `409 Conflict` (`error.details`), header & UTF-8 BOM ekspor CSV, endpoint admin Telegram (`200`/`422`/`502`/`403`), serta RBAC Manajemen Pengguna, `/health/details`, dan alur wajib ganti sandi. |

### 11.2 Pengujian End-to-End Playwright Multi-Role (`frontend/e2e/`)
Pengujian E2E berjalan deterministik terhadap PostgreSQL lokal/CI + `cmd/mocksite` (`127.0.0.1:9090`) + mock Telegram server (`frontend/e2e/telegram-mock-server.mjs`) dengan 4 project terpisah pada `frontend/playwright.config.ts` (`setup`, `chromium-unauth`, `chromium-admin`, `chromium-rbac`) yang mencakup `auth.setup.ts` dan **7 file spec (`*.spec.ts`)**:
1. `auth.setup.ts` — Login 1x per role (`admin_kominfo`, `tim_csirt`, `operator_opd`) dan menyimpan `storageState` ke `frontend/e2e/.auth/{admin,csirt,operator}.json`.
2. `auth.spec.ts` — Redirect unauthenticated, validasi form client-side, error login server, persistensi HttpOnly cookie pasca reload, dan logout.
3. `services-crud.spec.ts` — Tambah layanan `[E2E]`, pencarian & halaman detail, edit persisten pasca reload, dan arsipkan (cleanup).
4. `monitoring-sandbox.spec.ts` — Cek manual `normal`, `down-500`, & `anomali-judol`, verifikasi badge (`UP`/`DOWN`/`Anomali`), Dashboard prioritas, endpoint admin Telegram, & verifikasi payload masuk ke mock Telegram server.
5. `hygiene-similarity.spec.ts` — Skor & daftar isu `/hygiene` (`salah-judul`), eksekusi analisis `/similarity` (pasangan `Bantuan Sosial Sandbox`), dan modal review.
6. `tickets-workflow.spec.ts` — Buat tiket, uji banner anti-duplikasi `409` + **"Buka Tiket yang Ada"**, alur penuh `open` → `in_progress` → eskalasi `BEKASIKAB-CSIRT` (+ verifikasi webhook Telegram) → komentar → `resolved` → `closed`, audit trail kronologis, & kunci baca-saja.
7. `users-management.spec.ts` — Alur penuh Manajemen Pengguna (`/users`): buat akun dengan validasi kebijakan sandi & domain email, edit profil/peran, *soft-disable* & aktivasi kembali, reset sandi lokal + paksa ganti sandi (`/change-password`), serta verifikasi guard anti-lockout.
8. `rbac.spec.ts` — Verifikasi pembatasan UI dan HTTP `403` untuk `operator_opd` (cakupan OPD, tanpa `run-all`/Import CSV/menu & API similarity/eskalasi CSIRT/tutup tiket/API Telegram/Manajemen Pengguna) dan `tim_csirt` (lintas OPD monitoring & baca/ekspor similarity, tanpa mutasi layanan/review similarity, tiket keamanan saja, tanpa API Telegram/Manajemen Pengguna).

### 11.3 Perintah Menjalankan Verifikasi Lengkap

```powershell
# 1. Static analysis, seluruh unit test backend dengan race detector, & kompilasi 4 biner Go
cd backend
go vet ./...
go test -race -count=1 ./...
go build ./cmd/api ./cmd/migrate ./cmd/seed ./cmd/mocksite

# 2. Verifikasi tipe TypeScript (strict), production bundle, & Playwright E2E frontend
cd ..\frontend
npm run typecheck
npm run build
npm run test:e2e
```

### 11.4 Otomatisasi Continuous Integration (GitHub Actions — `.github/workflows/ci.yml`)
Repositori dilengkapi pipeline CI otomatis yang berjalan pada setiap `push` ke cabang `main`, `pull_request` menuju `main`, serta pemicu manual (`workflow_dispatch`):
- **Keamanan & Efisiensi Pipeline:** Menggunakan izin minimal (`permissions: contents: read`) dan `concurrency` dengan `cancel-in-progress: true` untuk membatalkan eksekusi usang pada PR/ref yang sama.
- **Job `backend` (`Backend (Go)`, `ubuntu-latest`):** Menyiapkan Go berdasarkan `backend/go.mod` dengan cache `backend/go.sum`, lalu menjalankan `go vet ./...`, `go test -race -count=1 ./...`, dan `go build ./cmd/api ./cmd/migrate ./cmd/seed ./cmd/mocksite`.
- **Job `frontend` (`Frontend (React + TypeScript)`, `ubuntu-latest`):** Menyiapkan Node.js `22` dengan cache `frontend/package-lock.json`, lalu menjalankan `npm ci`, `npm run typecheck`, dan `npm run build`.
- **Job `e2e` (`E2E (Playwright Multi-Role)`, `ubuntu-latest`):** Menjalankan service container `postgres:16-alpine` (healthcheck `pg_isready`), menerapkan seluruh migrasi di `migrations/` (`001`–`011`) via `cmd/migrate`, melakukan build & seeding `seed -e2e-users -csv ./seed/sandbox_mock_services.csv`, menghidupkan `mocksite`, mock Telegram server, `api`, dan `vite preview` dengan readiness check, memasang Chromium Playwright, menjalankan `npm run test:e2e`, serta mengunggah `frontend/playwright-report/` dan `frontend/test-results/` melalui `actions/upload-artifact@v4` bila terjadi kegagalan (`if: failure()`).

---

## 12. Batasan Saat Ini & Peta Jalan Pengembangan Lanjutan (Roadmap)

### 12.1 Batasan Arsitektur Saat Ini
Secara objektif, versi berjalan saat ini memiliki beberapa batasan ruang lingkup yang disengaja untuk menjaga fokus implementasi inti:
1. **Skala Single-Node Lokal (Windows):** Status progres batch monitoring (`runState`) dan state *sliding-window* rate limiter login (`middleware/ratelimit.go`) disimpan di memori proses Go (`sync.Mutex`), sehingga dirancang untuk satu instansi backend aktif (*single-node*), bukan multi-replika terdistribusi.
2. **Notifikasi Eksternal Fokus Telegram:** Integrasi webhook notifikasi otomatis saat ini mendukung Telegram Bot API (dengan anti-spam cooldown dan endpoint uji admin); kanal tambahan seperti WhatsApp atau email belum diimplementasikan.
3. **Entitas OPD Berupa Atribut Teks (`opd_name`):** Nama OPD disimpan terdenormalisasi di `users` dan `services` (belum dipisah ke tabel master `opds`), sehingga konsistensi penulisan nama OPD bergantung pada standar penamaan katalog Pemdigi.
4. **Partisi Arsip Multi-Tahun `health_checks`:** Pemangkasan retensi otomatis (*scheduled retention pruner* per 5.000 baris dengan default `HEALTH_CHECK_RETENTION_DAYS=90`) sudah diimplementasikan; yang belum diterapkan adalah partisi tabel berbasis waktu (*table partitioning*) apabila diperlukan penyimpanan arsip jangka panjang multi-tahun.

### 12.2 Peta Jalan Pengembangan Fase Berikutnya (Roadmap)

| Prioritas | Inisiatif Pengembangan | Nilai Tambah Operasional |
|-----------|------------------------|--------------------------|
| **Fase Lanjutan 1** | **Antarmuka Penampil Audit Log *(API Sudah Diimplementasikan)*** | Manajemen Pengguna lokal (`/users`), pencabutan JWT (`token_version`), kebijakan sandi + `/change-password`, serta API `audit_logs` (`007`) sudah tersedia; tersisa halaman antarmuka khusus penampil & filter `audit_logs` bila diperlukan. |
| **Fase Lanjutan 2** | **Kanal Notifikasi Tambahan (Email / WhatsApp) & Pengaturan UI** | Menambah kanal notifikasi Email/WhatsApp melengkapi Telegram Bot API yang sudah tersedia, beserta panel pengaturan di antarmuka web. |
| **Fase Lanjutan 3** | **Sinkronisasi Otomatis API Pemdigi & Normalisasi Tabel `opds`** | Penarikan katalog terjadwal dari sumber resmi Pemdigi disertai tabel master `opds` (kode OPD, pejabat PIC, kontak resmi) untuk mencegah variasi penulisan nama OPD. |
| **Fase Lanjutan 4** | **Skalabilitas Multi-Node (Redis) & Uji Beban** | Migrasi state *rate limiter*, cooldown notifikasi, dan progres *batch* ke Redis untuk deployment multi-replika, uji beban (`k6`), halaman status publik (*Public Status Page*), serta partisi tabel arsip `health_checks` untuk operasi multi-tahun (melengkapi *retention pruner* otomatis yang sudah tersedia). |
| **Fase Lanjutan 5 (Opsional)** | **Pendekatan Kemiripan Semantik / AI-ML** | Opsi pengembangan masa depan untuk memperkaya deteksi kemiripan semantik dan analisis pola katalog apabila skala layanan serta kebutuhan analitik meningkat secara signifikan. |
