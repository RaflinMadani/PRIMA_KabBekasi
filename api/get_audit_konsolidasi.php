<?php
/**
 * API: Audit Kualitas Data, Deteksi Duplikasi, Kebersihan Metadata,
 * & Analisis Kemiripan Teks (Cosine/Jaccard) langsung dari database.
 * Method: GET
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/governance.php';

$user = require_api_auth();
$filterOpdId = ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) ? (int) $user['opd_id'] : null;

$minSim = isset($_GET['min_similarity']) ? (float) $_GET['min_similarity'] : 35.0;
$minSim = max(15.0, min(95.0, $minSim));

try {
    $sql = '
        SELECT
            a.*,
            o.kode_opd,
            o.nama_opd,
            o.singkatan AS opd_singkatan
        FROM aplikasi a
        INNER JOIN opd o ON o.id = a.opd_id
        ORDER BY a.id ASC
    ';
    $allApps = $pdo->query($sql)->fetchAll();

    $audit = run_governance_audit($allApps, $filterOpdId, $minSim);

    send_json([
        'success'          => true,
        'min_similarity'   => $minSim,
        'quality_score'    => $audit['quality_score'],
        'clean_count'      => $audit['clean_count'],
        'total_evaluated'  => $audit['total_evaluated'],
        'summary'          => $audit['summary'],
        'duplicates'       => $audit['duplicates'],
        'metadata_issues'  => $audit['metadata_issues'],
        'similarity_pairs' => $audit['similarity_pairs'],
    ]);
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Gagal menjalankan analisis audit & konsolidasi.',
        'error'   => $e->getMessage(),
    ], 500);
}
