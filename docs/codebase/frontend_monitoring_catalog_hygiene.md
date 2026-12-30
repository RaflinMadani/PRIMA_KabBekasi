# Frontend Monitoring, Katalog Layanan, & Audit Kebersihan Data

> - **Document ID:** `PRIMA-FE-02`
> - **Scope & Responsibility:** Feature slices dan halaman orkestrator tipis (`< 400` baris/halaman) untuk Dashboard Monitoring (Pilar 1), Manajemen Katalog Layanan & Detail Layanan (Modul 0 + Pilar 1), serta Audit Kebersihan Data (Pilar 2).
> - **File Manifest:**
>   - `frontend/src/pages/{DashboardPage.tsx,ServicesPage.tsx,ServiceDetailPage.tsx,DataHygienePage.tsx}`
>   - `frontend/src/features/monitoring/{api.ts,queries.ts,types.ts,HealthStatusBadge.tsx,LatencyChart.tsx}`
>   - `frontend/src/features/monitoring/components/{DashboardExportToolbar.tsx,DashboardGovernancePanel.tsx,DashboardPriorityIssuesTable.tsx,DashboardTelemetryPanel.tsx}`
>   - `frontend/src/features/services/{api.ts,queries.ts,types.ts,ImportCsvModal.tsx,ServiceFormModal.tsx}`
>   - `frontend/src/features/services/components/{ServiceDetailInfoGrid.tsx,ServiceHealthHistorySection.tsx,ServicesFilterBar.tsx,ServicesTable.tsx}`
>   - `frontend/src/features/hygiene/{api.ts,queries.ts,types.ts}`
>   - `frontend/src/features/hygiene/components/{HygieneIssuesSection.tsx,HygieneOpdRankingsTable.tsx,HygieneSummaryCards.tsx,hygieneStyle.ts}`
> - **Cross-References:**
>   - `PRIMA-FE-01` — `apiClient`, `queryKeys`, `useAuth`, `useDebouncedValue`, `safe-url`, `format-date`.
>   - `PRIMA-FE-03` — `CreateTicketModal` (prefill 1-klik dari `ServiceDetailPage` & `DataHygienePage`) dan `exportExecutivePdf.ts` / `reports/api.ts` (dipanggil dari `DashboardExportToolbar` & `ServicesPage`).
>   - `PRIMA-BE-03` — Endpoint `/dashboard/summary`, `/health-checks/*`, `/services/*`, `/hygiene/*`.

---

## 1. Pilar 1 — Dashboard & Monitoring (`features/monitoring/`, `DashboardPage.tsx`)

- **API & Queries (`api.ts`, `queries.ts`):**
  - `useDashboardSummaryQuery()` → `GET /dashboard/summary`
  - `useBatchRunStatusQuery(enabled)` → `GET /health-checks/status` dengan `refetchInterval: 1500` otomatis saat `running = true`; ketika batch selesai, otomatis meng-invalidate `dashboard`, `services`, dan `hygiene`.
  - `useRunAllHealthChecksMutation()` → `POST /health-checks/run-all` (`admin_kominfo` & `tim_csirt`).
  - `useServiceHealthChecksQuery(serviceId, params)` → `GET /services/{id}/health-checks` (`keepPreviousData`).
  - `useCheckSingleServiceMutation(serviceId)` → `POST /services/{id}/check` (timeout 45s), meng-invalidate `dashboard`, `services`, `hygiene`, dan riwayat cek layanan.
- **Komponen & Alur UX (`DashboardPage.tsx`, 296 baris):**
  - `DashboardExportToolbar`: Tombol Ekspor PDF A4 Landscape (`exportExecutivePdf`), Ekspor CSV Katalog, dan Cek Semua Layanan (untuk `admin_kominfo` & `tim_csirt`).
  - `DashboardTelemetryPanel`: 6 kartu status pemantauan (`UP`, `Lambat`, `DOWN`, `Belum Dicek`, `SSL Kritis`, `Anomali Konten`) yang seluruhnya dapat diklik menuju `/services?health_status=...`.
  - `DashboardGovernancePanel`: Ringkasan skor kebersihan data, tiket aktif, dan eskalasi CSIRT.
  - `DashboardPriorityIssuesTable`: 20 layanan prioritas bermasalah dengan tautan langsung ke `/services/:id`.
  - `HealthStatusBadge` & `LatencyChart`: Badge semantik 6 status dan grafik riwayat latensi SVG.

---

## 2. Katalog & Detail Layanan (`features/services/`, `ServicesPage.tsx`, `ServiceDetailPage.tsx`)

- **API & Queries (`api.ts`, `queries.ts`):**
  - `useServicesQuery(query)` (`keepPreviousData`), `useServiceOPDsQuery()`, `useServiceDetailQuery(id)`.
  - Mutasi `useCreateServiceMutation`, `useUpdateServiceMutation`, `useArchiveServiceMutation`, `useImportServicesCSVMutation` (timeout 60s) — seluruhnya memanggil `invalidateServiceDomains()` (`services.all`, `services.opds`, `dashboard.all`, `hygiene.all`).
- **Komponen & Alur UX:**
  - `ServicesPage.tsx` (314 baris) + `ServicesFilterBar` + `ServicesTable`: Pencarian ter-debounce, filter multi-kriteria (`opd`, `category`, `lifecycle_status`, `health_status`, `include_archived`) dengan sinkronisasi dua arah query URL `?health_status=...` via `useSearchParams`.
  - `ServiceFormModal`: Form tambah/edit layanan (untuk `operator_opd`, field `opd_name` terkunci ke OPD sendiri).
  - `ImportCsvModal`: Unggah `.csv` maks. 5 MB khusus `admin_kominfo` dengan ringkasan baris berhasil/gagal.
  - `ServiceDetailPage.tsx` (392 baris) + `ServiceDetailInfoGrid` + `ServiceHealthHistorySection`: Menampilkan detail layanan, tombol cek manual, grafik `LatencyChart`, tabel riwayat pengecekan, serta tombol 1-klik **Buat Tiket** (`source: 'health_check'`, otomatis prefill `content_anomaly` + `suggest_csirt: true` bila ada anomali).

---

## 3. Pilar 2 — Audit Kebersihan Data (`features/hygiene/`, `DataHygienePage.tsx`)

- **API & Queries (`api.ts`, `queries.ts`):**
  - `useHygieneSummaryQuery()` → `GET /hygiene/summary`
  - `useHygieneIssuesQuery(filter)` → `GET /hygiene/issues` (`keepPreviousData`)
- **Komponen & Alur UX (`DataHygienePage.tsx`, 286 baris):**
  - `HygieneSummaryCards`: Skor kebersihan data (0–100) + kartu 7 kategori isu yang dapat diklik untuk memfilter dan *auto-scroll* (`scrollIntoView`) ke daftar temuan.
  - `HygieneOpdRankingsTable`: Peringkat kepatuhan per OPD (klik OPD memfilter daftar temuan + *auto-scroll*).
  - `HygieneIssuesSection`: Tabel temuan dengan filter pencarian/OPD/jenis isu, tombol aksi rata tengah (**Buat Tiket** via `canCreateTicket` dan **Perbaiki** via `canEditServiceByRole` — keduanya disembunyikan untuk `tim_csirt`).
