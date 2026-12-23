<?php
/**
 * Ekspor Katalog Inventaris SPBE Lengkap ke Format CSV (UTF-8 BOM, rapi di Excel)
 * AppPulse — Diskominfosantik Kabupaten Bekasi
 */

declare(strict_types=1);

require_once __DIR__ . '/config/database.php';

$user = require_login();
$filterOpdId = ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) ? (int) $user['opd_id'] : null;

$sql = '
    SELECT
        a.*,
        o.kode_opd,
        o.singkatan AS opd_singkatan,
        o.nama_opd
    FROM aplikasi a
    INNER JOIN opd o ON o.id = a.opd_id
';
$params = [];
if ($filterOpdId !== null) {
    $sql .= ' WHERE a.opd_id = :opd_id ';
    $params[':opd_id'] = $filterOpdId;
}
$sql .= ' ORDER BY o.singkatan ASC, a.nama_aplikasi ASC';

$stmt = $pdo->prepare($sql);
$stmt->execute($params);
$rows = $stmt->fetchAll();

record_audit_log(
    $pdo,
    $user['id'],
    'EXPORT_CSV',
    'aplikasi',
    sprintf('Mengunduh ekspor CSV katalog SPBE (%d baris aplikasi).', count($rows))
);

$filename = 'apppulse_katalog_spbe_bekasi_' . date('Ymd_His') . '.csv';

header('Content-Type: text/csv; charset=utf-8');
header('Content-Disposition: attachment; filename="' . $filename . '"');
header('Pragma: no-cache');
header('Expires: 0');

$output = fopen('php://output', 'w');
if ($output === false) {
    exit;
}

// UTF-8 BOM agar Excel langsung membaca karakter Indonesia dengan rapi
fwrite($output, "\xEF\xBB\xBF");

fputcsv($output, [
    'No',
    'Nama Aplikasi',
    'URL',
    'Kode OPD',
    'OPD (Singkatan)',
    'Nama OPD Lengkap',
    'Kategori SPBE',
    'Kepemilikan',
    'Lingkup Akses',
    'Status Siklus Hidup',
    'Sumber Katalog',
    'Tahun Rilis',
    'Nama PIC',
    'Kontak PIC',
    'Status Kesehatan',
    'HTTP Code',
    'Latensi (ms)',
    'Status DNS',
    'Status SSL',
    'Sisa Hari SSL',
    'Indikasi Cloaking (UA Diff)',
    'Terakhir Dicek',
    'Catatan Teknis Terakhir',
    'Deskripsi',
]);

$no = 1;
foreach ($rows as $row) {
    fputcsv($output, [
        $no++,
        $row['nama_aplikasi'],
        $row['url'] ?: '-',
        $row['kode_opd'],
        $row['opd_singkatan'],
        $row['nama_opd'],
        $row['kategori_spbe'],
        $row['kepemilikan'],
        $row['lingkup_akses'],
        $row['status_siklus'],
        $row['sumber_katalog'],
        $row['tahun_rilis'],
        $row['pic_nama'] ?: '-',
        $row['pic_kontak'] ?: '-',
        $row['status_kesehatan'],
        $row['http_code'] ?: '-',
        $row['latensi_ms'],
        $row['dns_status'],
        $row['ssl_status'],
        $row['ssl_sisa_hari'] !== null ? $row['ssl_sisa_hari'] : '-',
        !empty($row['user_agent_diff']) ? 'Ya (Berbeda)' : 'Tidak',
        $row['terakhir_dicek'] ?: '-',
        $row['catatan_terakhir'] ?: '-',
        $row['deskripsi'],
    ]);
}

fclose($output);
exit;
