<?php
/**
 * API: Manajemen Tiket Insiden & Eskalasi (BEKASIKAB-CSIRT / PIC OPD / Admin Pemdigi)
 * Methods: GET (daftar tiket), POST (buat tiket / atau aksi update), PUT (update progres tiket)
 */

declare(strict_types=1);

require_once __DIR__ . '/../config/database.php';

$user = require_api_auth(['admin_kominfo', 'tim_csirt', 'operator_opd']);
$method = strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET'));

$allowedJenis    = ['Downtime', 'SSL Kedaluwarsa', 'Anomali Keamanan', 'Broken Link', 'Audit Data'];
$allowedPrioritas= ['Tinggi', 'Sedang', 'Rendah'];
$allowedTujuan   = ['PIC OPD', 'BEKASIKAB-CSIRT', 'Admin Pemdigi'];
$allowedStatus   = ['Terbuka', 'Ditindaklanjuti', 'Selesai'];

// ----------------------------------------------------------------------------
// GET: Daftar Tiket Insiden
// ----------------------------------------------------------------------------
if ($method === 'GET') {
    $tujuan = trim((string) ($_GET['tujuan_eskalasi'] ?? ''));
    $status = trim((string) ($_GET['status_tiket'] ?? ''));
    $prioritas = trim((string) ($_GET['prioritas'] ?? ''));
    $search = trim((string) ($_GET['search'] ?? ''));

    $conditions = [];
    $params = [];

    if ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) {
        $conditions[] = 'a.opd_id = :rbac_opd_id';
        $params[':rbac_opd_id'] = (int) $user['opd_id'];
    }

    if ($tujuan !== '' && in_array($tujuan, $allowedTujuan, true)) {
        $conditions[] = 't.tujuan_eskalasi = :tujuan';
        $params[':tujuan'] = $tujuan;
    }

    if ($status !== '' && in_array($status, $allowedStatus, true)) {
        $conditions[] = 't.status_tiket = :status';
        $params[':status'] = $status;
    }

    if ($prioritas !== '' && in_array($prioritas, $allowedPrioritas, true)) {
        $conditions[] = 't.prioritas = :prioritas';
        $params[':prioritas'] = $prioritas;
    }

    if ($search !== '') {
        $conditions[] = '(t.kode_tiket LIKE :q1 OR a.nama_aplikasi LIKE :q2 OR o.singkatan LIKE :q3 OR t.ringkasan_temuan LIKE :q4)';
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
                t.*,
                a.nama_aplikasi,
                a.url AS aplikasi_url,
                a.status_kesehatan,
                a.opd_id,
                o.singkatan AS opd_singkatan,
                o.nama_opd,
                COALESCE(u.nama_lengkap, 'Sistem') AS pembuat_nama
            FROM tiket_insiden t
            INNER JOIN aplikasi a ON a.id = t.aplikasi_id
            INNER JOIN opd o ON o.id = a.opd_id
            LEFT JOIN users u ON u.id = t.dibuat_oleh
            {$whereSql}
            ORDER BY
                FIELD(t.status_tiket, 'Terbuka', 'Ditindaklanjuti', 'Selesai'),
                FIELD(t.prioritas, 'Tinggi', 'Sedang', 'Rendah'),
                t.created_at DESC
        ";

        $stmt = $pdo->prepare($sql);
        $stmt->execute($params);
        $tickets = $stmt->fetchAll();

        $summary = [
            'total'          => count($tickets),
            'terbuka'        => 0,
            'ditindaklanjuti'=> 0,
            'selesai'        => 0,
            'csirt_aktif'    => 0,
        ];

        foreach ($tickets as &$t) {
            $t['id'] = (int) $t['id'];
            $t['aplikasi_id'] = (int) $t['aplikasi_id'];
            $t['opd_id'] = (int) $t['opd_id'];

            if ($t['status_tiket'] === 'Terbuka') {
                $summary['terbuka']++;
            } elseif ($t['status_tiket'] === 'Ditindaklanjuti') {
                $summary['ditindaklanjuti']++;
            } elseif ($t['status_tiket'] === 'Selesai') {
                $summary['selesai']++;
            }

            if ($t['tujuan_eskalasi'] === 'BEKASIKAB-CSIRT' && $t['status_tiket'] !== 'Selesai') {
                $summary['csirt_aktif']++;
            }
        }
        unset($t);

        send_json([
            'success' => true,
            'data'    => $tickets,
            'summary' => $summary,
        ]);
    } catch (Throwable $e) {
        send_json(['success' => false, 'message' => 'Gagal memuat daftar tiket insiden.', 'error' => $e->getMessage()], 500);
    }
}

$input = get_json_input();
if (empty($input)) {
    send_json(['success' => false, 'message' => 'Payload JSON tidak valid.'], 400);
}

$isUpdate = ($method === 'PUT') || ($method === 'POST' && (($input['action'] ?? '') === 'update'));

// ----------------------------------------------------------------------------
// PUT / POST(update): Perbarui Status & Catatan Tindak Lanjut Tiket
// ----------------------------------------------------------------------------
if ($isUpdate) {
    $id = isset($input['id']) ? (int) $input['id'] : 0;
    $statusTiket = trim((string) ($input['status_tiket'] ?? ''));
    $prioritas = trim((string) ($input['prioritas'] ?? ''));
    $tujuan = trim((string) ($input['tujuan_eskalasi'] ?? ''));
    $catatan = trim((string) ($input['catatan_tindak_lanjut'] ?? ''));

    if ($id <= 0) {
        send_json(['success' => false, 'message' => 'ID tiket tidak valid.'], 400);
    }
    if (!in_array($statusTiket, $allowedStatus, true)) {
        send_json(['success' => false, 'message' => 'Status tiket tidak valid.'], 422);
    }

    try {
        $stmtFind = $pdo->prepare('
            SELECT t.*, a.opd_id, a.nama_aplikasi
            FROM tiket_insiden t
            INNER JOIN aplikasi a ON a.id = t.aplikasi_id
            WHERE t.id = :id
        ');
        $stmtFind->execute([':id' => $id]);
        $ticket = $stmtFind->fetch();

        if (!$ticket) {
            send_json(['success' => false, 'message' => 'Tiket insiden tidak ditemukan.'], 404);
        }

        if ($user['role'] === 'operator_opd' && (int) $ticket['opd_id'] !== (int) $user['opd_id']) {
            send_json(['success' => false, 'message' => 'Akses ditolak. Anda hanya dapat menindaklanjuti tiket OPD Anda.'], 403);
        }

        $finalPrioritas = in_array($prioritas, $allowedPrioritas, true) ? $prioritas : (string) $ticket['prioritas'];
        $finalTujuan = in_array($tujuan, $allowedTujuan, true) ? $tujuan : (string) $ticket['tujuan_eskalasi'];

        $stmtUpd = $pdo->prepare('
            UPDATE tiket_insiden
            SET status_tiket = :status_tiket,
                prioritas = :prioritas,
                tujuan_eskalasi = :tujuan_eskalasi,
                catatan_tindak_lanjut = :catatan_tindak_lanjut
            WHERE id = :id
        ');
        $stmtUpd->execute([
            ':status_tiket'          => $statusTiket,
            ':prioritas'             => $finalPrioritas,
            ':tujuan_eskalasi'       => $finalTujuan,
            ':catatan_tindak_lanjut' => $catatan !== '' ? $catatan : null,
            ':id'                    => $id,
        ]);

        record_audit_log(
            $pdo,
            $user['id'],
            'UPDATE_TICKET',
            'tiket_insiden',
            sprintf(
                'Memperbarui tiket %s (%s) menjadi %s [%s].',
                $ticket['kode_tiket'],
                $ticket['nama_aplikasi'],
                $statusTiket,
                $finalTujuan
            )
        );

        send_json([
            'success' => true,
            'message' => sprintf('Tiket %s berhasil diperbarui menjadi %s.', $ticket['kode_tiket'], $statusTiket),
        ]);
    } catch (Throwable $e) {
        send_json(['success' => false, 'message' => 'Gagal memperbarui tiket insiden.', 'error' => $e->getMessage()], 500);
    }
}

// ----------------------------------------------------------------------------
// POST: Buat Tiket Insiden & Eskalasi Baru
// ----------------------------------------------------------------------------
if ($method === 'POST') {
    $aplikasiId = isset($input['aplikasi_id']) ? (int) $input['aplikasi_id'] : 0;
    $jenis      = trim((string) ($input['jenis_insiden'] ?? ''));
    $prioritas  = trim((string) ($input['prioritas'] ?? 'Sedang'));
    $tujuan     = trim((string) ($input['tujuan_eskalasi'] ?? 'PIC OPD'));
    $ringkasan  = trim((string) ($input['ringkasan_temuan'] ?? ''));

    $errors = [];
    if ($aplikasiId <= 0) {
        $errors[] = 'Aplikasi terdampak wajib dipilih.';
    }
    if (!in_array($jenis, $allowedJenis, true)) {
        $errors[] = 'Jenis insiden tidak valid.';
    }
    if (!in_array($prioritas, $allowedPrioritas, true)) {
        $errors[] = 'Prioritas tidak valid.';
    }
    if (!in_array($tujuan, $allowedTujuan, true)) {
        $errors[] = 'Tujuan eskalasi tidak valid.';
    }
    if ($ringkasan === '' || mb_strlen($ringkasan, 'UTF-8') < 10) {
        $errors[] = 'Ringkasan temuan minimal 10 karakter.';
    }

    if (!empty($errors)) {
        send_json(['success' => false, 'message' => implode(' ', $errors)], 422);
    }

    try {
        $stmtApp = $pdo->prepare('SELECT id, opd_id, nama_aplikasi FROM aplikasi WHERE id = :id');
        $stmtApp->execute([':id' => $aplikasiId]);
        $app = $stmtApp->fetch();

        if (!$app) {
            send_json(['success' => false, 'message' => 'Aplikasi tidak ditemukan.'], 404);
        }

        if ($user['role'] === 'operator_opd' && (int) $app['opd_id'] !== (int) $user['opd_id']) {
            send_json(['success' => false, 'message' => 'Akses ditolak. Anda hanya dapat membuat tiket untuk aplikasi OPD Anda.'], 403);
        }

        // Generate kode tiket unik: INC-YYYY-NNN
        $year = date('Y');
        $stmtSeq = $pdo->prepare('SELECT MAX(id) FROM tiket_insiden');
        $stmtSeq->execute();
        $nextNum = ((int) $stmtSeq->fetchColumn()) + 1;
        $kodeTiket = sprintf('INC-%s-%03d', $year, $nextNum);

        // Pastikan benar-benar unik
        $stmtDup = $pdo->prepare('SELECT COUNT(*) FROM tiket_insiden WHERE kode_tiket = :kode');
        $stmtDup->execute([':kode' => $kodeTiket]);
        if ((int) $stmtDup->fetchColumn() > 0) {
            $kodeTiket = sprintf('INC-%s-%03d-%d', $year, $nextNum, random_int(10, 99));
        }

        $stmtIns = $pdo->prepare('
            INSERT INTO tiket_insiden (
                kode_tiket, aplikasi_id, jenis_insiden, prioritas, tujuan_eskalasi,
                status_tiket, ringkasan_temuan, dibuat_oleh
            ) VALUES (
                :kode_tiket, :aplikasi_id, :jenis_insiden, :prioritas, :tujuan_eskalasi,
                "Terbuka", :ringkasan_temuan, :dibuat_oleh
            )
        ');
        $stmtIns->execute([
            ':kode_tiket'       => $kodeTiket,
            ':aplikasi_id'      => $aplikasiId,
            ':jenis_insiden'    => $jenis,
            ':prioritas'        => $prioritas,
            ':tujuan_eskalasi'  => $tujuan,
            ':ringkasan_temuan' => $ringkasan,
            ':dibuat_oleh'      => $user['id'],
        ]);

        $newId = (int) $pdo->lastInsertId();

        record_audit_log(
            $pdo,
            $user['id'],
            'CREATE_TICKET',
            'tiket_insiden',
            sprintf('Membuat tiket eskalasi %s (%s -> %s) untuk "%s".', $kodeTiket, $jenis, $tujuan, $app['nama_aplikasi'])
        );

        send_json([
            'success'    => true,
            'message'    => sprintf('Tiket eskalasi %s berhasil dibuat dan diteruskan ke %s.', $kodeTiket, $tujuan),
            'id'         => $newId,
            'kode_tiket' => $kodeTiket,
        ], 201);
    } catch (Throwable $e) {
        send_json(['success' => false, 'message' => 'Gagal membuat tiket insiden.', 'error' => $e->getMessage()], 500);
    }
}

send_json(['success' => false, 'message' => 'Metode HTTP tidak didukung.'], 405);
