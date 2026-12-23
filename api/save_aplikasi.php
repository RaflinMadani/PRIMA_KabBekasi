<?php
/**
 * API: Tambah, Edit, & Ubah Siklus Hidup Aplikasi SPBE + Audit Log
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
if (empty($input)) {
    send_json(['success' => false, 'message' => 'Payload JSON tidak valid.'], 400);
}

$action = trim((string) ($input['action'] ?? 'save'));

// ----------------------------------------------------------------------------
// Aksi Cepat: Ubah Status Siklus Hidup (dari Modul Audit & Konsolidasi)
// ----------------------------------------------------------------------------
if ($action === 'update_siklus') {
    $id = isset($input['id']) ? (int) $input['id'] : 0;
    $statusSiklus = trim((string) ($input['status_siklus'] ?? ''));
    $allowedSiklus = ['Aktif', 'Perlu Evaluasi', 'Kaji Konsolidasi', 'Diarsipkan'];

    if ($id <= 0 || !in_array($statusSiklus, $allowedSiklus, true)) {
        send_json(['success' => false, 'message' => 'ID aplikasi atau status siklus tidak valid.'], 422);
    }

    try {
        $stmtFind = $pdo->prepare('SELECT id, opd_id, nama_aplikasi, status_siklus FROM aplikasi WHERE id = :id');
        $stmtFind->execute([':id' => $id]);
        $app = $stmtFind->fetch();

        if (!$app) {
            send_json(['success' => false, 'message' => 'Aplikasi tidak ditemukan.'], 404);
        }

        if ($user['role'] === 'operator_opd' && (int) $app['opd_id'] !== (int) $user['opd_id']) {
            send_json(['success' => false, 'message' => 'Anda tidak memiliki akses mengubah aplikasi milik OPD lain.'], 403);
        }

        $stmtUpd = $pdo->prepare('UPDATE aplikasi SET status_siklus = :status_siklus WHERE id = :id');
        $stmtUpd->execute([
            ':status_siklus' => $statusSiklus,
            ':id'            => $id,
        ]);

        record_audit_log(
            $pdo,
            $user['id'],
            'UPDATE_SIKLUS',
            'aplikasi',
            sprintf('Mengubah status siklus "%s" dari %s menjadi %s.', $app['nama_aplikasi'], $app['status_siklus'], $statusSiklus)
        );

        send_json([
            'success' => true,
            'message' => sprintf('Status siklus "%s" diperbarui menjadi %s.', $app['nama_aplikasi'], $statusSiklus),
        ]);
    } catch (Throwable $e) {
        send_json(['success' => false, 'message' => 'Gagal memperbarui status siklus.', 'error' => $e->getMessage()], 500);
    }
}

// ----------------------------------------------------------------------------
// Tambah / Edit Data Aplikasi Lengkap
// ----------------------------------------------------------------------------
$id            = isset($input['id']) && $input['id'] !== '' ? (int) $input['id'] : 0;
$opdId         = isset($input['opd_id']) ? (int) $input['opd_id'] : 0;
$namaAplikasi  = trim((string) ($input['nama_aplikasi'] ?? ''));
$urlRaw        = trim((string) ($input['url'] ?? ''));
$url           = $urlRaw !== '' ? $urlRaw : null;
$deskripsi     = trim((string) ($input['deskripsi'] ?? ''));
$kategoriSpbe  = trim((string) ($input['kategori_spbe'] ?? 'Layanan Publik'));
$kepemilikan   = trim((string) ($input['kepemilikan'] ?? 'Lokal Pemkab'));
$lingkupAkses  = trim((string) ($input['lingkup_akses'] ?? 'Publik'));
$statusSiklus  = trim((string) ($input['status_siklus'] ?? 'Aktif'));
$picNamaRaw    = trim((string) ($input['pic_nama'] ?? ''));
$picNama       = $picNamaRaw !== '' ? $picNamaRaw : null;
$picKontakRaw  = trim((string) ($input['pic_kontak'] ?? ''));
$picKontak     = $picKontakRaw !== '' ? $picKontakRaw : null;
$tahunRilis    = isset($input['tahun_rilis']) ? (int) $input['tahun_rilis'] : (int) date('Y');
$sumberKatalog = trim((string) ($input['sumber_katalog'] ?? 'Pemdigi'));
$modeSimulasi  = trim((string) ($input['mode_simulasi'] ?? 'normal'));

// Paksa OPD sesuai RBAC untuk operator_opd
if ($user['role'] === 'operator_opd') {
    $opdId = (int) $user['opd_id'];
}

$allowedKategori    = ['Layanan Publik', 'Administrasi Pemerintahan'];
$allowedKepemilikan = ['Lokal Pemkab', 'Aplikasi Pusat', 'Non-Web'];
$allowedLingkup     = ['Publik', 'Intranet', 'Desktop/Mobile'];
$allowedSiklus      = ['Aktif', 'Perlu Evaluasi', 'Kaji Konsolidasi', 'Diarsipkan'];
$allowedSumber      = ['Pemdigi', 'Inventaris Internal'];
$allowedMode        = ['normal', 'down_503', 'broken_link', 'ssl_expiring', 'ssl_expired', 'anomali_cloaking', 'anomali_defacement', 'excluded'];

$errors = [];

if ($opdId <= 0) {
    $errors[] = 'OPD pemilik wajib dipilih.';
}
if ($namaAplikasi === '' || mb_strlen($namaAplikasi, 'UTF-8') < 2) {
    $errors[] = 'Nama aplikasi minimal 2 karakter.';
}
if ($url !== null && !preg_match('/^https?:\/\/.+/i', $url)) {
    $errors[] = 'URL aplikasi harus diawali http:// atau https://.';
}
if ($deskripsi === '') {
    $errors[] = 'Deskripsi aplikasi wajib diisi.';
}
if (!in_array($kategoriSpbe, $allowedKategori, true)) {
    $errors[] = 'Kategori SPBE tidak valid.';
}
if (!in_array($kepemilikan, $allowedKepemilikan, true)) {
    $errors[] = 'Kepemilikan aplikasi tidak valid.';
}
if (!in_array($lingkupAkses, $allowedLingkup, true)) {
    $errors[] = 'Lingkup akses tidak valid.';
}
if (!in_array($statusSiklus, $allowedSiklus, true)) {
    $errors[] = 'Status siklus hidup tidak valid.';
}
if ($tahunRilis < 2000 || $tahunRilis > 2035) {
    $errors[] = 'Tahun rilis harus di antara 2000 - 2035.';
}
if (!in_array($sumberKatalog, $allowedSumber, true)) {
    $errors[] = 'Sumber katalog tidak valid.';
}
if (!in_array($modeSimulasi, $allowedMode, true)) {
    $errors[] = 'Mode simulasi tidak valid.';
}

if (!empty($errors)) {
    send_json(['success' => false, 'message' => implode(' ', $errors)], 422);
}

// Otomatis kecualikan jika bukan Web Lokal Publik
$isScannable = ($kepemilikan === 'Lokal Pemkab' && $lingkupAkses === 'Publik' && $url !== null);
if (!$isScannable) {
    $modeSimulasi = 'excluded';
}

// Tentukan status kesehatan & parameter teknis awal sesuai mode_simulasi
function derive_initial_health(string $mode): array
{
    return match ($mode) {
        'excluded' => [
            'status_kesehatan' => 'Dikecualikan',
            'http_code'        => null,
            'latensi_ms'       => 0,
            'dns_status'       => 'N/A',
            'ssl_status'       => 'N/A',
            'ssl_sisa_hari'    => null,
            'user_agent_diff'  => 0,
            'catatan_terakhir' => 'Dikecualikan dari pemindaian HTTP eksternal (Aplikasi Pusat / Non-Web / Intranet).',
        ],
        'down_503' => [
            'status_kesehatan' => 'Offline',
            'http_code'        => '503',
            'latensi_ms'       => 0,
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Valid',
            'ssl_sisa_hari'    => 90,
            'user_agent_diff'  => 0,
            'catatan_terakhir' => '[SIMULASI DOWNTIME] HTTP 503 Service Unavailable.',
        ],
        'broken_link' => [
            'status_kesehatan' => 'Offline',
            'http_code'        => '404',
            'latensi_ms'       => 165,
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Valid',
            'ssl_sisa_hari'    => 95,
            'user_agent_diff'  => 0,
            'catatan_terakhir' => '[SIMULASI BROKEN LINK] Endpoint mengembalikan HTTP 404 Not Found.',
        ],
        'ssl_expiring' => [
            'status_kesehatan' => 'SSL Kritis',
            'http_code'        => '200',
            'latensi_ms'       => 210,
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Hampir Habis',
            'ssl_sisa_hari'    => 9,
            'user_agent_diff'  => 0,
            'catatan_terakhir' => '[SIMULASI SSL EXPIRING] Sertifikat SSL/TLS akan kedaluwarsa dalam 9 hari.',
        ],
        'ssl_expired' => [
            'status_kesehatan' => 'SSL Kritis',
            'http_code'        => '200',
            'latensi_ms'       => 235,
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Kedaluwarsa',
            'ssl_sisa_hari'    => -10,
            'user_agent_diff'  => 0,
            'catatan_terakhir' => '[SIMULASI SSL EXPIRED] Sertifikat SSL/TLS telah kedaluwarsa 10 hari lalu.',
        ],
        'anomali_cloaking' => [
            'status_kesehatan' => 'Anomali',
            'http_code'        => '200',
            'latensi_ms'       => 360,
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Valid',
            'ssl_sisa_hari'    => 85,
            'user_agent_diff'  => 1,
            'catatan_terakhir' => '[SIMULASI ANOMALI CLOAKING] Respons Chrome berbeda dengan Googlebot (indikasi SEO poisoning).',
        ],
        'anomali_defacement' => [
            'status_kesehatan' => 'Anomali',
            'http_code'        => '200',
            'latensi_ms'       => 395,
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Valid',
            'ssl_sisa_hari'    => 70,
            'user_agent_diff'  => 1,
            'catatan_terakhir' => '[SIMULASI ANOMALI DEFACEMENT] Perubahan hash DOM & skrip redirect eksternal mencurigakan.',
        ],
        default => [
            'status_kesehatan' => 'Online',
            'http_code'        => '200',
            'latensi_ms'       => random_int(120, 260),
            'dns_status'       => 'Valid',
            'ssl_status'       => 'Valid',
            'ssl_sisa_hari'    => random_int(60, 180),
            'user_agent_diff'  => 0,
            'catatan_terakhir' => 'HTTP 200 OK. DNS valid, SSL aktif, respons normal.',
        ],
    };
}

try {
    $stmtOpd = $pdo->prepare('SELECT id FROM opd WHERE id = :id');
    $stmtOpd->execute([':id' => $opdId]);
    if (!$stmtOpd->fetch()) {
        send_json(['success' => false, 'message' => 'OPD yang dipilih tidak ditemukan.'], 422);
    }

    if ($id > 0) {
        $stmtCheck = $pdo->prepare('SELECT id, opd_id, nama_aplikasi, mode_simulasi FROM aplikasi WHERE id = :id');
        $stmtCheck->execute([':id' => $id]);
        $existing = $stmtCheck->fetch();

        if (!$existing) {
            send_json(['success' => false, 'message' => 'Data aplikasi tidak ditemukan.'], 404);
        }

        if ($user['role'] === 'operator_opd' && (int) $existing['opd_id'] !== (int) $user['opd_id']) {
            send_json(['success' => false, 'message' => 'Akses ditolak. Anda hanya dapat mengubah aplikasi milik OPD Anda.'], 403);
        }

        // Jika mode simulasi berubah atau berubah ke/dari excluded, sinkronkan status kesehatan
        $modeChanged = ((string) $existing['mode_simulasi'] !== $modeSimulasi);

        if ($modeChanged) {
            $health = derive_initial_health($modeSimulasi);
            $stmtUpd = $pdo->prepare('
                UPDATE aplikasi
                SET opd_id = :opd_id,
                    nama_aplikasi = :nama_aplikasi,
                    url = :url,
                    deskripsi = :deskripsi,
                    kategori_spbe = :kategori_spbe,
                    kepemilikan = :kepemilikan,
                    lingkup_akses = :lingkup_akses,
                    status_siklus = :status_siklus,
                    pic_nama = :pic_nama,
                    pic_kontak = :pic_kontak,
                    tahun_rilis = :tahun_rilis,
                    sumber_katalog = :sumber_katalog,
                    mode_simulasi = :mode_simulasi,
                    status_kesehatan = :status_kesehatan,
                    http_code = :http_code,
                    latensi_ms = :latensi_ms,
                    dns_status = :dns_status,
                    ssl_status = :ssl_status,
                    ssl_sisa_hari = :ssl_sisa_hari,
                    user_agent_diff = :user_agent_diff,
                    catatan_terakhir = :catatan_terakhir
                WHERE id = :id
            ');
            $stmtUpd->execute([
                ':opd_id'           => $opdId,
                ':nama_aplikasi'    => $namaAplikasi,
                ':url'              => $url,
                ':deskripsi'        => $deskripsi,
                ':kategori_spbe'    => $kategoriSpbe,
                ':kepemilikan'      => $kepemilikan,
                ':lingkup_akses'    => $lingkupAkses,
                ':status_siklus'    => $statusSiklus,
                ':pic_nama'         => $picNama,
                ':pic_kontak'       => $picKontak,
                ':tahun_rilis'      => $tahunRilis,
                ':sumber_katalog'   => $sumberKatalog,
                ':mode_simulasi'    => $modeSimulasi,
                ':status_kesehatan' => $health['status_kesehatan'],
                ':http_code'        => $health['http_code'],
                ':latensi_ms'       => $health['latensi_ms'],
                ':dns_status'       => $health['dns_status'],
                ':ssl_status'       => $health['ssl_status'],
                ':ssl_sisa_hari'    => $health['ssl_sisa_hari'],
                ':user_agent_diff'  => $health['user_agent_diff'],
                ':catatan_terakhir' => $health['catatan_terakhir'],
                ':id'               => $id,
            ]);
        } else {
            $stmtUpd = $pdo->prepare('
                UPDATE aplikasi
                SET opd_id = :opd_id,
                    nama_aplikasi = :nama_aplikasi,
                    url = :url,
                    deskripsi = :deskripsi,
                    kategori_spbe = :kategori_spbe,
                    kepemilikan = :kepemilikan,
                    lingkup_akses = :lingkup_akses,
                    status_siklus = :status_siklus,
                    pic_nama = :pic_nama,
                    pic_kontak = :pic_kontak,
                    tahun_rilis = :tahun_rilis,
                    sumber_katalog = :sumber_katalog,
                    mode_simulasi = :mode_simulasi
                WHERE id = :id
            ');
            $stmtUpd->execute([
                ':opd_id'         => $opdId,
                ':nama_aplikasi'  => $namaAplikasi,
                ':url'            => $url,
                ':deskripsi'      => $deskripsi,
                ':kategori_spbe'  => $kategoriSpbe,
                ':kepemilikan'    => $kepemilikan,
                ':lingkup_akses'  => $lingkupAkses,
                ':status_siklus'  => $statusSiklus,
                ':pic_nama'       => $picNama,
                ':pic_kontak'     => $picKontak,
                ':tahun_rilis'    => $tahunRilis,
                ':sumber_katalog' => $sumberKatalog,
                ':mode_simulasi'  => $modeSimulasi,
                ':id'             => $id,
            ]);
        }

        record_audit_log(
            $pdo,
            $user['id'],
            'EDIT_APLIKASI',
            'aplikasi',
            sprintf('Memperbarui data inventaris aplikasi "%s" (ID #%d).', $namaAplikasi, $id)
        );

        send_json([
            'success' => true,
            'message' => 'Data aplikasi berhasil diperbarui.',
            'id'      => $id,
        ]);
    } else {
        $health = derive_initial_health($modeSimulasi);
        $now = $isScannable ? date('Y-m-d H:i:s') : null;

        $stmtIns = $pdo->prepare('
            INSERT INTO aplikasi (
                opd_id, nama_aplikasi, url, deskripsi, kategori_spbe, kepemilikan,
                lingkup_akses, status_siklus, pic_nama, pic_kontak, tahun_rilis, sumber_katalog,
                status_kesehatan, http_code, latensi_ms, dns_status, ssl_status, ssl_sisa_hari,
                user_agent_diff, catatan_terakhir, mode_simulasi, terakhir_dicek
            ) VALUES (
                :opd_id, :nama_aplikasi, :url, :deskripsi, :kategori_spbe, :kepemilikan,
                :lingkup_akses, :status_siklus, :pic_nama, :pic_kontak, :tahun_rilis, :sumber_katalog,
                :status_kesehatan, :http_code, :latensi_ms, :dns_status, :ssl_status, :ssl_sisa_hari,
                :user_agent_diff, :catatan_terakhir, :mode_simulasi, :terakhir_dicek
            )
        ');
        $stmtIns->execute([
            ':opd_id'           => $opdId,
            ':nama_aplikasi'    => $namaAplikasi,
            ':url'              => $url,
            ':deskripsi'        => $deskripsi,
            ':kategori_spbe'    => $kategoriSpbe,
            ':kepemilikan'      => $kepemilikan,
            ':lingkup_akses'    => $lingkupAkses,
            ':status_siklus'    => $statusSiklus,
            ':pic_nama'         => $picNama,
            ':pic_kontak'       => $picKontak,
            ':tahun_rilis'      => $tahunRilis,
            ':sumber_katalog'   => $sumberKatalog,
            ':status_kesehatan' => $health['status_kesehatan'],
            ':http_code'        => $health['http_code'],
            ':latensi_ms'       => $health['latensi_ms'],
            ':dns_status'       => $health['dns_status'],
            ':ssl_status'       => $health['ssl_status'],
            ':ssl_sisa_hari'    => $health['ssl_sisa_hari'],
            ':user_agent_diff'  => $health['user_agent_diff'],
            ':catatan_terakhir' => $health['catatan_terakhir'],
            ':mode_simulasi'    => $modeSimulasi,
            ':terakhir_dicek'   => $now,
        ]);

        $newId = (int) $pdo->lastInsertId();

        if ($isScannable && $now !== null) {
            $stmtLog = $pdo->prepare('
                INSERT INTO log_pemantauan (
                    aplikasi_id, waktu_cek, status_hasil, http_code, latensi_ms,
                    dns_status, ssl_sisa_hari, user_agent_diff, catatan_teknis, dipicu_oleh
                ) VALUES (
                    :aplikasi_id, :waktu_cek, :status_hasil, :http_code, :latensi_ms,
                    :dns_status, :ssl_sisa_hari, :user_agent_diff, :catatan_teknis, :dipicu_oleh
                )
            ');
            $stmtLog->execute([
                ':aplikasi_id'     => $newId,
                ':waktu_cek'       => $now,
                ':status_hasil'    => $health['status_kesehatan'],
                ':http_code'       => $health['http_code'],
                ':latensi_ms'      => $health['latensi_ms'],
                ':dns_status'      => $health['dns_status'],
                ':ssl_sisa_hari'   => $health['ssl_sisa_hari'],
                ':user_agent_diff' => $health['user_agent_diff'],
                ':catatan_teknis'  => 'Registrasi inventaris baru: ' . $health['catatan_terakhir'],
                ':dipicu_oleh'     => $user['nama_lengkap'],
            ]);
        }

        record_audit_log(
            $pdo,
            $user['id'],
            'TAMBAH_APLIKASI',
            'aplikasi',
            sprintf('Menambahkan aplikasi baru "%s" (%s / %s).', $namaAplikasi, $kepemilikan, $sumberKatalog)
        );

        send_json([
            'success' => true,
            'message' => 'Aplikasi baru berhasil ditambahkan ke katalog AppPulse.',
            'id'      => $newId,
        ], 201);
    }
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Terjadi kesalahan saat menyimpan data aplikasi.',
        'error'   => $e->getMessage(),
    ], 500);
}
