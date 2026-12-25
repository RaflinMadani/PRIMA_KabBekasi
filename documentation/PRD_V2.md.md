# PRD — PRIMA Kabupaten Bekasi (Iterasi v2: Virtual Analytics Sandbox & Warm Console Redesign)

## 1. Tujuan & Latar Belakang
Dokumen ini menjadi spesifikasi utama (*single source of truth*) untuk pengembangan lanjutan **PRIMA Kabupaten Bekasi** pada branch `feat/ui-redesign-and-sandbox` (dibuat dari branch aktif `Tahap_7`) di atas arsitektur MVP yang telah berjalan (Go + `chi v5` + `pgx/v5` + PostgreSQL + React + Vite + TypeScript + Tailwind CSS v4). Lokasi file aktual di repositori: `documentation/PRD_V2.md.md`.

Dua sasaran utama iterasi ini:
1. **Virtual Mock Website (Analytics Test Sandbox):** Menyediakan sekumpulan halaman/layanan tiruan (*virtual target*) yang dapat dihubungkan langsung ke katalog PRIMA untuk menguji dan mendemonstrasikan seluruh fitur analitik secara deterministik, aman, dan dapat dikendalikan (tanpa harus menunggu website OPD asli mengalami gangguan atau *defacement*).
2. **UI/UX Redesign (EMQX-Inspired Warm Console + Anti-Slop):** Memperbarui sistem visual frontend agar terinspirasi dari kejelasan hierarki konsol operasional seperti EMQX Cloud Console (`cloud-intl.emqx.com/console/`), namun dengan palet warna hangat (*warm*) yang nyaman di mata untuk penggunaan jangka panjang, tipografi berkarakter (tidak monoton), dan bebas *AI slop*.

> **Ruang Lingkup Luar PRD:** Dokumen Rekayasa Perangkat Lunak untuk laporan akademik (metode pengembangan sistem, Flowchart, DFD, Use Case) dikerjakan terpisah di luar siklus coding ini.

---

## 2. Prinsip & Batasan Teknis (Wajib Dipatuhi di Semua Prompt Eksekusi)
- **Lingkungan:** Native Windows (PowerShell), tanpa Docker.
- **Integritas Arsitektur:** Tetap mematuhi lapisan `handler -> service -> repository` dan envelope JSON standar sebagaimana terdokumentasi di `ARCHITECTURE.md`.
- **Keamanan Tidak Boleh Diturunkan:** Proteksi Anti-SSRF (`backend/internal/monitor/ssrf.go`), RBAC (`admin_kominfo`, `tim_csirt`, `operator_opd`), `HttpOnly` cookie JWT, dan trigger *append-only* `ticket_logs` tetap wajib utuh di mode `production`.
- **Eksekusi Bertahap (Vertical Slice):** Dilarang mengerjakan Slice A dan Slice B dalam satu sesi eksekusi sekaligus. Selesaikan dan verifikasi satu slice (`go test ./...` + `npm run build`), lakukan `git commit`, baru lanjut ke slice berikutnya.
- **Anti-Slop UI:** Tidak boleh ada teks filler teknis, kode mentah `snake_case` di tampilan pengguna, gradien generik mencolok, atau komponen dekoratif tanpa fungsi operasional.

---

## 3. Slice A — Virtual Mock Website (Analytics Test Sandbox)

### 3.1 Tujuan Fungsional
Memungkinkan admin/penguji menguji dan mendemonstrasikan seluruh pilar analitik PRIMA secara terkendali menggunakan target virtual lokal yang perilakunya bisa diubah kapan saja.

### 3.2 Arsitektur Sandbox yang Diinginkan
Bangun modul/server mock terpisah yang sangat ringan di Go (misal `backend/cmd/mocksite/main.go`, berjalan di port lokal terpisah seperti `:9090` dan dikendalikan via konfigurasi/panel skenario sederhana) agar tidak mencemari biner produksi `cmd/api`.

### 3.3 Skenario Virtual yang Wajib Tersedia
Setiap skenario diekspos melalui `http://127.0.0.1:9090/sites/<slug>` (server `cmd/mocksite` bind di `127.0.0.1:9090`) dan didaftarkan ke Katalog Layanan PRIMA (atau diseed via CSV khusus sandbox).

> **Catatan Teknis Host Sandbox (`127.0.0.1:9090`, bukan `localhost:9090`):** Fungsi `IsValidWebURL` di `backend/internal/hygiene/auditor.go` mensyaratkan hostname mengandung minimal satu titik (`.`). Menggunakan `http://127.0.0.1:9090/sites/<slug>` menjaga agar layanan sandbox lolos validasi Data Hygiene tanpa mengubah aturan produksi `auditor.go`, sekaligus menghindari ambiguitas resolusi IPv6 `::1` vs IPv4 `127.0.0.1` pada `localhost` di Windows.

| No | Slug Virtual | Perilaku Server Mock | Fitur Analitik PRIMA yang Diuji |
|----|--------------|----------------------|----------------------------------|
| 1 | `/sites/normal` | HTTP `200 OK`, latensi cepat (<100 ms), `<title>` sesuai metadata katalog | Pilar 1: Status `up`, grafik latensi normal |
| 2 | `/sites/lambat` | HTTP `200 OK` dengan delay terkendali (misal `3500 ms` ≥ `MONITOR_SLOW_MS` default `3000 ms`, < `MONITOR_TIMEOUT_SECONDS` `15 s`) | Pilar 1: Klasifikasi `degraded` (lambat) & daftar prioritas Dashboard |
| 3 | `/sites/down-500` | HTTP `500 Internal Server Error` (atau toggle `503`/`404`) | Pilar 1: Status `down`; Pilar 2: Aturan `dead_url`; Pilar 4: 1-klik Buat Tiket `downtime` |
| 4 | `/sites/anomali-judol` | HTTP `200 OK` berisi frasa uji terdaftar di `analyzer.go` (misal `slot gacor`, `judi online`) | Pilar 1: Status `anomaly` + `anomaly_flags` (`judol:*`); Pilar 4: 1-klik Tiket + saran eskalasi **BEKASIKAB-CSIRT** |
| 5 | `/sites/anomali-deface` | HTTP `200 OK` berisi `<title>` dan teks uji *defacement* terdaftar di `analyzer.go` (misal `hacked by`, `defaced by`) | Pilar 1: Deteksi `defacement:*`; Pilar 4: Alur penanganan `tim_csirt` |
| 6 | `/sites/salah-judul` | HTTP `200 OK` dengan `<title>Welcome to nginx!</title>` atau judul tak relevan | Pilar 2: Aturan `metadata_mismatch` & penurunan Data Hygiene Score |
| 7 | `/sites/redirect-loop` | Redirect berantai melebihi `MaxRedirects` (5 hop) | Pilar 1: Proteksi batas redirect → status tercatat `down` dengan `error_message`: `"terlalu banyak redirect (maksimal 5)"` (sesuai `checker.go`) |
| 8 | `/sites/dinamis` | Endpoint yang perilakunya bisa diganti *real-time* (via halaman kontrol lokal `/control` atau endpoint kontrol di `127.0.0.1:9090`): `up` ↔ `slow` ↔ `down` ↔ `anomaly` | Demo langsung perubahan status, grafik latensi *real-time*, dan verifikasi perbaikan tiket (`open` → `resolved`) |

*(Catatan opsional SSL: Jika ingin menguji `ssl_days_remaining < 30` secara lokal, dokumentasikan batasan sertifikat self-signed pada TLS verification Go dan hindari mematikan `InsecureSkipVerify` di kode produksi.)*

### 3.4 Integrasi Aman dengan Anti-SSRF (`backend/internal/monitor/ssrf.go`, `checker.go`, & `config.go`)
- Tambahkan variabel opsional di `backend/.env.example` dan `backend/internal/config/config.go`:
  - `MONITOR_DEV_ALLOWLIST_HOSTS=` (contoh dev: `127.0.0.1:9090`, default kosong).
- **Kompatibilitas Kode Aktual (`ssrf.go` & `checker.go`):**
  - Pertahankan fungsi *package-level* `ValidateURL(rawURL string)` dan `SafeDialContext(resolver, dialer)` tetap ketat tanpa allowlist (100% *backward-compatible* dengan seluruh unit test eksisting di `monitor_test.go`).
  - Tambahkan field opsional `DevAllowlistHosts []string` pada `monitor.CheckerConfig` dan terapkan mekanisme allowlist berbasis policy secara seragam di **tiga titik** `Checker`: (1) validasi awal di `Checker.Check`, (2) validasi setiap hop di `CheckRedirect`, dan (3) `DialContext` pada `http.Transport`.
  - Pencocokan allowlist menggunakan `host:port` ternormalisasi (dengan port default `80`/`443` bila port tidak ditulis eksplisit di URL). Jika `localhost:<port>` ikut diizinkan, `DialContext` hanya meloloskan IP hasil resolusi yang benar-benar loopback (`ip.Unmap().IsLoopback()`).
- **Aturan Fail-Closed Wajib:**
  - `config.Load()` memvalidasi setiap entri `MONITOR_DEV_ALLOWLIST_HOSTS` wajib berformat `host:port` dan **hanya boleh host loopback** (`127.0.0.1`, `localhost`, atau `[::1]`) — menolak IP privat (`10.x`, `172.16.x`, `192.168.x`), link-local/metadata (`169.254.169.254`), atau domain non-loopback bahkan di mode `development`.
  - Apabila `APP_ENV == "production"` dan `MONITOR_DEV_ALLOWLIST_HOSTS` terisi, `config.Load()` **wajib menolak startup (fail-fast error)**, konsisten dengan validasi `CORS_ALLOWED_ORIGINS`. Sebagai pertahanan lapis kedua (*defense-in-depth*), `cmd/api/main.go` hanya meneruskan `DevAllowlistHosts` ke `CheckerConfig` apabila `!cfg.IsProduction()`.
  - Hanya `host:port` yang cocok persis dengan allowlist yang boleh melewati blokir loopback; host loopback di port lain (misal `127.0.0.1:8080`), seluruh IP privat lain, dan redirect dari host allowlist ke target terlarang tetap wajib diblokir `ErrSSRFBlocked`.
- Tambahkan unit test di `backend/internal/monitor/monitor_test.go` dan `backend/internal/config/config_test.go` untuk memverifikasi:
  1. Host allowlist diizinkan hanya saat `DevAllowlistHosts` dikonfigurasi dan `host:port` cocok persis.
  2. Host loopback di port lain, IP privat/metadata, serta redirect dari host allowlist ke target terlarang tetap diblokir `ErrSSRFBlocked`.
  3. Di mode `production`, `config.Load()` menolak startup bila `MONITOR_DEV_ALLOWLIST_HOSTS` terisi; dan entri non-loopback ditolak di semua mode.

### 3.5 Kriteria Penerimaan (Acceptance Criteria) Slice A
- [ ] `go run ./cmd/mocksite` berjalan stabil di Windows PowerShell (`127.0.0.1:9090`) dengan halaman kontrol sederhana untuk mengubah skenario `/sites/dinamis`.
- [ ] Tersedia file `backend/seed/sandbox_mock_services.csv` (opsional, terpisah dari `pemdigi_katalog.csv`) yang mematuhi constraint DB & parser `ImportCSV` (`url` memakai `http://127.0.0.1:9090/sites/...`, `catalog_source=inventaris_internal`, `pic_name`/`pic_contact`/`description >= 30` karakter untuk entri normal, serta pasangan contoh duplikat/copy-paste untuk menguji Pilar 2 & 3).
- [ ] Seluruh skenario uji terdeteksi akurat pada Dashboard, Detail Layanan, Data Hygiene, Similarity, dan 1-klik Pembuatan Tiket.
- [ ] Seluruh unit test lama + unit test baru di `go test ./...` lulus 100%.

---

## 4. Slice B — UI/UX Redesign (EMQX-Inspired Warm Console + Anti-Slop)

### 4.1 Arah Visual & Sistem Desain
Mengadopsi struktur tata letak operasional yang bersih, padat informasi namun lega dibaca seperti **EMQX Cloud Console** (sidebar navigasi gelap/kontras terstruktur, area konten terang dengan *card* berbingkai tipis dan elevasi halus, indikator status semantik yang tegas), diterjemahkan ke dalam **palet hangat (*warm neutral + emerald/teal accent*)** agar nyaman dipakai berjam-jam tanpa silau putih murni.

#### Token Warna & Tipografi Tailwind CSS v4 (`@theme` di `frontend/src/index.css`)
Proyek menggunakan **Tailwind CSS v4** (`@import 'tailwindcss';` via `@tailwindcss/vite` tanpa `tailwind.config.js`). Seluruh token warna dan font **wajib** didefinisikan di dalam blok **`@theme { ... }`** pada `frontend/src/index.css` (misalnya `--color-canvas`, `--color-surface`, `--color-surface-subtle`, `--color-line`, `--color-sidebar`, `--color-brand`, `--color-brand-hover`, `--color-ink`, `--color-ink-muted`, `--font-display`, `--font-sans`, `--font-mono`) agar otomatis menghasilkan kelas utility Tailwind v4 (`bg-canvas`, `bg-surface`, `text-ink`, `font-display`, dll.) menggantikan dominasi kelas `slate-*` dan `sky-*` yang tersebar saat ini. Selain itu, perbarui class `<body>` di `frontend/index.html` (saat ini `bg-slate-50 text-slate-900 antialiased`) agar menggunakan token canvas dan teks hangat.

- **Canvas & Permukaan Hangat (Light Mode Nyaman Mata):**
  - Background Canvas: `#F7F6F2` (warm alabaster / kertas lembut, bukan `#FFFFFF` atau abu dingin)
  - Card Surface: `#FFFDF9` / `#FFFFFF` dengan border halus `#E7E3DA`
  - Subtle Surface / Table Header: `#F1EFE9`
- **Sidebar Navigasi (Warm Deep Slate / Charcoal-Forest):**
  - Background Sidebar: `#182320` atau `#1C2624` (gelap hangat, kontras tajam, nyaman di mata, menyatu dengan aksen emerald EMQX)
  - Active Menu Item: aksen emerald lembut (`#0F9D76` / `#10B981` dengan tint latar transparan & indikator sisi kiri yang tegas)
  - Tetap **fixed/sticky** setinggi layar (`h-screen`), `select-none`, `cursor-pointer`, dan mempertahankan logo `/logo-diskominfo.png` di kiri bawah.
- **Aksen & Semantik Status (Terinspirasi EMQX, Dikalibrasi Hangat):**
  - Primary Accent (CTA / Active): `#0D8A6A` (hover `#0A7257`) — emerald/teal matang, profesional untuk instansi pemerintah
  - Teks Utama: `#1F2421` (charcoal hangat, bukan hitam pekat `#000000`)
  - Teks Sekunder: `#5C635E`
  - Status `UP`: `#15803D` pada latar `#ECFDF3`
  - Status `Degraded / Lambat`: `#B45309` pada latar `#FFFBEB`
  - Status `DOWN / Kritis`: `#B91C1C` pada latar `#FEF2F2`
  - Status `Anomali / CSIRT`: `#9D174D` atau `#9A3412` dengan badge kontras tinggi yang langsung menonjol

#### Tipografi (Anti-Slop, Tidak Monoton)
Hindari memakai satu font generik (`Inter`/`Roboto`) untuk semuanya. Muat pasangan font melalui `<link>` Google Fonts (`display=swap`) di `frontend/index.html` dengan fallback sistem yang rapi (tanpa menambah dependensi npm baru; opsi `@fontsource` lokal hanya jika lingkungan butuh 100% offline):
- **Heading / Judul & Angka KPI (`--font-display`):** `Plus Jakarta Sans` (tegas, modern, sangat ramah keterbacaan Bahasa Indonesia) dengan `tabular-nums` pada seluruh angka KPI, latensi, dan skor.
- **Body / Konten & Tabel (`--font-sans`):** `IBM Plex Sans` (atau `DM Sans`) — rapi dan nyaman untuk tabel panjang 102 layanan.
- **Data Teknis (`--font-mono` — URL, Kode Tiket `INC-...`, HTTP Code, Latensi `ms`):** `JetBrains Mono` ukuran kecil yang bersih.

### 4.2 Prinsip UI/UX & Cakupan Komponen Aktual yang Wajib Diperbarui
- Tidak ada regresi fungsi dari Tahap 1–6: proteksi 409 Conflict + *auto-scroll* (`modalScrollRef`/`alertRef`) di `CreateTicketModal`, format waktu `Pengamatan : 24 Des 2026, 13.59`, sidebar tetap saat scroll, logo Diskominfo + favicon + judul `PRIMA KABUPATEN BEKASI`, dan tampilan `@media print` tetap rapi.
- Terapkan aturan skill workspace **`antislop`** (`.agents/skills/antislop/`, dirujuk di `AGENTS.md`): tidak ada gradien generik (termasuk merombak `bg-gradient-to-br from-slate-900 via-slate-800 to-sky-900` pada `LoginPage.tsx`), tidak ada bayangan kartu berlebihan, tidak ada micro-copy pengisi atau jargon developer, dan hierarki visual konsisten di seluruh permukaan UI.
- **Cakupan Komponen Aktual (`frontend/src/`):**
  - **Shell & Shared Components:** `frontend/index.html`, `frontend/src/index.css`, `components/layout/AppLayout.tsx`, `Sidebar.tsx`, `Header.tsx`, `features/auth/ProtectedRoute.tsx`, `features/monitoring/HealthStatusBadge.tsx`, `features/tickets/TicketBadges.tsx`, dan **`features/monitoring/LatencyChart.tsx`** (ganti warna SVG *hardcoded* biru `#0284c7` / `rgba(14, 165, 233, 0.10)` serta garis/teks `#e2e8f0` / `#64748b` agar selaras palet warm emerald).
  - **Halaman (`pages/`):** 8 halaman inti (`LoginPage`, `DashboardPage`, `ServicesPage`, `ServiceDetailPage`, `DataHygienePage`, `SimilarityPage`, `TicketsPage`, `TicketDetailPage`) ditambah halaman fallback `NotFoundPage` (dan `ModulePlaceholderPage` bila masih direferensikan di `App.tsx`).
  - **4 Modal Operasional (`features/`):** `ServiceFormModal.tsx`, `ImportCsvModal.tsx`, `SimilarityReviewModal.tsx`, dan `CreateTicketModal.tsx`.

### 4.3 Kriteria Penerimaan (Acceptance Criteria) Slice B
- [ ] Seluruh token warna, font, dan *utility* didefinisikan terpusat di blok `@theme` `frontend/src/index.css` serta `frontend/index.html` (`<body>` & muat font), tanpa warna *hardcoded* biru-slate lama (termasuk pada SVG `LatencyChart.tsx`).
- [ ] Seluruh halaman inti + fallback + komponen shared + 4 modal menggunakan palet EMQX-warm dan hierarki tipografi baru secara konsisten.
- [ ] `@media print` di Dashboard tetap menghasilkan cetakan PDF putih bersih (tanpa latar gelap sidebar atau latar krem yang boros tinta).
- [ ] `npm run typecheck` dan `npm run build` di `frontend/` lulus tanpa error maupun warning tipe.

---

## 5. Rencana Eksekusi Bertahap di Antigravity IDE
1. **Sesi 1 (Validasi PRD):** Audit `documentation/PRD_V2.md.md` terhadap kode aktual tanpa mengubah file kode.
2. **Sesi 2 (Slice A — Sandbox):** Buat branch `feat/ui-redesign-and-sandbox` dari `Tahap_7`, implementasi `cmd/mocksite` (`127.0.0.1:9090`), gerbang `MONITOR_DEV_ALLOWLIST_HOSTS` (dev-only fail-fast), `sandbox_mock_services.csv`, dan unit test Anti-SSRF/config → verifikasi lokal (`go test ./...`) → `git commit`.
3. **Sesi 3 (Slice B — Design System & Layout):** Setup blok `@theme` EMQX-warm & tipografi (`frontend/src/index.css`, `frontend/index.html`), perbarui `AppLayout`, `Sidebar`, `Header`, `ProtectedRoute`, `HealthStatusBadge`, `TicketBadges`, `LatencyChart`, `LoginPage`, dan `DashboardPage` → cek visual di browser → `git commit`.
4. **Sesi 4 (Slice B — Halaman Operasional & Modal):** Terapkan sistem desain yang sama secara konsisten ke `ServicesPage`, `ServiceDetailPage`, `DataHygienePage`, `SimilarityPage`, `TicketsPage`, `TicketDetailPage`, `NotFoundPage`, `ModulePlaceholderPage`, dan 4 modal (`ServiceFormModal`, `ImportCsvModal`, `SimilarityReviewModal`, `CreateTicketModal`) → uji `@media print`, `npm run typecheck`, & `npm run build` → `git commit`.