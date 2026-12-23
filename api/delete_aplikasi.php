<?php
/**
 * API: Menghapus Aplikasi SPBE dari katalog + mencatat Audit Trail
 * Method: POST (application/json)
 * RBAC: admin_kominfo (semua OPD), operator_opd (hanya OPD miliknya)
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$user = require_api_auth(['admin_kominfo', 'operator_opd']);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    send_json(['success' => false, 'message' => 'Metode request tidak diizinkan.'], 405);
}

$input = get_json_input();
$id = isset($input['id']) ? (int) $input['id'] : 0;

if ($id <= 0) {
    send_json(['success' => false, 'message' => 'ID aplikasi tidak valid.'], 400);
}

try {
    $stmtFind = $pdo->prepare('SELECT id, opd_id, nama_aplikasi FROM aplikasi WHERE id = :id');
    $stmtFind->execute([':id' => $id]);
    $app = $stmtFind->fetch();

    if (!$app) {
        send_json(['success' => false, 'message' => 'Aplikasi tidak ditemukan.'], 404);
    }

    if ($user['role'] === 'operator_opd' && (int) $app['opd_id'] !== (int) $user['opd_id']) {
        send_json(['success' => false, 'message' => 'Akses ditolak. Anda hanya dapat menghapus aplikasi milik OPD Anda.'], 403);
    }

    $stmtDel = $pdo->prepare('DELETE FROM aplikasi WHERE id = :id');
    $stmtDel->execute([':id' => $id]);

    record_audit_log(
        $pdo,
        $user['id'],
        'HAPUS_APLIKASI',
        'aplikasi',
        sprintf('Menghapus aplikasi "%s" (ID #%d) beserta log & tiket terkait.', $app['nama_aplikasi'], $id)
    );

    send_json([
        'success' => true,
        'message' => 'Aplikasi "' . $app['nama_aplikasi'] . '" berhasil dihapus dari katalog.',
    ]);
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Gagal menghapus aplikasi.',
        'error'   => $e->getMessage(),
    ], 500);
}
