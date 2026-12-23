<?php
/**
 * API: Executive Dashboard — KPI, Skor Kualitas Data, Grafik Chart.js, & Early Warning
 * Method: GET
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';
require_once __DIR__ . '/../includes/governance.php';

$user = require_api_auth();
$filterOpdId = ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) ? (int) $user['opd_id'] : null;

try {
    // Ambil seluruh aplikasi untuk kalkulasi audit lintas-katalog secara akurat
    $sqlAllApps = '
        SELECT
            a.*,
            o.kode_opd,
            o.nama_opd,
            o.singkatan AS opd_singkatan,
            o.kontak_pic AS opd_kontak
        FROM aplikasi a
        INNER JOIN opd o ON o.id = a.opd_id
        ORDER BY a.id DESC
    ';
    $allApps = $pdo->query($sqlAllApps)->fetchAll();

    // Jalankan mesin audit kualitas data dinamis
    $audit = run_governance_audit($allApps, $filterOpdId, 35.0);

    // Filter data sesuai RBAC
    $scopedApps = $filterOpdId !== null
        ? array_values(array_filter($allApps, static fn(array $a): bool => (int) $a['opd_id'] === $filterOpdId))
        : $allApps;

    // Daftar OPD sesuai RBAC
    if ($filterOpdId !== null) {
        $stmtOpd = $pdo->prepare('SELECT id, kode_opd, nama_opd, singkatan, kontak_pic FROM opd WHERE id = :id ORDER BY singkatan ASC');
        $stmtOpd->execute([':id' => $filterOpdId]);
        $opdList = $stmtOpd->fetchAll();
    } else {
        $opdList = $pdo->query('SELECT id, kode_opd, nama_opd, singkatan, kontak_pic FROM opd ORDER BY singkatan ASC')->fetchAll();
    }

    // Hitung KPI & komposisi
    $kpi = [
        'total_aset'       => count($scopedApps),
        'total_lokal'      => 0,
        'total_pusat'      => 0,
        'total_non_web'    => 0,
        'total_dipantau'   => 0,
        'online'           => 0,
        'offline'          => 0,
        'ssl_kritis'       => 0,
        'gangguan_dan_ssl' => 0,
        'anomali'          => 0,
        'dikecualikan'     => 0,
        'quality_score'    => $audit['quality_score'],
        'clean_count'      => $audit['clean_count'],
        'open_tickets'     => 0,
    ];

    $chartKepemilikan = [
        'web_lokal_dipantau' => 0,
        'lokal_intranet'     => 0,
        'aplikasi_pusat'     => 0,
        'non_web'            => 0,
    ];

    $earlyWarning = [];

    foreach ($scopedApps as $app) {
        $kepemilikan = (string) $app['kepemilikan'];
        $lingkup = (string) $app['lingkup_akses'];
        $status = (string) $app['status_kesehatan'];
        $sslDays = $app['ssl_sisa_hari'] !== null ? (int) $app['ssl_sisa_hari'] : null;

        if ($kepemilikan === 'Lokal Pemkab') {
            $kpi['total_lokal']++;
            if ($lingkup === 'Publik' && trim((string) ($app['url'] ?? '')) !== '') {
                $kpi['total_dipantau']++;
                $chartKepemilikan['web_lokal_dipantau']++;
            } else {
                $chartKepemilikan['lokal_intranet']++;
            }
        } elseif ($kepemilikan === 'Aplikasi Pusat') {
            $kpi['total_pusat']++;
            $chartKepemilikan['aplikasi_pusat']++;
        } else {
            $kpi['total_non_web']++;
            $chartKepemilikan['non_web']++;
        }

        if ($status === 'Online') {
            $kpi['online']++;
        } elseif ($status === 'Offline') {
            $kpi['offline']++;
        } elseif ($status === 'SSL Kritis') {
            $kpi['ssl_kritis']++;
        } elseif ($status === 'Anomali') {
            $kpi['anomali']++;
        } else {
            $kpi['dikecualikan']++;
        }

        $isWarning = in_array($status, ['Anomali', 'Offline', 'SSL Kritis'], true)
            || ($status !== 'Dikecualikan' && $sslDays !== null && $sslDays < 14);

        if ($isWarning) {
            $earlyWarning[] = [
                'id'               => (int) $app['id'],
                'nama_aplikasi'    => (string) $app['nama_aplikasi'],
                'url'              => $app['url'],
                'opd_id'           => (int) $app['opd_id'],
                'opd_singkatan'    => (string) $app['opd_singkatan'],
                'status_kesehatan' => $status,
                'http_code'        => $app['http_code'],
                'ssl_status'       => (string) $app['ssl_status'],
                'ssl_sisa_hari'    => $sslDays,
                'user_agent_diff'  => (int) ($app['user_agent_diff'] ?? 0),
                'catatan_terakhir' => (string) ($app['catatan_terakhir'] ?? ''),
                'terakhir_dicek'   => $app['terakhir_dicek'],
            ];
        }
    }

    $kpi['gangguan_dan_ssl'] = $kpi['offline'] + $kpi['ssl_kritis'];

    // Prioritaskan Anomali -> Offline -> SSL Kritis
    usort($earlyWarning, static function (array $a, array $b): int {
        $prio = ['Anomali' => 1, 'Offline' => 2, 'SSL Kritis' => 3];
        $pa = $prio[$a['status_kesehatan']] ?? 4;
        $pb = $prio[$b['status_kesehatan']] ?? 4;
        if ($pa !== $pb) {
            return $pa <=> $pb;
        }
        return strcmp((string) ($b['terakhir_dicek'] ?? ''), (string) ($a['terakhir_dicek'] ?? ''));
    });

    // Hitung tiket terbuka/ditindaklanjuti
    if ($filterOpdId !== null) {
        $stmtTicket = $pdo->prepare('
            SELECT COUNT(*)
            FROM tiket_insiden t
            INNER JOIN aplikasi a ON a.id = t.aplikasi_id
            WHERE a.opd_id = :opd_id AND t.status_tiket IN ("Terbuka", "Ditindaklanjuti")
        ');
        $stmtTicket->execute([':opd_id' => $filterOpdId]);
        $kpi['open_tickets'] = (int) $stmtTicket->fetchColumn();
    } else {
        $kpi['open_tickets'] = (int) $pdo->query('SELECT COUNT(*) FROM tiket_insiden WHERE status_tiket IN ("Terbuka", "Ditindaklanjuti")')->fetchColumn();
    }

    // Grafik Batang: Distribusi Status Kesehatan per OPD
    $sqlChartOpd = '
        SELECT
            o.id AS opd_id,
            o.singkatan,
            o.nama_opd,
            COUNT(a.id) AS total,
            SUM(CASE WHEN a.status_kesehatan = "Online" THEN 1 ELSE 0 END) AS online_count,
            SUM(CASE WHEN a.status_kesehatan = "Offline" THEN 1 ELSE 0 END) AS offline_count,
            SUM(CASE WHEN a.status_kesehatan = "SSL Kritis" THEN 1 ELSE 0 END) AS ssl_kritis_count,
            SUM(CASE WHEN a.status_kesehatan = "Anomali" THEN 1 ELSE 0 END) AS anomali_count,
            SUM(CASE WHEN a.status_kesehatan = "Dikecualikan" THEN 1 ELSE 0 END) AS dikecualikan_count
        FROM opd o
        LEFT JOIN aplikasi a ON a.opd_id = o.id
    ';
    if ($filterOpdId !== null) {
        $sqlChartOpd .= ' WHERE o.id = :opd_id ';
    }
    $sqlChartOpd .= ' GROUP BY o.id, o.singkatan, o.nama_opd ORDER BY total DESC, o.singkatan ASC';

    $stmtChart = $pdo->prepare($sqlChartOpd);
    if ($filterOpdId !== null) {
        $stmtChart->execute([':opd_id' => $filterOpdId]);
    } else {
        $stmtChart->execute();
    }
    $chartOpd = $stmtChart->fetchAll();

    send_json([
        'success' => true,
        'user'    => array_merge($user, ['role_label' => role_label($user['role'])]),
        'kpi'     => $kpi,
        'chart_opd'         => $chartOpd,
        'chart_kepemilikan' => $chartKepemilikan,
        'early_warning'     => $earlyWarning,
        'audit_summary'     => $audit['summary'],
        'opd_list'          => $opdList,
        'server_time'       => date('Y-m-d H:i:s'),
    ]);
} catch (Throwable $e) {
    send_json([
        'success' => false,
        'message' => 'Gagal memuat data dashboard.',
        'error'   => $e->getMessage(),
    ], 500);
}
