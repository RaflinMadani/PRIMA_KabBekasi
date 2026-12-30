# Backend Core Engines, Notifier, & Service Layer

> - **Document ID:** `PRIMA-BE-02`
> - **Scope & Responsibility:** Seluruh *pure domain engines* (`monitor`, `hygiene`, `similarity`), sistem notifikasi Telegram non-blocking (`notifier`), dan lapisan logika bisnis/orkestrasi (`internal/service/`) yang bergantung pada interface repository.
> - **File Manifest:**
>   - `backend/internal/monitor/{ssrf.go,checker.go,analyzer.go,monitor_test.go}`
>   - `backend/internal/hygiene/{auditor.go,auditor_test.go}`
>   - `backend/internal/similarity/{engine.go,stopwords.go,engine_test.go}`
>   - `backend/internal/notifier/{notifier.go,telegram.go,telegram_test.go}`
>   - `backend/internal/service/auth_service.go`
>   - `backend/internal/service/{health,service,monitoring,hygiene,similarity,ticket,report,user}_service.go`
>   - `backend/internal/service/{health,service,monitoring,hygiene,similarity,ticket,report,user}_service_test.go`
> - **Cross-References:**
>   - `PRIMA-BE-01` — Implementasi konkret `repository` dan skema tabel PostgreSQL.
>   - `PRIMA-BE-03` — Handler HTTP yang memanggil service, konfigurasi `config.go`, dan bootstrap `cmd/api/main.go`.

---

## 1. Domain Engine Pilar 1 — Monitor & Anti-SSRF (`internal/monitor/`)

### 1.1 Anti-SSRF (`ssrf.go`)
- **Kontrak:** `HostResolver` (`LookupNetIP`), `ValidateIP(netip.Addr) error`, `ValidateURL(rawURL string) (*url.URL, error)`, `SafeDialContext(...)`.
- **Pertahanan Berlapis:**
  1. Hanya mengizinkan skema `http`/`https`; menolak `userinfo`, `localhost`, dan `*.localhost`.
  2. `ValidateIP` menormalisasi IPv4-mapped IPv6 (`raw.Unmap()`), memblokir loopback, private, link-local/metadata (`169.254.169.254`), multicast, unspecified, serta 10 CIDR tambahan (`0.0.0.0/8`, CGNAT `100.64.0.0/10`, TEST-NET 1–3, benchmarking, reserved `240.0.0.0/4`, IPv6 discard/doc).
  3. `SafeDialContext` meresolusi DNS, memvalidasi **semua** IP hasil DNS, lalu dial langsung ke IP literal (anti DNS rebinding); `Transport.Proxy = nil`.
  4. `ssrfPolicy` (*fail-closed*): hanya mengizinkan `host:port` loopback terdaftar dari `MONITOR_DEV_ALLOWLIST_HOSTS` saat `APP_ENV=development` (diterapkan di URL validation, `CheckRedirect` maks. 5 hop, dan `DialContext`).

### 1.2 HTTP/TLS Checker & Content Analyzer (`checker.go`, `analyzer.go`)
- **`Checker.Check(ctx, rawURL) CheckResult`:** HTTP GET (`MinVersion: TLS 1.2`, `DisableKeepAlives: true`, body dibatasi `io.LimitReader` 256 KB), mengekstrak `ssl_issuer`, `ssl_expires_at`, `ssl_days_remaining`, `final_url`, `page_title` (maks. 500 rune via `ExtractTitle`), dan `anomaly_flags` (28 pola: 20 frasa `judol` + 8 frasa `defacement` via `DetectAnomalies`).
- **Klasifikasi 6 Status:** `skipped` (URL kosong) → `error` (URL invalid / blokir SSRF) → `down` (gagal jaringan/TLS/redirect atau HTTP `>=500`, `404`, `410`) → `anomaly` (ada `anomaly_flags`, prioritas tertinggi atas HTTP normal) → `degraded` (HTTP `4xx` selain `404`/`410` atau `latency_ms >= slowThresholdMs`) → `up`.

---

## 2. Domain Engine Pilar 2 — Data Hygiene Auditor (`internal/hygiene/`)

- **`Audit(inputs []ServiceInput, scopedOPD string) Summary`:**
  1. Membangun indeks global `urlGroups` (`NormalizeURL`: lowercase, buang skema, buang `:80`/`:443`, trim trailing `/`) dan `nameGroups` (`NormalizeName`) dari **seluruh** layanan aktif lintas 21 OPD sebelum menyaring `scopedOPD` — menjaga deteksi duplikat lintas-OPD untuk `operator_opd`.
  2. Menjalankan **7 aturan deterministik**:
     - `missing_or_invalid_url` (`-25` web / `-15` non-web)
     - `duplicate_url` (`-20`, high)
     - `duplicate_name` (`-15`, medium)
     - `missing_pic` (`-15` keduanya kosong / `-10` salah satu kosong)
     - `short_or_missing_description` (`-15` kosong / `-10` `< 30` rune)
     - `dead_url` (`-25`, status terakhir `down`/`error`)
     - `metadata_mismatch` (`-15`, cocok 16 pola halaman default/error/parkir atau `>=2` token judul tanpa irisan katalog)
  3. Skor per layanan `max(0, 100 - sum(penalty))`, rata-rata dibulatkan 1 desimal, plus `opd_rankings`.

---

## 3. Domain Engine Pilar 3 — Similarity (`internal/similarity/`)

- **Konstanta:** `AlgorithmVersion = "tfidf-cj-v1"`, `DefaultThreshold = 0.45`, `MaxSharedKeywords = 15`.
- **`stopwords.go`:** `GovernmentStopwords` (132 kata generik pemerintahan Pemkab Bekasi + stopword Bahasa Indonesia).
- **`engine.go`:** `Tokenize`, `buildTFIDFVectors` (smooth IDF `ln((N+1)/(df+1)) + 1`), `Cosine`, `Jaccard`, `Combined = clamp(0.7*Cosine + 0.3*Jaccard)`.
- **`ComputePairs(docs []Document, threshold float64) []PairResult`:** Mengurutkan `docs` berdasarkan `ID ASC` (invariant `ServiceAID < ServiceBID`). Klasifikasi 3 kategori:
  - `duplikat_entri`: `sameURL` atau `combined >= 0.90`
  - `indikasi_copy_paste`: `descCosine >= 0.85 && !sameName && !sameURL`
  - `potensi_irisan_fungsi`: `combined >= threshold`
  - Verifikasi dataset nyata 101 layanan Pemdigi (`engine_test.go`): tepat 17 pasangan dari 5.050 kombinasi (~10 ms).

---

## 4. Sistem Notifikasi Telegram (`internal/notifier/`)

- **Kontrak (`notifier.go`):** Interface `Notifier` (`NotifyHealth`, `NotifyTicket`, `SendTest`, `Status`, `Wait`), struct event `HealthAlertEvent` (`down`, `anomaly`, `recovery`, `ssl_warning`) & `TicketAlertEvent` (`created`, `escalated_csirt`, `resolved`), `TelegramStatus` (masking `chat_id`, tanpa `bot_token`), dan `NoopNotifier`.
- **Implementasi (`telegram.go`):** `TelegramNotifier` memakai bounded async worker pool + buffered queue (non-blocking terhadap request HTTP/monitoring), HTML escaping (`html.EscapeString`), anti-spam cooldown per `(kind, serviceID)` (reset otomatis saat `recovery`), retry terbatas pada HTTP `500`/`429` (`retry_after`), dan redaksi ketat `bot_token` pada seluruh error/log.

---

## 5. Lapisan Service (`internal/service/`)

Seluruh service hanya bergantung pada interface repository (tidak mengimpor `net/http` maupun SQL langsung).

| Service | Interface Store | Tanggung Jawab & Aturan Bisnis Kunci |
|---------|-----------------|--------------------------------------|
| `AuthService` (`auth_service.go`) | `UserStore` | `Login(ctx, username, password)` (normalisasi lowercase, cek `is_active`, `bcrypt.CompareHashAndPassword`, `TokenManager.Sign`, `UpdateLastLogin`); `Me(ctx, userID)` (re-validasi `is_active` dari DB). |
| `HealthService` (`health_service.go`) | `HealthStore` | `Check(ctx)`: `Ping` timeout 3s, `ServerVersion`, cek 6 tabel inti via `MissingTables`; kembalikan `status: ok|degraded` atau error `DATABASE_UNAVAILABLE`. |
| `ServiceCatalogService` (`service_service.go`) | `ServiceStore` | `List`, `ListOPDs`, `GetByID`, `Create`, `Update`, `Delete` (*soft delete*), `ImportCSV` (UTF-8 BOM strip, alias header ID/EN 14 kolom, baris invalid dicatat tanpa abort baris valid). Validasi ketat scope `operator_opd` (hanya OPD sendiri, case-insensitive). |
| `MonitoringService` (`monitoring_service.go`) | `HealthCheckStore`, `ServiceLookup`, `URLChecker` | `CheckOne` (scope `operator_opd` hanya OPD sendiri), `StartRunAll` (bounded worker pool `N` goroutine, anti-overlap `ErrBatchAlreadyRunning` → `409`, `appCtx` terpisah + `saveCtx` 10s), `GetRunStatus`, `StartScheduler`, `WaitActiveBatch`, `GetDashboardSummary`, `ListServiceHealthChecks`, serta trigger `notifier.NotifyHealth` untuk `down`/`anomaly`/`recovery`/`ssl_warning`. |
| `HygieneService` (`hygiene_service.go`) | `HygieneStore` | `GetSummary` & `ListIssues` (filter `issue_type`, `opd_name`, `search`, paginasi, urut severity `high→medium→low`). Untuk `operator_opd`, `scopedOPD` dipaksa ke `actor.OPDName`. |
| `SimilarityService` (`similarity_service.go`) | `SimilarityStore` | `RunAnalysis` (`ListActiveForSimilarity` → `ComputePairs` → `SyncPairs` preservasi review), `ListPairs`, `ReviewPair` (validasi enum `review_status` & panjang `review_note <= 1000`). |
| `TicketService` (`ticket_service.go`) | `TicketStore`, `ServiceLookup`, `TicketUserLookup` | State machine `open → in_progress → resolved → closed` (`CanTransitionStatus`). Validasi RBAC 3 role: `admin_kominfo` (penuh), `tim_csirt` (buat tiket keamanan/CSIRT; tindak lanjut hingga `closed` khusus tiket `bekasikab_csirt` atau `content_anomaly`), `operator_opd` (OPD sendiri, buat tanpa eskalasi/assign, tindak lanjut hanya sampai `resolved`). Memicu `notifier.NotifyTicket` pada tiket kritis/CSIRT/eskalasi/resolved. |
| `ReportService` (`report_service.go`) | `ServiceExportStore`, `SimilarityExportStore`, `TicketExportStore` | `ExportServicesCSV`, `ExportSimilarityCSV`, `ExportTicketsCSV` (UTF-8 BOM, WIB, sanitasi formula injection), dan `ExportTicketsJSON` (non-paginasi semua status + `meta.summary` & `scoped_opd` via `ListAllForExport` + `GetSummary`, konsisten 100% dengan CSV). |
| `UserService` (`user_service.go`) | `UserManagementStore` | `List`, `Create` (lokal + SSO `external_subject_id`, normalisasi email `"" -> nil`), `Update` (profil/role/OPD tanpa `is_active`), `UpdateStatus` (*soft-disable*/aktivasi), `ResetPassword` (khusus `local`), serta guard anti-lockout diri sendiri & admin aktif terakhir. |

### Ringkasan Cakupan Unit Test (`*_test.go`)
Seluruh engine & service memiliki unit test deterministik offline (tanpa DB/internet) yang berjalan dengan `go test -race -count=1 ./...`: `monitor_test.go`, `auditor_test.go`, `engine_test.go` (termasuk real 101 Pemdigi CSV), `telegram_test.go`, serta 7 file `*_service_test.go`.
