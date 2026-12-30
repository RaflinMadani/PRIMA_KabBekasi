# Frontend Core, Auth, State Management, & Routing

> - **Document ID:** `PRIMA-FE-01`
> - **Scope & Responsibility:** Konfigurasi build/TypeScript/Tailwind CSS v4 (EMQX-Warm Emerald), bootstrap aplikasi (`main.tsx`, `App.tsx`), API client terpusat, TanStack Query v5 (`query-client.ts`, `query-keys.ts`), konteks autentikasi & isolasi cache lintas-role, rute terproteksi, utilitas bersama, dan health check strip.
> - **File Manifest:**
>   - `frontend/package.json`
>   - `frontend/tsconfig.json`
>   - `frontend/vite.config.ts`
>   - `frontend/index.html`
>   - `frontend/.env.example`
>   - `frontend/src/main.tsx`
>   - `frontend/src/App.tsx`
>   - `frontend/src/index.css`
>   - `frontend/src/vite-env.d.ts`
>   - `frontend/src/config/{env.ts,navigation.ts}`
>   - `frontend/src/lib/{api-client.ts,query-client.ts,query-keys.ts,format-date.ts,safe-url.ts}`
>   - `frontend/src/types/api.ts`
>   - `frontend/src/hooks/useDebouncedValue.ts`
>   - `frontend/src/features/auth/{AuthContext.tsx,ProtectedRoute.tsx,api.ts,types.ts}`
>   - `frontend/src/features/health/{api.ts,types.ts,useHealth.ts}`
>   - `frontend/src/features/users/{api.ts,queries.ts,types.ts}` & `components/{UsersFilterBar.tsx,UsersTable.tsx,UserFormModal.tsx,ResetPasswordModal.tsx}`
>   - `frontend/src/pages/{LoginPage.tsx,NotFoundPage.tsx,ModulePlaceholderPage.tsx,UsersPage.tsx}`
> - **Cross-References:**
>   - `PRIMA-BE-03` — Kontrak endpoint `/api/v1/auth/*`, `/api/v1/health`, cookie `prima_session`, dan envelope `httpx`.
>   - `PRIMA-FE-02` & `PRIMA-FE-03` — Feature slices yang mengonsumsi `apiClient`, `queryKeys`, `useAuth`, dan `formatDateTimeWIB`.

---

## 1. Konfigurasi Build, TypeScript, & Design System

- **Dependencies (`package.json`):** React `19.3.1`, TypeScript `7.1.2`, Vite `8.4.6` (`strictPort: true`, port `5173`), React Router `8.5.5`, TanStack Query v5 (`5.109.0`), Tailwind CSS v4 (`4.3.5`), Lucide React `1.96.0`, `jsPDF 4.2.1`, `jsPDF-AutoTable 5.0.9`, Playwright `1.66.1`.
- **TypeScript (`tsconfig.json`):** `strict: true`, `noUncheckedIndexedAccess: true`, `verbatimModuleSyntax: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noEmit: true`.
- **Environment (`src/config/env.ts`, `.env.example`):** Wajib `VITE_API_BASE_URL` berawalan `http://` atau `https://` (trailing slash dihapus).
- **EMQX-Warm Emerald (`src/index.css`, `index.html`):** Token `@theme` Tailwind v4 (latar `#F7F6F2`, permukaan `#FFFDF9`, sidebar `#182320`, primer `#0B7B5E`), 3 font (`Plus Jakarta Sans`, `IBM Plex Sans`, `JetBrains Mono`), `.skip-link`, `:focus-visible`, `prefers-reduced-motion`, dan fallback `@media print` A4 Landscape.

---

## 2. API Client & TanStack Query v5 (`src/lib/`)

### 2.1 `api-client.ts` & `types/api.ts`
- **`apiClient`:** `{ get, post, put, patch, delete }` — selalu mengirim `credentials: 'include'` (cookie `HttpOnly`), menggabungkan `AbortSignal.timeout` (default 10s; override untuk upload/check panjang) dengan `signal` dari TanStack Query via `AbortSignal.any`.
- **`ApiError`:** Membawa `{ code, message, status, details?: Record<string, unknown> }` (dipakai untuk `409 Conflict` anti-duplikasi tiket dan `429 Too Many Requests` login rate limit).
- **`setOnUnauthorized(handler)`:** Dipicu hanya jika HTTP `401` berasal dari endpoint non-auth (`path !== '/auth/login' && path !== '/auth/me'`) agar bebas redirect loop.

### 2.2 `query-client.ts` & `query-keys.ts`
- **`queryClient`:** `staleTime: 30_000`, `refetchOnWindowFocus: false`, smart retry (tolak retry pada `ApiError` status `400/401/403/404/409/422/429`, maksimal `1` retry untuk 5xx/network).
- **`queryKeys` Factory:** Kunci terpusat untuk 7 domain:
  - `health.all`
  - `dashboard.summary()`
  - `monitoring.batchStatus()`, `monitoring.serviceHealthChecks(serviceId, params)`
  - `services.{all, lists, list(query), opds, details, detail(id)}`
  - `hygiene.{all, summary, issues(filter)}`
  - `similarity.{all, pairs(filter)}`
  - `tickets.{all, lists, list(query), details, detail(id), assignees}`

### 2.3 Utilitas Bersama
- **`format-date.ts`:** `formatDateTimeWIB`, `formatObservationTime`, `formatDateWIB` (`timeZone: 'Asia/Jakarta'`).
- **`safe-url.ts`:** Validasi protokol URL aman (`http:` / `https:`) sebelum dirender ke `<a href>` (anti `javascript:` XSS).
- **`hooks/useDebouncedValue.ts`:** Hook debounce generik untuk input pencarian.

---

## 3. Autentikasi, Isolasi Cache, & Routing

- **`AuthContext.tsx`:** `AuthProvider` memuat sesi awal lewat `GET /api/v1/auth/me` dan **mengeksekusi `queryClient.clear()`** pada `login()`, `logout()`, dan callback `401` (`setOnUnauthorized`) agar data cache antar-role tidak pernah bocor di browser bersama.
- **`ProtectedRoute.tsx`:** Mendukung `allowedRoles?: UserRole[]`; menampilkan spinner verifikasi sesi saat `isLoading`, redirect ke `/login` bila `!user`, dan redirect ke `/` bila role tidak termasuk `allowedRoles`.
- **`config/navigation.ts` & `Sidebar.tsx`:** Daftar `navItems` mencakup `/users` (`Manajemen User`, `allowedRoles: ['admin_kominfo']`) yang difilter otomatis di `Sidebar.tsx` sesuai `user.role`.
- **`features/users/` & `UsersPage.tsx`:** Manajemen akun lengkap khusus `admin_kominfo` (tambah lokal/SSO, edit profil/role/OPD, reset sandi lokal, *soft-disable* dengan guard anti-lockout); seluruh mutasi meng-invalidate `queryKeys.users.all` dan `queryKeys.tickets.assignees()`.
- **`App.tsx`:**
  - Publik: `/login` (`LoginPage`).
  - Terproteksi (`ProtectedRoute` → `AppLayout`): `/` (`DashboardPage`), `/services`, `/services/:id`, `/hygiene`, `/similarity`, `/tickets`, `/tickets/:id`, alias redirect (`/monitoring` → `/`, `/data-hygiene` → `/hygiene`, `/rasionalisasi` → `/similarity`, `/tiket` → `/tickets`), dan fallback `*` (`NotFoundPage`).
- **`features/health/`:** `useHealth()` berbasis `useQuery` untuk status API & PostgreSQL di Dashboard.
