<?php
/**
 * API: Daftar Aplikasi SPBE dengan filter multi-kriteria dan pembatasan RBAC.
 * Method: GET
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$user = require_api_auth();

$search          = trim((string) ($_GET['search'] ?? ''));
$opdFilter       = isset($_GET['opd_id']) && $_GET['opd_id'] !== '' ? (int) $_GET['opd_id'] : 0;
$kategoriSpbe    = trim((string) ($_GET['kategori_spbe'] ?? ''));
$kepemilikan     = trim((string) ($_GET['kepemilikan'] ?? ''));
$statusKesehatan = trim((string) ($_GET['status_kesehatan'] ?? ''));
$statusSiklus    = trim((string) ($_GET['status_siklus'] ?? ''));

$conditions = [];
$params = [];

// RBAC: Operator OPD hanya boleh mengakses aplikasi miliknya
if ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) {
    $conditions[] = 'a.opd_id = :rbac_opd_id';
    $params[':rbac_opd_id'] = (int) $user['opd_id'];
} elseif ($opdFilter > 0) {
    $conditions[] = 'a.opd_id = :opd_id';
    $params[':opd_id'] = $opdFilter;
}

if ($search !== '') {
    $conditions[] = '(a.nama_aplikasi LIKE :q1 OR COALESCE(a.url, "") LIKE :q2 OR o.singkatan LIKE :q3 OR COALESCE(a.pic_nama, "") LIKE :q4 OR a.deskripsi LIKE :q5)';
    $like = '%' . $search . '%';
    $params[':q1'] = $like;
    $params[':q2'] = $like;
    $params[':q3'] = $like;
    $params[':q4'] = $like;
    $params[':q5'] = $like;
}

if (in_array($kategoriSpbe, ['Layanan Publik', 'Administrasi Pemerintahan'], true)) {
    $conditions[] = 'a.kategori_spbe = :kategori_spbe';
    $params[':kategori_spbe'] = $kategoriSpbe;
}

if (in_array($kepemilikan, ['Lokal Pemkab', 'Aplikasi Pusat', 'Non-Web'], true)) {
    $conditions[] = 'a.kepemilikan = :kepemilikan';
    $params[':kepemilikan'] = $kepemilikan;
}

if (in_array($statusKesehatan, ['Online', 'Offline', 'Anomali', 'SSL Kritis', 'Dikecualikan'], true)) {
    $conditions[] = 'a.status_kesehatan = :status_kesehatan';
    $params[':status_kesehatan'] = $statusKesehatan;
}

if (in_array($statusSiklus, ['Aktif', 'Perlu Evaluasi', 'Kaji Konsolidasi', 'Diarsipkan'], true)) {
    $conditions[] = 'a.status_siklus = :status_siklus';
    $params[':status_siklus'] = $statusSiklus;
}

$whereSql = !empty($conditions) ? ('WHERE ' . implode(' AND ', $conditions)) : '';

try {
    $sql = "
        SELECT
            a.*,
            o.kode_opd,
            o.nama_opd,
            o.singkatan AS opd_singkatan,
            o.kontak_pic AS opd_kontak
        FROM aplikasi a
        INNER JOIN opd o ON o.id = a.opd_id
        {$whereSql}
        ORDER BY
            FIELD(a.status_kesehatan, 'Anomali', 'Offline', 'SSL Kritis', 'Online', 'Dikecualikan'),
            a.id DESC
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    $rows = $stmt->fetchAll();

    foreach ($rows as &$row) {
        $row['id'] = (int) $row['id'];
        $row['opd_id'] = (int) $row['opd_id'];
        $row['latensi_ms'] = (int) $row['latensi_ms'];
        $row['ssl_sisa_hari'] = $row['ssl_sisa_hari'] !== null ? (int) $row['ssl_sisa_hari'] : null;
        $row['user_agent_diff'] = (int) ($row['user_agent_diff'] ?? 0);
        $row['scannable'] = is_app_scannable($row);
    }
    unset($row);

    send_json([
        'success' => true,
        'data'    => $rows,
        'total'   => count($rows),
    ]);
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Gagal memuat katalog aplikasi.',
        'error'   => $e->getMessage(),
    ], 500);
}
