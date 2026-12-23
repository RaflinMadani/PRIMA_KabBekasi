<?php
/**
 * Konfigurasi Koneksi PDO, Autentikasi Session, RBAC, dan Audit Trail
 * AppPulse — Diskominfosantik Kabupaten Bekasi
 */

declare(strict_types=1);

date_default_timezone_set('Asia/Jakarta');

define('DB_HOST', 'localhost');
define('DB_NAME', 'apppulse_bekasi');
define('DB_USER', 'root');
define('DB_PASS', '');
define('DB_CHARSET', 'utf8mb4');

$dsn = 'mysql:host=' . DB_HOST . ';dbname=' . DB_NAME . ';charset=' . DB_CHARSET;

$options = [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
];

try {
    $pdo = new PDO($dsn, DB_USER, DB_PASS, $options);
} catch (PDOException $e) {
    $scriptName = (string) ($_SERVER['SCRIPT_NAME'] ?? '');
    $isApiRequest = strpos($scriptName, '/api/') !== false;

    if ($isApiRequest) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'message' => 'Koneksi database gagal. Pastikan MySQL di XAMPP aktif dan database apppulse_bekasi sudah diimpor.',
            'error'   => $e->getMessage(),
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    http_response_code(500);
    echo '<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Koneksi Database Gagal — AppPulse</title>'
        . '<style>body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px;}'
        . '.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;max-width:540px;padding:28px;box-shadow:0 8px 24px rgba(15,23,42,.08);}'
        . 'h1{margin:0 0 10px;font-size:19px;color:#be123c;}p{margin:8px 0;font-size:14px;line-height:1.6;}code{background:#f1f5f9;padding:2px 6px;border-radius:5px;font-size:13px;}</style></head><body>'
        . '<div class="card"><h1>Koneksi Database AppPulse Gagal</h1>'
        . '<p>Sistem tidak dapat terhubung ke database <code>' . htmlspecialchars(DB_NAME, ENT_QUOTES, 'UTF-8') . '</code>.</p>'
        . '<p>Pastikan modul <strong>MySQL</strong> di XAMPP berjalan dan file <code>database.sql</code> sudah diimpor melalui phpMyAdmin.</p>'
        . '<p style="color:#64748b;font-size:12px;">Detail: ' . htmlspecialchars($e->getMessage(), ENT_QUOTES, 'UTF-8') . '</p>'
        . '</div></body></html>';
    exit;
}

/**
 * Memastikan sesi PHP aktif.
 */
function ensure_session_started(): void
{
    if (session_status() === PHP_SESSION_NONE) {
        session_start();
    }
}

/**
 * Mengembalikan data pengguna yang sedang login.
 */
function current_user(): ?array
{
    ensure_session_started();
    if (empty($_SESSION['user_id'])) {
        return null;
    }

    return [
        'id'           => (int) $_SESSION['user_id'],
        'username'     => (string) ($_SESSION['username'] ?? ''),
        'nama_lengkap' => (string) ($_SESSION['nama_lengkap'] ?? ''),
        'role'         => (string) ($_SESSION['role'] ?? 'operator_opd'),
        'opd_id'       => isset($_SESSION['opd_id']) && $_SESSION['opd_id'] !== null ? (int) $_SESSION['opd_id'] : null,
        'opd_singkatan'=> (string) ($_SESSION['opd_singkatan'] ?? ''),
    ];
}

/**
 * Proteksi halaman web (redirect ke login.php jika belum login).
 */
function require_login(): array
{
    $user = current_user();
    if ($user === null) {
        header('Location: login.php');
        exit;
    }
    return $user;
}

/**
 * Proteksi endpoint API JSON (HTTP 401 jika belum login, HTTP 403 jika role tidak diizinkan).
 */
function require_api_auth(?array $allowedRoles = null): array
{
    $user = current_user();
    if ($user === null) {
        send_json([
            'success' => false,
            'message' => 'Sesi login telah berakhir. Silakan masuk kembali.',
        ], 401);
    }

    if ($allowedRoles !== null && !in_array($user['role'], $allowedRoles, true)) {
        send_json([
            'success' => false,
            'message' => 'Akses ditolak. Peran akun Anda tidak memiliki izin untuk operasi ini.',
        ], 403);
    }

    return $user;
}

/**
 * Helper kirim respons JSON standar.
 */
function send_json(array $payload, int $statusCode = 200): void
{
    http_response_code($statusCode);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit;
}

/**
 * Helper membaca body JSON pada request POST/PUT/PATCH.
 */
function get_json_input(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

/**
 * Mencatat aktivitas pengguna ke tabel audit_logs.
 */
function record_audit_log(PDO $pdo, ?int $userId, string $aksi, string $entitas, string $keterangan): void
{
    try {
        $stmt = $pdo->prepare('
            INSERT INTO audit_logs (user_id, aksi, entitas, keterangan)
            VALUES (:user_id, :aksi, :entitas, :keterangan)
        ');
        $stmt->execute([
            ':user_id'    => $userId,
            ':aksi'       => $aksi,
            ':entitas'    => $entitas,
            ':keterangan' => $keterangan,
        ]);
    } catch (Throwable $e) {
        // Jangan gagalkan transaksi utama hanya karena pencatatan audit log gagal
    }
}

/**
 * Mengecek apakah sebuah aplikasi layak dipindai HTTP eksternal.
 */
function is_app_scannable(array $app): bool
{
    $kepemilikan = (string) ($app['kepemilikan'] ?? '');
    $lingkup = (string) ($app['lingkup_akses'] ?? '');
    $url = trim((string) ($app['url'] ?? ''));

    return $kepemilikan === 'Lokal Pemkab'
        && $lingkup === 'Publik'
        && $url !== '';
}

/**
 * Label human-readable untuk role RBAC.
 */
function role_label(string $role): string
{
    return match ($role) {
        'admin_kominfo' => 'Super Admin Diskominfosantik',
        'tim_csirt'     => 'Tim BEKASIKAB-CSIRT',
        'operator_opd'  => 'Operator OPD',
        default         => $role,
    };
}
