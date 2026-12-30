# Frontend Similarity, Tickets, Reports, Layout, E2E, & CI

> - **Document ID:** `PRIMA-FE-03`
> - **Scope & Responsibility:** Feature slices dan halaman untuk Pilar 3 (Kemiripan & Rasionalisasi), Pilar 4 (Tiket & Eskalasi CSIRT), modul ekspor Laporan (CSV + PDF Eksekutif), komponen layout/UI global, konfigurasi & suite Playwright E2E multi-role, serta pipeline GitHub Actions CI.
> - **File Manifest:**
>   - `frontend/src/pages/{SimilarityPage.tsx,TicketsPage.tsx,TicketDetailPage.tsx}`
>   - `frontend/src/features/similarity/{api.ts,queries.ts,types.ts,SimilarityReviewModal.tsx}`
>   - `frontend/src/features/similarity/components/{SimilarityKpiAndFilterBar.tsx,SimilarityPairCard.tsx}`
>   - `frontend/src/features/tickets/{api.ts,permissions.ts,queries.ts,types.ts,TicketBadges.tsx,CreateTicketModal.tsx}`
>   - `frontend/src/features/tickets/components/{CreateTicketEscalationFields.tsx,CreateTicketServiceField.tsx,TicketAuditTimeline.tsx,TicketDetailSidebar.tsx,TicketWorkflowPanel.tsx,TicketsSummaryAndFilterBar.tsx,TicketsTable.tsx}`
>   - `frontend/src/features/reports/{api.ts,exportExecutivePdf.ts}`
>   - `frontend/src/components/layout/{AppLayout.tsx,Header.tsx,Sidebar.tsx}`
>   - `frontend/src/components/ui/{Toast.tsx,CursorLogoTrail.tsx}`
>   - `frontend/playwright.config.ts`
>   - `frontend/e2e/{auth.setup.ts,auth.spec.ts,helpers.ts,hygiene-similarity.spec.ts,monitoring-sandbox.spec.ts,rbac.spec.ts,services-crud.spec.ts,tickets-workflow.spec.ts,users-management.spec.ts,telegram-mock-server.mjs}`
>   - `.github/workflows/ci.yml`
> - **Cross-References:**
>   - `PRIMA-FE-01` — `apiClient`, `queryKeys`, `useAuth`, `format-date`.
>   - `PRIMA-FE-02` — Konsumen `CreateTicketModal` & `exportExecutivePdf` dari Dashboard, Detail Layanan, dan Hygiene.
>   - `PRIMA-BE-03` — Endpoint `/similarity/*`, `/tickets/*`, `/reports/*.csv`, dan `/notifications/telegram/*`.

---

## 1. Pilar 3 — Kemiripan & Rasionalisasi (`features/similarity/`, `SimilarityPage.tsx`)

- **API & Queries (`api.ts`, `queries.ts`):**
  - `useSimilarityPairsQuery(filter)` (`keepPreviousData`), `useRunSimilarityAnalysisMutation()` (timeout 30s, khusus `admin_kominfo`), `useReviewSimilarityPairMutation()`.
- **Label Tunggal (`types.ts`):** `SIMILARITY_REVIEW_LABELS` memetakan enum DB/API (`perlu_ditinjau`, `duplikat_dikonfirmasi`, `irisan_rekomendasi_integrasi`, `beda_fungsi_abaikan`) ke label ramah pengguna tanpa mengubah kontrak API.
- **Komponen (`SimilarityPage.tsx`, 362 baris):**
  - `SimilarityKpiAndFilterBar`: 5 KPI sederhana (`Total Pasangan`, `Duplikat Entri` / Kesamaan URL, `Copy-Paste` / Kesamaan Deskripsi, `Irisan Fungsi`, `Sudah Ditinjau`), filter kategori/status/pencarian, dan Ekspor CSV Kemiripan (`admin_kominfo` & `tim_csirt`).
  - `SimilarityPairCard` & `SimilarityReviewModal`: Perbandingan Layanan A vs B, `shared_keywords`, tombol tinjauan (`admin_kominfo`), dan tombol prefill **Buat Tiket Rasionalisasi** (`source: 'similarity'`, `service_choices: [A, B]`).

---

## 2. Pilar 4 — Manajemen Tiket & Eskalasi (`features/tickets/`, `TicketsPage.tsx`, `TicketDetailPage.tsx`)

- **API & Queries (`api.ts`, `queries.ts`):**
  - `useTicketsQuery(query)` (`keepPreviousData`), `useTicketDetailQuery(id)`, `useTicketAssigneesQuery(enabled)` (khusus `admin_kominfo` & `tim_csirt`).
  - `useCreateTicketMutation`, `useUpdateTicketStatusMutation(ticketId)`, `useAddTicketCommentMutation(ticketId)` — meng-invalidate `tickets.lists()`, `tickets.detail(id)`, dan `dashboard.summary()`.
- **Komponen:**
  - `TicketsPage.tsx` (242 baris) + `TicketsSummaryAndFilterBar` + `TicketsTable`: Ringkasan status, filter status/prioritas/kategori/sumber/CSIRT/OPD/pencarian, tombol Ekspor CSV Tiket, dan tombol Buat Tiket.
  - `CreateTicketModal.tsx` (380 baris) + `CreateTicketServiceField` + `CreateTicketEscalationFields`: Mendukung prefill lintas pilar (`health_check`, `data_hygiene`, `similarity`), auto-scroll ke banner error `409 Conflict` dengan tombol **"Buka Tiket yang Ada"** (`err.details.existing_ticket_id`).
  - `TicketDetailPage.tsx` (366 baris) + `TicketWorkflowPanel` + `TicketDetailSidebar` + `TicketAuditTimeline`: Stepper transisi `open → in_progress → resolved → closed`, form eskalasi CSIRT/assign/prioritas/catatan penyelesaian, komentar, dan kronologi *append-only* `ticket_logs` (baca-saja saat `closed`).

---

## 3. Modul Pelaporan & Ekspor (`features/reports/`)

- **`api.ts`:** `downloadServicesReportCsv`, `downloadSimilarityReportCsv`, `downloadTicketsReportCsv` (Blob timeout 20s) dan `fetchTicketsReportJson` (`GET /reports/tickets.json`, non-paginasi semua status + `meta.summary` & `scoped_opd`).
- **`exportExecutivePdf.ts`:**
  - `exportExecutivePdf`: menghasilkan `prima-laporan-eksekutif-YYYYMMDD.pdf` (A4 Landscape) berisi kop berlogo PRIMA + label `Cakupan OPD` (khusus `operator_opd`), KPI layanan & rekap tiket semua status (`open`, `in_progress`, `resolved`, `closed`, `escalated_csirt`), tabel **Layanan Prioritas Bermasalah**, dan bagian **Rekapitulasi Tiket Insiden (Semua Status)** lengkap dengan `resolution_note`.
  - `exportTicketsReportPdf`: dipanggil dari tombol **Ekspor PDF** di `TicketsPage.tsx` dengan filter identik Ekspor CSV, menghasilkan `prima-laporan-tiket-YYYYMMDD.pdf`.

---

## 4. Layout & UI Global (`components/layout/`, `components/ui/`)

- **`AppLayout.tsx`, `Sidebar.tsx`, `Header.tsx`:** Layout `h-screen overflow-hidden` dengan `<main>` bergulir independen, `.skip-link`, sidebar tetap (`logo-prima-mark.png` + `logo-diskominfo.png`), serta info identitas & tombol logout di header.
- **`Toast.tsx` & `CursorLogoTrail.tsx`:** Notifikasi toast terpusat (`ToastProvider`/`useToast`) dan efek kursor opsional yang menghormati `prefers-reduced-motion`.

---

## 5. Pengujian Playwright E2E & GitHub Actions CI

- **`playwright.config.ts` & `frontend/e2e/`:** 4 project berurutan (`setup` → `chromium-unauth`, `chromium-admin`, `chromium-rbac`) dengan `workers: 1` dan `locale: 'id-ID'` (`Asia/Jakarta`), mencakup 7 spec (`auth`, `services-crud`, `monitoring-sandbox`, `hygiene-similarity`, `tickets-workflow`, `rbac`) + `telegram-mock-server.mjs`.
- **`.github/workflows/ci.yml`:** 3 job otomatis pada `push`/`pull_request` ke `main`:
  1. `backend` (`go vet`, `go test -race -count=1 ./...`, `go build` 3 biner),
  2. `frontend` (`npm ci`, `npm run typecheck`, `npm run build`),
  3. `e2e` (service `postgres:16-alpine`, migrasi `001`–`004`, `seed -e2e-users -csv ./seed/sandbox_mock_services.csv`, jalankan `mocksite` + mock Telegram + `api` + `vite preview`, lalu `npm run test:e2e`).
