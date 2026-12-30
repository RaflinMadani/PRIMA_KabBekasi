# Backend API, Security, Configuration, & Entrypoints (`cmd/`)

> - **Document ID:** `PRIMA-BE-03`
> - **Scope & Responsibility:** Manifest modul Go & template env, entrypoints (`cmd/api`, `cmd/seed`, `cmd/mocksite`), validasi konfigurasi, autentikasi JWT/RBAC, HTTP envelope (`httpx`), seluruh middleware keamanan, perakitan router `/api/v1`, dan lapisan HTTP handler.
> - **File Manifest:**
>   - `backend/go.mod`
>   - `backend/.env.example`
>   - `backend/cmd/api/main.go`
>   - `backend/cmd/seed/main.go`
>   - `backend/cmd/mocksite/{main.go,templates.go,main_test.go}`
>   - `backend/internal/config/{config.go,config_test.go}`
>   - `backend/internal/auth/{context.go,jwt.go,sso.go}`
>   - `backend/internal/httpx/response.go`
>   - `backend/internal/middleware/{auth.go,auth_test.go,cors.go,logging.go,ratelimit.go,ratelimit_test.go,recoverer.go,security_headers.go}`
>   - `backend/internal/router/router.go`
>   - `backend/internal/handler/{health,auth,service,monitoring,hygiene,similarity,ticket,report,notification,user}_handler.go`
>   - `backend/internal/handler/{ticket_handler_test.go,notification_handler_test.go,user_handler_test.go}`
> - **Cross-References:**
>   - `PRIMA-BE-01` — Pool PostgreSQL dan repository yang di-inject oleh `cmd/api` & `cmd/seed`.
>   - `PRIMA-BE-02` — Interface service & notifier yang dipanggil oleh handler.
>   - `PRIMA-FE-01` — Konsumen REST API (`api-client.ts`), cookie `prima_session`, dan kontrak `ApiError`.

---

## 1. Dependensi & Konfigurasi (`go.mod`, `.env.example`, `internal/config/`)

- **Modul:** `github.com/RaflinMadani/PRIMA_KabBekasi/backend` (`go 1.27.5`), dependensi utama: `chi/v5 v5.5.0`, `golang-jwt/jwt/v5 v5.4.0`, `pgx/v5 v5.14.1`, `godotenv v1.5.1`, `x/crypto v0.62.0`.
- **`config.Load()` (`internal/config/config.go`):** Memuat `.env` opsional (env OS selalu menang) lalu memvalidasi ketat (*fail-fast*):
  - Wajib: `DATABASE_URL`, `CORS_ALLOWED_ORIGINS` (tanpa `*`), `JWT_SECRET` (`>= 32` karakter).
  - Rentang numerik: `JWT_TTL_HOURS` (`1–168`), `AUTH_RATE_LIMIT_MAX` (`1–100`), `AUTH_RATE_LIMIT_WINDOW_SECONDS` (`1–3600`), `MONITOR_INTERVAL_MINUTES` (`1–1440`), `MONITOR_WORKERS` (`1–32`), `MONITOR_TIMEOUT_SECONDS` (`3–60`), `MONITOR_SLOW_MS` (`100–60000`), `TELEGRAM_TIMEOUT_SECONDS` (`3–30`), `TELEGRAM_COOLDOWN_MINUTES` (`0–1440`), `TELEGRAM_SSL_WARN_DAYS` (`1–90`).
  - *Fail-closed* produksi: `MONITOR_DEV_ALLOWLIST_HOSTS` ditolak saat `APP_ENV=production` atau jika memuat non-loopback; `TELEGRAM_API_BASE_URL` di produksi wajib `https://` publik.

---

## 2. Entrypoints (`backend/cmd/`)

| Binary | File | Peran & Alur Utama |
|--------|------|--------------------|
| `cmd/api` | `cmd/api/main.go` | `appVersion = "0.5.0"`. Muat config → `slog` (text di dev, JSON di prod) → `signal.NotifyContext` → `database.NewPool` + ping awal non-fatal → rakit repo/service/notifier/handler + `NewRateLimiter` → opsional `StartScheduler` → `http.Server` (`ReadHeaderTimeout: 5s`, `ReadTimeout: 15s`, `WriteTimeout: 60s`, `IdleTimeout: 60s`, `MaxHeaderBytes: 1 MiB`) → graceful shutdown (`srv.Shutdown` 10s → `WaitActiveBatch` → `tgNotifier.Wait` → `pool.Close`). |
| `cmd/seed` | `cmd/seed/main.go` | CLI idempoten: buat akun `admin_kominfo` default (`SEED_ADMIN_*`), flag `-e2e-users` untuk akun uji `csirt_e2e` & `operator_e2e` (dev/CI only), dan flag `-csv` untuk impor katalog CSV (`seed/pemdigi_katalog.csv` atau `seed/sandbox_mock_services.csv`). |
| `cmd/mocksite` | `cmd/mocksite/{main,templates}.go` | Server Virtual Mock Website Sandbox lokal (`127.0.0.1:9090`) dengan panel `/control`, `/api/control`, dan 11 endpoint `/sites/*` deterministik untuk pengujian Pilar 1–4. |

---

## 3. Autentikasi, Envelope HTTP, & Middleware Keamanan

### 3.1 `internal/auth/` (`context.go`, `jwt.go`)
- **Konstanta Role:** `RoleAdminKominfo = "admin_kominfo"`, `RoleTimCSIRT = "tim_csirt"`, `RoleOperatorOPD = "operator_opd"`.
- **Context:** `Identity{UserID, Username, Role, OPDName}`, `WithIdentity(ctx, id)`, `FromContext(ctx)`.
- **JWT:** `CookieName = "prima_session"`, `TokenManager` (HS256, `iss: "prima-api"`, validasi eksplisit signing method & issuer).

### 3.2 `internal/httpx/response.go`
- **Envelope:** `OK(w, status, message, data, meta)`, `Error(w, status, code, message)`, `ErrorWithDetails(w, status, code, message, details)`.
- **11 Kode Error Standar:** `BAD_REQUEST` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `METHOD_NOT_ALLOWED` (405), `CONFLICT` (409), `VALIDATION_ERROR` (422), `TOO_MANY_REQUESTS` (429), `INTERNAL_ERROR` (500), `BAD_GATEWAY` (502), `DATABASE_UNAVAILABLE` (503).

### 3.3 Pipeline Middleware (`internal/middleware/`)
Urutan global pada `router.New()`:
1. `chimw.RequestID`
2. `middleware.Logging(logger)` — Log terstruktur `slog` tanpa query string.
3. `middleware.Recoverer(logger)` — Tangkap panic, log stack trace, balas JSON `500` aman.
4. `middleware.SecurityHeaders` — `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `CSP: default-src 'none'; frame-ancestors 'none'`, `Cache-Control: no-store`.
5. `middleware.CORS(allowedOrigins)` — Allowlist ketat, `Allow-Credentials: true`, `Expose-Headers: X-Request-Id, Retry-After`, `403` untuk preflight origin tak terdaftar.
- **Per-Route Middleware:**
  - `NewRateLimiter(ctx, cfg)` (`ratelimit.go`): In-memory sliding-window khusus `POST /api/v1/auth/login` (default 5 req/60s/IP, `TrustProxy=false` anti-spoofing, batas 10.000 entri anti-OOM, balas `429` + header `Retry-After` + `details.retry_after_seconds`).
  - `RequireAuth(tokens)` & `RequireRole(roles...)` (`auth.go`): Verifikasi cookie `prima_session`, injeksi `auth.Identity`, penegakan RBAC.

---

## 4. Peta Rute `/api/v1` (`internal/router/router.go`) & Lapisan Handler (`internal/handler/`)

Total **41 endpoint** terdaftar di `router.New()`:

| Grup Route | Endpoint & Akses | Handler & Interface Service |
|------------|------------------|-----------------------------|
| **Health** | `GET /health` (Publik) | `HealthHandler` (`HealthChecker`) |
| **Auth** | `POST /auth/login` (Rate-limited), `POST /auth/logout` (Publik), `GET /auth/me` (`RequireAuth`) | `AuthHandler` (`Authenticator`): limit body 4 KB, kelola cookie `HttpOnly` (`SameSite=Lax`, `Secure` di prod). |
| **Dashboard & Monitoring** | `GET /dashboard/summary`, `GET /health-checks/status` (All); `POST /health-checks/run-all` (`admin_kominfo`, `tim_csirt`) | `MonitoringHandler` (`MonitoringManager`): `run-all` meneruskan `appCtx` agar worker pool tetap hidup pasca `202 Accepted`. |
| **Services** | `GET /services`, `/opds`, `/{id}`, `/{id}/health-checks` (All); `POST /{id}/check` (All, OPD-scoped); `POST /import-csv` (`admin_kominfo`, max 5 MB); `POST /`, `PUT /{id}`, `DELETE /{id}` (`admin_kominfo`, `operator_opd`) | `ServiceHandler` (`ServiceManager`) & `MonitoringHandler`. |
| **Hygiene** | `GET /hygiene/summary`, `GET /hygiene/issues` (All, OPD-scoped) | `HygieneHandler` (`HygieneManager`) |
| **Similarity** | `GET /similarity/pairs` (All); `POST /similarity/run`, `PATCH /similarity/pairs/{id}/review` (`admin_kominfo`) | `SimilarityHandler` (`SimilarityManager`) |
| **Tickets** | `GET /tickets`, `POST /`, `GET /{id}`, `PATCH /{id}/status`, `POST /{id}/comments` (All, RBAC di service); `GET /tickets/assignees` (`admin_kominfo`, `tim_csirt`) | `TicketHandler` (`TicketManager`): memetakan `*DuplicateActiveTicketError` → `409 CONFLICT` dengan `details: {existing_ticket_id, existing_ticket_code}`. |
| **Reports** | `GET /reports/services.csv`, `/tickets.csv`, `/tickets.json` (All, OPD-scoped); `/similarity.csv` (`admin_kominfo`, `tim_csirt`) | `ReportHandler` (`ReportManager`): CSV UTF-8 BOM & JSON non-paginasi (`httpx.OK` + `meta.summary`) untuk PDF. |
| **Notifications** | `GET /notifications/telegram/status`, `POST /notifications/telegram/test` (`admin_kominfo`) | `NotificationHandler` (`notifier.Notifier`): `200`, `422` bila nonaktif, `502 BAD_GATEWAY` bila gagal kirim. |
| **Users & SSO** | `GET/POST /users`, `PUT /users/{id}`, `PATCH /users/{id}/status`, `POST /users/{id}/reset-password` (`admin_kominfo`); `GET /auth/sso/{status,login,callback}` (Publik) | `UserHandler` (`UserManager`) & `AuthHandler` (`auth.SSOProvider` / `StubSSOProvider`). |

### Ringkasan Cakupan Unit Test
- `config_test.go`, `auth_test.go`, `ratelimit_test.go` (termasuk uji concurrency `-race`), `ticket_handler_test.go` (`409 Conflict` & CSV BOM), `notification_handler_test.go` (RBAC `403` & tanpa bocor `bot_token`), serta `cmd/mocksite/main_test.go` (integrasi 11 skenario mocksite terhadap `monitor.Checker`).
