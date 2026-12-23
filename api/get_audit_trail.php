<?php
/**
 * API: Mengambil Jejak Aktivitas Pengguna (Audit Trail)
 * Method: GET
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$user = require_api_auth();

$aksi   = trim((string) ($_GET['aksi'] ?? ''));
$search = trim((string) ($_GET['search'] ?? ''));
$limit  = isset($_GET['limit']) ? (int) $_GET['limit'] : 100;
$limit  = max(1, min(200, $limit));

$conditions = [];
$params = [];

// Operator OPD hanya melihat jejak aktivitasnya sendiri
if ($user['role'] === 'operator_opd') {
    $conditions[] = 'al.user_id = :rbac_uid';
    $params[':rbac_uid'] = (int) $user['id'];
}

if ($aksi !== '') {
    $conditions[] = 'al.aksi = :aksi';
    $params[':aksi'] = $aksi;
}

if ($search !== '') {
    $conditions[] = '(al.aksi LIKE :q1 OR al.entitas LIKE :q2 OR al.keterangan LIKE :q3 OR COALESCE(u.nama_lengkap, "") LIKE :q4)';
    $like = '%' . $search . '%';
    $params[':q1'] = $like;
    $params[':q2'] = $like;
    $params[':q3'] = $like;
    $params[':q4'] = $like;
}

$whereSql = !empty($conditions) ? ('WHERE ' . implode(' AND ', $conditions)) : '';

try {
    $sql = "
        SELECT
            al.id,
            al.user_id,
            COALESCE(u.username, 'system') AS username,
            COALESCE(u.nama_lengkap, 'Sistem AppPulse') AS nama_lengkap,
            COALESCE(u.role, 'admin_kominfo') AS role,
            al.aksi,
            al.entitas,
            al.keterangan,
            al.created_at
        FROM audit_logs al
        LEFT JOIN users u ON u.id = al.user_id
        {$whereSql}
        ORDER BY al.created_at DESC, al.id DESC
        LIMIT {$limit}
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    send_json([
        'success' => true,
        'data'    => $rows,
    ]);
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Gagal memuat jejak aktivitas audit.',
        'error'   => $e->getMessage(),
    ], 500);
}
