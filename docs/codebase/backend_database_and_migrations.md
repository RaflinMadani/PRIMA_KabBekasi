# Backend Database, Migrations, & Repositories

> - **Document ID:** `PRIMA-BE-01`
> - **Scope & Responsibility:** Skema database PostgreSQL 14+, seluruh migrasi SQL transaksional (`001`–`004`), konfigurasi connection pool `pgx/v5` (`pgxpool`), serta seluruh lapisan repository SQL terparameterisasi dan transaksi atomik.
> - **File Manifest:**
>   - `migrations/001_init_schema.sql`
>   - `migrations/002_health_checks_metadata.sql`
>   - `migrations/003_similarity_metadata.sql`
>   - `migrations/004_tickets_metadata.sql`
>   - `migrations/005_users_management_and_sso.sql`
>   - `backend/internal/database/postgres.go`
>   - `backend/internal/repository/health_repository.go`
>   - `backend/internal/repository/user_repository.go`
>   - `backend/internal/repository/service_repository.go`
>   - `backend/internal/repository/health_check_repository.go`
>   - `backend/internal/repository/hygiene_repository.go`
>   - `backend/internal/repository/similarity_repository.go`
>   - `backend/internal/repository/ticket_repository.go`
>   - `backend/internal/repository/ticket_repository_test.go`
> - **Cross-References:**
>   - `PRIMA-BE-02` — Konsumen interface store di lapisan `internal/service/` & domain types (`hygiene.ServiceInput`, `similarity.Document`, `similarity.PairResult`).
>   - `PRIMA-BE-03` — Bootstrap `database.NewPool()` di `cmd/api/main.go`, `cmd/seed/main.go`, dan mapping `409 Conflict` di `handler/ticket_handler.go`.

---

## 1. Skema PostgreSQL & Kronologi Migrasi (`migrations/`)

Seluruh migrasi bersifat transaksional (`BEGIN; ... COMMIT;`) dan dijalankan berurutan. Tidak menggunakan ORM maupun `CREATE TYPE ... ENUM` (menggunakan `VARCHAR` + `CHECK` constraint agar fleksibel dimigrasikan — ADR-03).

| Migrasi | Ringkasan Perubahan |
|---------|---------------------|
| `001_init_schema.sql` | Fungsi `set_updated_at()`, 6 tabel inti (`users`, `services`, `health_checks`, `similarity_pairs`, `tickets`, `ticket_logs`), seluruh `CHECK` constraint & index fungsional/parsial, serta trigger *append-only* `trg_ticket_logs_append_only` (`prevent_ticket_log_mutation()`). |
| `002_health_checks_metadata.sql` | Menambah `final_url VARCHAR(500)` dan `ssl_issuer VARCHAR(255)` pada `health_checks`. |
| `003_similarity_metadata.sql` | Menambah `category`, `shared_keywords TEXT[]`, `description_cosine`, `same_url` pada `similarity_pairs`; memigrasikan `review_status` ke istilah resmi Indonesia (`perlu_ditinjau`, `duplikat_dikonfirmasi`, `irisan_rekomendasi_integrasi`, `beda_fungsi_abaikan`); menambah `idx_similarity_pairs_category_score`. |
| `004_tickets_metadata.sql` | Membuat `seq_ticket_code`; menambah kolom lintas pilar (`source`, `similarity_pair_id`, `hygiene_issue_type`, `escalated_at`) pada `tickets`; membuat partial unique index `uq_tickets_active_service_category ON tickets (service_id, category) WHERE status IN ('open', 'in_progress')`; menambah `'priority_changed'` pada `chk_ticket_logs_action`. |
| `005_users_management_and_sso.sql` | Menambah `email`, `auth_provider` (`'local'|'sso'`), `external_subject_id`; membuat `password_hash` nullable khusus `sso`; menambah `chk_users_email_not_blank`, `chk_users_auth_credentials`, partial unique index `uq_users_email` & `uq_users_external_subject`, serta index `idx_users_is_active` & `idx_users_opd_name`. |

### Invariant & Proteksi Integritas Database Kritis
- **`users`:** `uq_users_username ON users (lower(username))`; `role IN ('admin_kominfo', 'tim_csirt', 'operator_opd')`; `chk_users_operator_has_opd` mewajibkan `opd_name` bila `role = 'operator_opd'`.
- **`services`:** Kolom `name` dan `url` **sengaja tidak `UNIQUE`** agar duplikat Pemdigi bisa diimpor dan diaudit Pilar 2/3 (ADR-02). Dilengkapi `idx_services_lower_name`, `idx_services_lower_url`, dan partial index `idx_services_monitorable`. Penghapusan memakai *soft delete* (`lifecycle_status = 'diarsipkan'`, `monitoring_enabled = FALSE`).
- **`similarity_pairs`:** `CHECK (service_a_id < service_b_id)` + `UNIQUE (service_a_id, service_b_id)` menjamin pasangan unik terkanonisasi (ADR-04).
- **`tickets` & `ticket_logs`:**
  - `ON DELETE RESTRICT` pada `tickets.service_id`, `tickets.reporter_id`, `ticket_logs.ticket_id`, dan `ticket_logs.actor_id` (ADR-05) — **melarang hard delete user/service yang memiliki tiket atau jejak log**.
  - Trigger `trg_ticket_logs_append_only` menolak segala `UPDATE`/`DELETE` pada `ticket_logs`.
  - Partial unique index `uq_tickets_active_service_category` menegakkan anti-duplikasi tiket aktif di level DB (`SQLSTATE 23505`).

---

## 2. Connection Pool (`internal/database/postgres.go`)

- `NewPool(ctx, databaseURL) (*pgxpool.Pool, error)` — Membuat pool secara *lazy* dengan batas aman single-node lokal: `MaxConns = 10`, `MinConns = 0`, `MaxConnLifetime = 1h`, `MaxConnIdleTime = 5m`, `HealthCheckPeriod = 30s`, `ConnectTimeout = 5s`.

---

## 3. Kontrak & Kueri Lapisan Repository (`internal/repository/`)

Seluruh kueri menggunakan *parameterized SQL* (`$1, $2, ...`) tanpa interpolasi input user.

### 3.1 `HealthRepository` (`health_repository.go`)
- `Ping(ctx) error`
- `ServerVersion(ctx) (string, error)` — `SHOW server_version`
- `MissingTables(ctx, tables []string) ([]string, error)` — Memeriksa kesiapan 6 tabel inti via `to_regclass('public.' || $1)`.

### 3.2 `UserRepository` (`user_repository.go`)
- **Record:** `UserRecord` (`ID`, `Username`, `PasswordHash *string` [`json:"-"`], `FullName`, `Email *string`, `Role`, `OPDName`, `AuthProvider`, `ExternalSubjectID *string`, `IsActive`, `LastLoginAt`, `CreatedAt`, `UpdatedAt`), `AssigneeOption`, `UserFilter`, `UserSummary`, `CreateUserInput`, `UpdateUserInput`.
- **Sentinel Errors:** `ErrUserNotFound`, `ErrUsernameExists`, `ErrEmailExists`, `ErrExternalSubjectExists`.
- **Methods:** `FindByUsername`, `FindByID`, `FindByExternalSubject`, `List`, `GetSummary`, `CountActiveAdmins`, `Create`, `Update` (tanpa `is_active`), `UpdateStatus` (*soft-disable*/aktivasi), `UpdatePasswordHash`, `UpdateLastLogin`, `ListActiveAssignees`, `EnsureAdmin`, `EnsureUser`.

### 3.3 `ServiceRepository` (`service_repository.go`)
- **Types:** `ServiceRecord` (kolom `services` + metrik health check terakhir dari `LEFT JOIN LATERAL`), `ServiceFilter` (`Search`, `Category`, `OPDName`, `LifecycleStatus`, `HealthStatus`, `IncludeArchived`, `Page`, `PerPage`), `ServiceInput`.
- **Sentinel Error:** `ErrServiceNotFound`.
- **Pola Kueri Kunci:** Menggunakan `LEFT JOIN LATERAL (SELECT ... FROM health_checks hc WHERE hc.service_id = s.id ORDER BY hc.checked_at DESC, hc.id DESC LIMIT 1) lhc ON TRUE` pada `List`, `ListAllForExport`, `GetByID`, dan `countQuery` agar filter `health_status` (`down_or_error`, `ssl_critical`, `anomaly`, `unchecked`, dll.) sinkron 100% dengan KPI Dashboard.
- **Methods:** `List`, `ListAllForExport`, `ListOPDs`, `GetByID`, `Create`, `Update`, `Archive` (*soft delete*: set `lifecycle_status = 'diarsipkan'`, `monitoring_enabled = FALSE`).

### 3.4 `HealthCheckRepository` (`health_check_repository.go`)
- **Types:** `HealthCheckRecord`, `HealthCheckInput`, `StatusCounts`, `PriorityIssueItem`, `DashboardSummaryData`.
- **Methods:**
  - `RecordCheck(ctx, in)` — **Transaksi atomik (`pgx.Tx`):** `INSERT INTO health_checks ... RETURNING ...` + `UPDATE services SET last_health_status = $1, last_checked_at = $2 WHERE id = $3`.
  - `ListByService(ctx, serviceID, page, perPage)` — Riwayat terbaru per layanan (`ORDER BY checked_at DESC, id DESC`).
  - `ListMonitorableServices(ctx)` — Target worker pool (`monitoring_enabled = TRUE AND url IS NOT NULL AND lifecycle_status <> 'diarsipkan'`).
  - `GetDashboardSummary(ctx, scopedOPD)` — Agregasi KPI layanan aktif, `status_counts`, `ssl_critical_count` (`< 30` hari), `ssl_expired_count` (`< 0`), `anomaly_count`, 20 `priority_issues`, dan `ticket_summary` (scoped OPD bila `scopedOPD != ""`).

### 3.5 `HygieneRepository` (`hygiene_repository.go`)
- `ListActiveForAudit(ctx) ([]hygiene.ServiceInput, error)` — Mengambil seluruh layanan non-arsip digabung `LEFT JOIN LATERAL` `health_checks` terakhir (`page_title`, `checked_at`) untuk diumpankan ke `hygiene.Audit`.

### 3.6 `SimilarityRepository` (`similarity_repository.go`)
- **Types:** `SimilarityServiceSnapshot`, `SimilarityPairRecord`, `SimilarityPairFilter`, `SimilaritySummary`.
- **Methods:**
  - `ListActiveForSimilarity(ctx) ([]similarity.Document, error)` — Layanan non-arsip terurut `id ASC`.
  - `SyncPairs(ctx, pairs, computedAt) (upserted, staleRemoved int, err error)` — **Transaksi atomik:** `INSERT ... ON CONFLICT (service_a_id, service_b_id) DO UPDATE` hanya memperbarui skor/metadata **tanpa menimpa `review_status`/`review_note`/`reviewed_by`/`reviewed_at`**; membersihkan baris usang hanya bila `review_status = 'perlu_ditinjau' AND computed_at < $1`.
  - `ListPairs(ctx, filter)` & `ListAllForExport(ctx, filter)` — Mengembalikan pasangan beserta snapshot `service_a` & `service_b` dan agregasi `SimilaritySummary`.
  - `GetByID(ctx, id)` & `UpdateReview(ctx, id, status, note, reviewerID)`.

### 3.7 `TicketRepository` (`ticket_repository.go` & `ticket_repository_test.go`)
- **Errors:** `ErrTicketNotFound`, `*DuplicateActiveTicketError` (`ExistingTicketID`, `ExistingTicketCode`, `ExistingTicketStatus`), `IsDuplicateActiveTicketPgError(err)` (mendeteksi `pgconn.PgError` SQLSTATE `23505` pada `uq_tickets_active_service_category`).
- **Types:** `TicketRecord`, `TicketLogRecord`, `TicketDetail`, `TicketSummary` (`Total`, `Open`, `InProgress`, `Active`, `Resolved`, `Closed`, `EscalatedCSIRTActive`, `EscalatedCSIRTTotal`), `TicketFilter`, `TicketLogInput`, `CreateTicketInput`, `UpdateTicketInput`.
- **Methods:**
  - `GetSummary(ctx, scopedOPD)` — Agregasi lengkap semua status tiket (`open`, `in_progress`, `resolved`, `closed`, `escalated_csirt_*`).
  - `List(ctx, filter)` — Paginasi + `TicketSummary`, diurutkan prioritas aktif & eskalasi CSIRT.
  - `ListAllForExport(ctx, filter)` — Mengembalikan **seluruh** tiket sesuai filter & `ScopedOPD` **tanpa batas paginasi** (dipakai oleh ekspor CSV & laporan eksekutif).
  - `GetByID(ctx, id)` — Detail tiket + seluruh kronologi `ticket_logs` (`ORDER BY created_at ASC, id ASC`).
  - `Create(ctx, in)` — **Transaksi atomik:** cek pra-insert `findActiveDuplicate`, ambil `nextval('seq_ticket_code')` → format `INC-YYYY-0001`, `INSERT tickets`, tulis `ticket_logs` awal (`created` + opsional `escalated`/`assigned`); bila kena race `23505`, rollback & kembalikan `*DuplicateActiveTicketError`.
  - `UpdateStatus(ctx, in)` — **Transaksi atomik:** mutasi kolom `tickets` (`status`, `escalation_target`, `escalated_at`, `priority`, `assignee_id`, `resolution_note`, `resolved_at`, `closed_at`) + sisipkan 1 atau lebih baris `ticket_logs`.
  - `AddComment(ctx, ticketID, logIn)` — Menyisipkan baris `action = 'commented'` ke `ticket_logs`.
- **Unit Test (`ticket_repository_test.go`):** Memverifikasi deteksi `IsDuplicateActiveTicketPgError` untuk SQLSTATE `23505` constraint `uq_tickets_active_service_category` vs constraint/error lain.
