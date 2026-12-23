<?php
/**
 * API: Mesin Simulasi Pemindaian Multi-Lapis (HTTP, DNS, SSL, & Cloaking Chrome vs Googlebot)
 * Method: POST (application/json)
 *
 * Catatan Keamanan: Berjalan 100% dalam Mode Simulasi Aman (standalone) tanpa mengirim
 * traffic/request langsung ke server production bekasikab.go.id.
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$user = require_api_auth(['admin_kominfo', 'tim_csirt', 'operator_opd']);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    send_json(['success' => false, 'message' => 'Metode request tidak diizinkan.'], 405);
}

$input = get_json_input();
$id = isset($input['id']) ? (int) $input['id'] : 0;
$isBatch = !empty($input['batch']);

if ($id <= 0) {
    send_json(['success' => false, 'message' => 'ID aplikasi tidak valid.'], 400);
}

try {
    $stmt = $pdo->prepare('
        SELECT a.*, o.singkatan AS opd_singkatan
        FROM aplikasi a
        INNER JOIN opd o ON o.id = a.opd_id
        WHERE a.id = :id
    ');
    $stmt->execute([':id' => $id]);
    $app = $stmt->fetch();

    if (!$app) {
        send_json(['success' => false, 'message' => 'Aplikasi tidak ditemukan.'], 404);
    }

    if ($user['role'] === 'operator_opd' && (int) $app['opd_id'] !== (int) $user['opd_id']) {
        send_json(['success' => false, 'message' => 'Akses ditolak. Anda hanya dapat memindai aplikasi milik OPD Anda.'], 403);
    }

    if (!is_app_scannable($app)) {
        send_json([
            'success' => false,
            'message' => 'Aplikasi ini dikecualikan dari HTTP scan eksternal (Aplikasi Pusat / Non-Web / Intranet).',
        ], 422);
    }

    $mode = (string) ($app['mode_simulasi'] ?? 'normal');
    $now = date('Y-m-d H:i:s');

    $statusHasil   = 'Online';
    $httpCode      = '200';
    $latensiMs     = 0;
    $dnsStatus     = 'Valid';
    $sslStatus     = 'Valid';
    $sslSisaHari   = null;
    $userAgentDiff = 0;
    $catatanTeknis = '';

    switch ($mode) {
        case 'down_503':
            $statusHasil = 'Offline';
            $httpCode = '503';
            $latensiMs = 0;
            $dnsStatus = 'Valid';
            $sslStatus = 'Valid';
            $sslSisaHari = $app['ssl_sisa_hari'] !== null ? (int) $app['ssl_sisa_hari'] : 75;
            $userAgentDiff = 0;
            $catatanTeknis = '[SIMULASI DOWNTIME] HTTP 503 Service Unavailable. DNS teresolusi (Valid), namun upstream web server tidak merespons permintaan koneksi.';
            break;

        case 'broken_link':
            $statusHasil = 'Offline';
            $httpCode = '404';
            $latensiMs = random_int(115, 225);
            $dnsStatus = 'Valid';
            $sslStatus = 'Valid';
            $sslSisaHari = $app['ssl_sisa_hari'] !== null ? (int) $app['ssl_sisa_hari'] : 110;
            $userAgentDiff = 0;
            $catatanTeknis = sprintf(
                '[SIMULASI BROKEN LINK] HTTP 404 Not Found (%d ms). Tautan layanan utama / endpoint pada katalog Pemdigi tidak ditemukan di server.',
                $latensiMs
            );
            break;

        case 'ssl_expiring':
            $statusHasil = 'SSL Kritis';
            $httpCode = '200';
            $latensiMs = random_int(160, 275);
            $dnsStatus = 'Valid';
            $sslStatus = 'Hampir Habis';
            $sslSisaHari = random_int(5, 11);
            $userAgentDiff = 0;
            $catatanTeknis = sprintf(
                '[SIMULASI SSL EXPIRING] HTTP 200 OK (%d ms), DNS Valid, namun masa berlaku sertifikat SSL/TLS tersisa %d hari. Disarankan eskalasi perpanjangan ke PIC OPD/BABA.',
                $latensiMs,
                $sslSisaHari
            );
            break;

        case 'ssl_expired':
            $statusHasil = 'SSL Kritis';
            $httpCode = '200';
            $latensiMs = random_int(180, 295);
            $dnsStatus = 'Valid';
            $sslStatus = 'Kedaluwarsa';
            $sslSisaHari = -random_int(7, 19);
            $userAgentDiff = 0;
            $catatanTeknis = sprintf(
                '[SIMULASI SSL EXPIRED] Sertifikat SSL/TLS telah kedaluwarsa %d hari lalu (NET::ERR_CERT_DATE_INVALID). Pengunjung publik menerima peringatan keamanan browser.',
                abs($sslSisaHari)
            );
            break;

        case 'anomali_cloaking':
            $statusHasil = 'Anomali';
            $httpCode = '200';
            $latensiMs = random_int(290, 445);
            $dnsStatus = 'Valid';
            $sslStatus = 'Valid';
            $sslSisaHari = $app['ssl_sisa_hari'] !== null ? (int) $app['ssl_sisa_hari'] : 95;
            $userAgentDiff = 1;
            $catatanTeknis = sprintf(
                '[SIMULASI ANOMALI CLOAKING] HTTP 200 OK (%d ms), User-Agent Diff = TERDETEKSI! Chrome Desktop menampilkan konten dinas normal, sedangkan Googlebot menerima sisipan SEO poisoning ("slot gacor maxwin resmi 2026"). Segera eskalasi ke BEKASIKAB-CSIRT.',
                $latensiMs
            );
            break;

        case 'anomali_defacement':
            $statusHasil = 'Anomali';
            $httpCode = '200';
            $latensiMs = random_int(315, 495);
            $dnsStatus = 'Valid';
            $sslStatus = 'Valid';
            $sslSisaHari = $app['ssl_sisa_hari'] !== null ? (int) $app['ssl_sisa_hari'] : 60;
            $userAgentDiff = 1;
            $catatanTeknis = sprintf(
                '[SIMULASI ANOMALI DEFACEMENT] HTTP 200 OK (%d ms). Terdeteksi perubahan tak sah pada <title>/hash DOM halaman serta injeksi skrip "echo @file_get_contents(...)" & redirect eksternal. Segera isolasi dan eskalasi ke BEKASIKAB-CSIRT.',
                $latensiMs
            );
            break;

        case 'normal':
        default:
            $statusHasil = 'Online';
            $httpCode = '200';
            $latensiMs = random_int(96, 285);
            $dnsStatus = 'Valid';
            $sslStatus = 'Valid';
            $sslSisaHari = $app['ssl_sisa_hari'] !== null && (int) $app['ssl_sisa_hari'] > 20
                ? (int) $app['ssl_sisa_hari']
                : random_int(65, 195);
            $userAgentDiff = 0;
            $catatanTeknis = sprintf(
                'HTTP 200 OK (%d ms). DNS Valid, SSL aktif (%d hari), perbandingan respons Chrome vs Googlebot identik (bersih).',
                $latensiMs,
                $sslSisaHari
            );
            break;
    }

    $pdo->beginTransaction();

    $stmtUpd = $pdo->prepare('
        UPDATE aplikasi
        SET status_kesehatan = :status_kesehatan,
            http_code = :http_code,
            latensi_ms = :latensi_ms,
            dns_status = :dns_status,
            ssl_status = :ssl_status,
            ssl_sisa_hari = :ssl_sisa_hari,
            user_agent_diff = :user_agent_diff,
            catatan_terakhir = :catatan_terakhir,
            terakhir_dicek = :terakhir_dicek
        WHERE id = :id
    ');
    $stmtUpd->execute([
        ':status_kesehatan' => $statusHasil,
        ':http_code'        => $httpCode,
        ':latensi_ms'       => $latensiMs,
        ':dns_status'       => $dnsStatus,
        ':ssl_status'       => $sslStatus,
        ':ssl_sisa_hari'    => $sslSisaHari,
        ':user_agent_diff'  => $userAgentDiff,
        ':catatan_terakhir' => $catatanTeknis,
        ':terakhir_dicek'   => $now,
        ':id'               => $id,
    ]);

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
        ':aplikasi_id'     => $id,
        ':waktu_cek'       => $now,
        ':status_hasil'    => $statusHasil,
        ':http_code'       => $httpCode,
        ':latensi_ms'      => $latensiMs,
        ':dns_status'      => $dnsStatus,
        ':ssl_sisa_hari'   => $sslSisaHari,
        ':user_agent_diff' => $userAgentDiff,
        ':catatan_teknis'  => $catatanTeknis,
        ':dipicu_oleh'     => $user['nama_lengkap'],
    ]);

    $logId = (int) $pdo->lastInsertId();
    $pdo->commit();

    if (!$isBatch) {
        record_audit_log(
            $pdo,
            $user['id'],
            'RUN_SCAN',
            'log_pemantauan',
            sprintf('Memindai "%s" (%s) -> hasil: %s (HTTP %s, %d ms).', $app['nama_aplikasi'], $app['opd_singkatan'], $statusHasil, $httpCode, $latensiMs)
        );
    }

    send_json([
        'success' => true,
        'message' => sprintf('Pemindaian %s selesai: %s (HTTP %s).', $app['nama_aplikasi'], $statusHasil, $httpCode),
        'result'  => [
            'id'               => $id,
            'nama_aplikasi'    => (string) $app['nama_aplikasi'],
            'status_kesehatan' => $statusHasil,
            'http_code'        => $httpCode,
            'latensi_ms'       => $latensiMs,
            'dns_status'       => $dnsStatus,
            'ssl_status'       => $sslStatus,
            'ssl_sisa_hari'    => $sslSisaHari,
            'user_agent_diff'  => $userAgentDiff,
            'catatan_terakhir' => $catatanTeknis,
            'terakhir_dicek'   => $now,
            'log_id'           => $logId,
        ],
    ]);
} catch (Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    send_json([
        'success' => false,
        'message' => 'Gagal menjalankan simulasi pemindaian status.',
        'error'   => $e->getMessage(),
    ], 500);
}
