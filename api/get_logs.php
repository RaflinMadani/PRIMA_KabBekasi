<?php
/**
 * API: Mengambil riwayat log pemantauan (global atau per 1 aplikasi) sesuai RBAC.
 * Method: GET
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$user = require_api_auth();

$aplikasiId = isset($_GET['aplikasi_id']) && $_GET['aplikasi_id'] !== '' ? (int) $_GET['aplikasi_id'] : 0;
$status     = trim((string) ($_GET['status'] ?? ''));
$search     = trim((string) ($_GET['search'] ?? ''));
$limit      = isset($_GET['limit']) ? (int) $_GET['limit'] : 80;
$limit      = max(1, min(200, $limit));

$allowedStatus = ['Online', 'Offline', 'Anomali', 'SSL Kritis', 'Dikecualikan'];

$conditions = [];
$params = [];

if ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) {
    $conditions[] = 'a.opd_id = :rbac_opd_id';
    $params[':rbac_opd_id'] = (int) $user['opd_id'];
}

if ($aplikasiId > 0) {
    $conditions[] = 'l.aplikasi_id = :aplikasi_id';
    $params[':aplikasi_id'] = $aplikasiId;
}

if ($status !== '' && in_array($status, $allowedStatus, true)) {
    $conditions[] = 'l.status_hasil = :status';
    $params[':status'] = $status;
}

if ($search !== '') {
    $conditions[] = '(a.nama_aplikasi LIKE :q1 OR o.singkatan LIKE :q2 OR l.catatan_teknis LIKE :q3 OR l.dipicu_oleh LIKE :q4)';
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
            l.*,
            a.nama_aplikasi,
            a.url,
            o.singkatan AS opd_singkatan
        FROM log_pemantauan l
        INNER JOIN aplikasi a ON a.id = l.aplikasi_id
        INNER JOIN opd o ON o.id = a.opd_id
        {$whereSql}
        ORDER BY l.waktu_cek DESC, l.id DESC
        LIMIT {$limit}
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $logs = $stmt->fetchAll();

    foreach ($logs as &$log) {
        $log['id'] = (int) $log['id'];
        $log['aplikasi_id'] = (int) $log['aplikasi_id'];
        $log['latensi_ms'] = (int) $log['latensi_ms'];
        $log['ssl_sisa_hari'] = $log['ssl_sisa_hari'] !== null ? (int) $log['ssl_sisa_hari'] : null;
        $log['user_agent_diff'] = (int) ($log['user_agent_diff'] ?? 0);
    }
    unset($log);

    send_json([
        'success' => true,
        'data'    => $logs,
    ]);
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Gagal memuat riwayat log pemantauan.',
        'error'   => $e->getMessage(),
    ], 500);
}
