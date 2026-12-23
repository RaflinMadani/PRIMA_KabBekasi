<?php
/**
 * Laporan Eksekutif Resmi Siap Cetak / Save as PDF
 * AppPulse — Diskominfosantik Kabupaten Bekasi
 */

declare(strict_types=1);

require_once __DIR__ . '/config/database.php';
require_once __DIR__ . '/includes/governance.php';

$user = require_login();
$filterOpdId = ($user['role'] === 'operator_opd' && $user['opd_id'] !== null) ? (int) $user['opd_id'] : null;

$sqlApps = '
    SELECT a.*, o.kode_opd, o.nama_opd, o.singkatan AS opd_singkatan
    FROM aplikasi a
    INNER JOIN opd o ON o.id = a.opd_id
    ORDER BY o.singkatan ASC, a.nama_aplikasi ASC
';
$allApps = $pdo->query($sqlApps)->fetchAll();
$audit = run_governance_audit($allApps, $filterOpdId, 35.0);

$scopedApps = $filterOpdId !== null
    ? array_values(array_filter($allApps, static fn(array $a): bool => (int) $a['opd_id'] === $filterOpdId))
    : $allApps;

$totalAset = count($scopedApps);
$totalLokal = 0;
$totalDipantau = 0;
$online = 0;
$offline = 0;
$sslKritis = 0;
$anomali = 0;
$dikecualikan = 0;
$bermasalah = [];

foreach ($scopedApps as $app) {
    if ($app['kepemilikan'] === 'Lokal Pemkab') {
        $totalLokal++;
        if (is_app_scannable($app)) {
            $totalDipantau++;
        }
    }

    switch ($app['status_kesehatan']) {
        case 'Online':
            $online++;
            break;
        case 'Offline':
            $offline++;
            $bermasalah[] = $app;
            break;
        case 'SSL Kritis':
            $sslKritis++;
            $bermasalah[] = $app;
            break;
        case 'Anomali':
            $anomali++;
            $bermasalah[] = $app;
            break;
        default:
            $dikecualikan++;
            break;
    }
}

usort($bermasalah, static function (array $a, array $b): int {
    $prio = ['Anomali' => 1, 'Offline' => 2, 'SSL Kritis' => 3];
    return ($prio[$a['status_kesehatan']] ?? 4) <=> ($prio[$b['status_kesehatan']] ?? 4);
});

$skorKesehatanLokal = $totalDipantau > 0 ? round(($online / $totalDipantau) * 100, 1) : 100.0;

// Ambil tiket eskalasi aktif (Terbuka & Ditindaklanjuti)
$sqlTickets = '
    SELECT t.*, a.nama_aplikasi, o.singkatan AS opd_singkatan
    FROM tiket_insiden t
    INNER JOIN aplikasi a ON a.id = t.aplikasi_id
    INNER JOIN opd o ON o.id = a.opd_id
    WHERE t.status_tiket IN ("Terbuka", "Ditindaklanjuti")
';
$ticketParams = [];
if ($filterOpdId !== null) {
    $sqlTickets .= ' AND a.opd_id = :opd_id ';
    $ticketParams[':opd_id'] = $filterOpdId;
}
$sqlTickets .= ' ORDER BY FIELD(t.prioritas, "Tinggi", "Sedang", "Rendah"), t.created_at DESC';
$stmtTickets = $pdo->prepare($sqlTickets);
$stmtTickets->execute($ticketParams);
$openTickets = $stmtTickets->fetchAll();

record_audit_log(
    $pdo,
    $user['id'],
    'CETAK_LAPORAN',
    'laporan',
    'Membuka pratinjau Laporan Eksekutif AppPulse siap cetak/PDF.'
);

$bulanIndo = [
    1 => 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
$tanggalRingkas = date('d') . ' ' . $bulanIndo[(int) date('n')] . ' ' . date('Y');
$tanggalCetak = $tanggalRingkas . ', ' . date('H:i') . ' WIB';
$scopeLabel = $filterOpdId !== null && !empty($user['opd_singkatan'])
    ? 'Cakupan OPD: ' . $user['opd_singkatan']
    : 'Cakupan: Seluruh Perangkat Daerah Kabupaten Bekasi';
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Laporan Eksekutif AppPulse — Diskominfosantik Kabupaten Bekasi</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    @media print {
      .no-print { display: none !important; }
      body { background: #ffffff !important; color: #000000 !important; padding: 0 !important; }
      .print-sheet { box-shadow: none !important; border: none !important; margin: 0 !important; padding: 0 !important; max-width: 100% !important; }
      table { page-break-inside: auto; }
      tr { page-break-inside: avoid; page-break-after: auto; }
      .avoid-break { page-break-inside: avoid; }
    }
  </style>
</head>
<body class="bg-slate-100 text-slate-900 min-h-screen py-6 px-4">

  <!-- Toolbar Aksi -->
  <div class="no-print max-w-5xl mx-auto mb-4 flex flex-wrap items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-5 py-3.5 shadow-sm">
    <div class="text-sm text-slate-600">
      <strong>Laporan Eksekutif AppPulse</strong> — Pilih <em>Cetak / Simpan PDF</em> untuk mengunduh dokumen resmi.
    </div>
    <div class="flex items-center gap-2">
      <a href="index.php" class="px-3.5 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium">
        Kembali ke AppPulse
      </a>
      <a href="export_csv.php" class="px-3.5 py-2 rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-sm font-semibold">
        Unduh CSV
      </a>
      <button onclick="window.print()" class="px-4 py-2 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">
        Cetak / Simpan PDF
      </button>
    </div>
  </div>

  <!-- Lembar Laporan Resmi -->
  <div class="print-sheet max-w-5xl mx-auto bg-white border border-slate-200 rounded-2xl shadow-sm p-8 sm:p-10 space-y-7">

    <!-- Kop Instansi -->
    <div class="border-b-4 border-double border-slate-900 pb-4 text-center">
      <p class="text-xs sm:text-sm font-semibold uppercase tracking-widest text-slate-700">
        Pemerintah Kabupaten Bekasi
      </p>
      <h1 class="text-lg sm:text-xl font-extrabold uppercase tracking-wide text-slate-950 mt-0.5">
        Dinas Komunikasi, Informatika, Persandian dan Statistik
      </h1>
      <p class="text-xs text-slate-600 mt-1">
        Komplek Perkantoran Pemerintah Kabupaten Bekasi, Desa Sukamahi, Kec. Cikarang Pusat, Kab. Bekasi 17530
      </p>
      <p class="text-[11px] text-slate-500">
        Laman: https://diskominfosantik.bekasikab.go.id &bull; Surel: diskominfosantik@bekasikab.go.id
      </p>
    </div>

    <!-- Judul Laporan -->
    <div class="text-center">
      <h2 class="text-base sm:text-lg font-extrabold uppercase underline underline-offset-4">
        Laporan Eksekutif Tata Kelola Katalog &amp; Kesehatan Aplikasi SPBE
      </h2>
      <p class="text-xs text-slate-600 mt-1.5">
        Sistem AppPulse (Mode Simulasi Operasional) &bull; <?= htmlspecialchars($scopeLabel, ENT_QUOTES, 'UTF-8') ?> &bull; Dicetak: <?= htmlspecialchars($tanggalCetak, ENT_QUOTES, 'UTF-8') ?>
      </p>
    </div>

    <!-- 1. Ringkasan Eksekutif -->
    <section class="avoid-break">
      <h3 class="text-sm font-bold uppercase tracking-wide text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
        1. Ringkasan Eksekutif &amp; Skor Kesehatan Layanan Lokal
      </h3>
      <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-center">
        <div class="border border-slate-300 rounded-lg p-2.5">
          <div class="text-[10px] uppercase font-semibold text-slate-500">Total Aset</div>
          <div class="text-xl font-extrabold text-slate-900 mt-0.5"><?= $totalAset ?></div>
          <div class="text-[10px] text-slate-500"><?= $totalLokal ?> Lokal / <?= $dikecualikan ?> Kecuali</div>
        </div>
        <div class="border border-emerald-300 bg-emerald-50/50 rounded-lg p-2.5">
          <div class="text-[10px] uppercase font-semibold text-emerald-700">Online / Sehat</div>
          <div class="text-xl font-extrabold text-emerald-700 mt-0.5"><?= $online ?></div>
          <div class="text-[10px] text-emerald-700">Skor <?= $skorKesehatanLokal ?>%</div>
        </div>
        <div class="border border-rose-300 bg-rose-50/50 rounded-lg p-2.5">
          <div class="text-[10px] uppercase font-semibold text-rose-700">Offline / Broken</div>
          <div class="text-xl font-extrabold text-rose-700 mt-0.5"><?= $offline ?></div>
          <div class="text-[10px] text-rose-700">Perlu pemulihan</div>
        </div>
        <div class="border border-amber-300 bg-amber-50/50 rounded-lg p-2.5">
          <div class="text-[10px] uppercase font-semibold text-amber-700">SSL Kritis</div>
          <div class="text-xl font-extrabold text-amber-700 mt-0.5"><?= $sslKritis ?></div>
          <div class="text-[10px] text-amber-700">Perpanjang SSL</div>
        </div>
        <div class="border border-purple-300 bg-purple-50/50 rounded-lg p-2.5">
          <div class="text-[10px] uppercase font-semibold text-purple-700">Anomali Siber</div>
          <div class="text-xl font-extrabold text-purple-700 mt-0.5"><?= $anomali ?></div>
          <div class="text-[10px] text-purple-700">Eskalasi CSIRT</div>
        </div>
        <div class="border border-cyan-300 bg-cyan-50/50 rounded-lg p-2.5">
          <div class="text-[10px] uppercase font-semibold text-cyan-800">Kualitas Katalog</div>
          <div class="text-xl font-extrabold text-cyan-800 mt-0.5"><?= htmlspecialchars((string) $audit['quality_score'], ENT_QUOTES, 'UTF-8') ?>%</div>
          <div class="text-[10px] text-cyan-700"><?= (int) $audit['clean_count'] ?>/<?= (int) $audit['total_evaluated'] ?> bersih</div>
        </div>
      </div>
    </section>

    <!-- 2. Rekapitulasi Aplikasi Bermasalah -->
    <section>
      <h3 class="text-sm font-bold uppercase tracking-wide text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
        2. Rekapitulasi Aplikasi Bermasalah (Anomali, Offline, &amp; SSL Kritis)
      </h3>
      <table class="w-full border-collapse border border-slate-300 text-xs">
        <thead>
          <tr class="bg-slate-100 text-slate-800">
            <th class="border border-slate-300 px-2.5 py-2 text-center w-8">No</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Aplikasi &amp; URL</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">OPD</th>
            <th class="border border-slate-300 px-2.5 py-2 text-center">Status</th>
            <th class="border border-slate-300 px-2.5 py-2 text-center">HTTP / SSL</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Ringkasan Temuan Teknis</th>
          </tr>
        </thead>
        <tbody>
          <?php if (empty($bermasalah)): ?>
            <tr>
              <td colspan="6" class="border border-slate-300 px-3 py-4 text-center text-slate-500">
                Tidak ditemukan aplikasi bermasalah pada cakupan laporan ini.
              </td>
            </tr>
          <?php else: ?>
            <?php foreach ($bermasalah as $idx => $item): ?>
              <tr>
                <td class="border border-slate-300 px-2.5 py-2 text-center"><?= $idx + 1 ?></td>
                <td class="border border-slate-300 px-2.5 py-2">
                  <div class="font-bold text-slate-900"><?= htmlspecialchars((string) $item['nama_aplikasi'], ENT_QUOTES, 'UTF-8') ?></div>
                  <div class="text-[11px] text-slate-600 break-all"><?= htmlspecialchars((string) ($item['url'] ?? '-'), ENT_QUOTES, 'UTF-8') ?></div>
                </td>
                <td class="border border-slate-300 px-2.5 py-2"><?= htmlspecialchars((string) $item['opd_singkatan'], ENT_QUOTES, 'UTF-8') ?></td>
                <td class="border border-slate-300 px-2.5 py-2 text-center font-bold">
                  <?= htmlspecialchars((string) $item['status_kesehatan'], ENT_QUOTES, 'UTF-8') ?>
                </td>
                <td class="border border-slate-300 px-2.5 py-2 text-center whitespace-nowrap">
                  HTTP <?= htmlspecialchars((string) ($item['http_code'] ?? '-'), ENT_QUOTES, 'UTF-8') ?><br>
                  SSL: <?= htmlspecialchars((string) $item['ssl_status'], ENT_QUOTES, 'UTF-8') ?>
                  <?= $item['ssl_sisa_hari'] !== null ? ' (' . (int) $item['ssl_sisa_hari'] . ' hr)' : '' ?>
                </td>
                <td class="border border-slate-300 px-2.5 py-2 leading-relaxed">
                  <?= htmlspecialchars((string) ($item['catatan_terakhir'] ?? '-'), ENT_QUOTES, 'UTF-8') ?>
                </td>
              </tr>
            <?php endforeach; ?>
          <?php endif; ?>
        </tbody>
      </table>
    </section>

    <!-- 3. Ringkasan Temuan Audit Katalog & Konsolidasi SPBE -->
    <section>
      <h3 class="text-sm font-bold uppercase tracking-wide text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
        3. Temuan Audit Katalog &amp; Rekomendasi Konsolidasi SPBE
      </h3>

      <div class="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs mb-4">
        <div class="border border-slate-300 rounded-lg p-3">
          <p class="font-bold text-slate-900 mb-1.5">A. Duplikasi Entri Katalog (<?= count($audit['duplicates']) ?> kelompok)</p>
          <?php if (empty($audit['duplicates'])): ?>
            <p class="text-slate-500">Tidak ada duplikasi katalog.</p>
          <?php else: ?>
            <ul class="list-disc pl-4 space-y-1 text-slate-700">
              <?php foreach ($audit['duplicates'] as $dup): ?>
                <li>
                  <strong><?= htmlspecialchars((string) $dup['label'], ENT_QUOTES, 'UTF-8') ?></strong>
                  (<?= htmlspecialchars((string) $dup['tipe'], ENT_QUOTES, 'UTF-8') ?>, <?= (int) $dup['jumlah'] ?> entri)
                </li>
              <?php endforeach; ?>
            </ul>
          <?php endif; ?>
        </div>

        <div class="border border-slate-300 rounded-lg p-3">
          <p class="font-bold text-slate-900 mb-1.5">B. Masalah Kelengkapan &amp; Kebersihan Metadata (<?= count($audit['metadata_issues']) ?> aplikasi)</p>
          <?php if (empty($audit['metadata_issues'])): ?>
            <p class="text-slate-500">Seluruh metadata lengkap &amp; bersih.</p>
          <?php else: ?>
            <ul class="list-disc pl-4 space-y-1 text-slate-700">
              <?php foreach ($audit['metadata_issues'] as $meta): ?>
                <li>
                  <strong><?= htmlspecialchars((string) $meta['nama_aplikasi'], ENT_QUOTES, 'UTF-8') ?></strong>
                  (<?= htmlspecialchars((string) $meta['opd_singkatan'], ENT_QUOTES, 'UTF-8') ?>):
                  <?= htmlspecialchars(implode(' ', $meta['issues']), ENT_QUOTES, 'UTF-8') ?>
                </li>
              <?php endforeach; ?>
            </ul>
          <?php endif; ?>
        </div>
      </div>

      <p class="text-xs font-bold text-slate-900 mb-1.5">C. Kandidat Tumpang Tindih Fungsi &amp; Rasionalisasi SPBE (Algoritma Kemiripan Teks &ge; 35%)</p>
      <table class="w-full border-collapse border border-slate-300 text-xs">
        <thead>
          <tr class="bg-slate-100 text-slate-800">
            <th class="border border-slate-300 px-2.5 py-2 text-left">Aplikasi A</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Aplikasi B</th>
            <th class="border border-slate-300 px-2.5 py-2 text-center">Kemiripan</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Kata Kunci Irisan</th>
          </tr>
        </thead>
        <tbody>
          <?php if (empty($audit['similarity_pairs'])): ?>
            <tr>
              <td colspan="4" class="border border-slate-300 px-3 py-3 text-center text-slate-500">
                Tidak terdeteksi pasangan aplikasi dengan kemiripan deskripsi tinggi.
              </td>
            </tr>
          <?php else: ?>
            <?php foreach ($audit['similarity_pairs'] as $pair): ?>
              <tr>
                <td class="border border-slate-300 px-2.5 py-2">
                  <strong><?= htmlspecialchars((string) $pair['app_a']['nama_aplikasi'], ENT_QUOTES, 'UTF-8') ?></strong>
                  (<?= htmlspecialchars((string) $pair['app_a']['opd_singkatan'], ENT_QUOTES, 'UTF-8') ?>)
                  — <em><?= htmlspecialchars((string) $pair['app_a']['status_siklus'], ENT_QUOTES, 'UTF-8') ?></em>
                </td>
                <td class="border border-slate-300 px-2.5 py-2">
                  <strong><?= htmlspecialchars((string) $pair['app_b']['nama_aplikasi'], ENT_QUOTES, 'UTF-8') ?></strong>
                  (<?= htmlspecialchars((string) $pair['app_b']['opd_singkatan'], ENT_QUOTES, 'UTF-8') ?>)
                  — <em><?= htmlspecialchars((string) $pair['app_b']['status_siklus'], ENT_QUOTES, 'UTF-8') ?></em>
                </td>
                <td class="border border-slate-300 px-2.5 py-2 text-center font-bold">
                  <?= htmlspecialchars((string) $pair['score_percent'], ENT_QUOTES, 'UTF-8') ?>%
                </td>
                <td class="border border-slate-300 px-2.5 py-2">
                  <?= htmlspecialchars(implode(', ', $pair['shared_terms']), ENT_QUOTES, 'UTF-8') ?>
                </td>
              </tr>
            <?php endforeach; ?>
          <?php endif; ?>
        </tbody>
      </table>
    </section>

    <!-- 4. Rekap Tiket Eskalasi Terbuka -->
    <section>
      <h3 class="text-sm font-bold uppercase tracking-wide text-slate-900 border-b border-slate-300 pb-1.5 mb-3">
        4. Rekap Tiket Eskalasi Aktif (Terbuka &amp; Ditindaklanjuti)
      </h3>
      <table class="w-full border-collapse border border-slate-300 text-xs">
        <thead>
          <tr class="bg-slate-100 text-slate-800">
            <th class="border border-slate-300 px-2.5 py-2 text-left">Kode Tiket</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Aplikasi &amp; OPD</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Jenis / Prioritas</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Eskalasi</th>
            <th class="border border-slate-300 px-2.5 py-2 text-center">Status</th>
            <th class="border border-slate-300 px-2.5 py-2 text-left">Ringkasan Temuan</th>
          </tr>
        </thead>
        <tbody>
          <?php if (empty($openTickets)): ?>
            <tr>
              <td colspan="6" class="border border-slate-300 px-3 py-3 text-center text-slate-500">
                Tidak ada tiket eskalasi aktif saat ini.
              </td>
            </tr>
          <?php else: ?>
            <?php foreach ($openTickets as $tk): ?>
              <tr>
                <td class="border border-slate-300 px-2.5 py-2 font-mono font-bold"><?= htmlspecialchars((string) $tk['kode_tiket'], ENT_QUOTES, 'UTF-8') ?></td>
                <td class="border border-slate-300 px-2.5 py-2">
                  <strong><?= htmlspecialchars((string) $tk['nama_aplikasi'], ENT_QUOTES, 'UTF-8') ?></strong>
                  (<?= htmlspecialchars((string) $tk['opd_singkatan'], ENT_QUOTES, 'UTF-8') ?>)
                </td>
                <td class="border border-slate-300 px-2.5 py-2">
                  <?= htmlspecialchars((string) $tk['jenis_insiden'], ENT_QUOTES, 'UTF-8') ?>
                  (<?= htmlspecialchars((string) $tk['prioritas'], ENT_QUOTES, 'UTF-8') ?>)
                </td>
                <td class="border border-slate-300 px-2.5 py-2 font-semibold"><?= htmlspecialchars((string) $tk['tujuan_eskalasi'], ENT_QUOTES, 'UTF-8') ?></td>
                <td class="border border-slate-300 px-2.5 py-2 text-center"><?= htmlspecialchars((string) $tk['status_tiket'], ENT_QUOTES, 'UTF-8') ?></td>
                <td class="border border-slate-300 px-2.5 py-2"><?= htmlspecialchars((string) $tk['ringkasan_temuan'], ENT_QUOTES, 'UTF-8') ?></td>
              </tr>
            <?php endforeach; ?>
          <?php endif; ?>
        </tbody>
      </table>
    </section>

    <!-- Blok Tanda Tangan Resmi -->
    <div class="avoid-break pt-6 flex justify-end">
      <div class="w-72 text-center text-xs">
        <p>Cikarang Pusat, <?= htmlspecialchars($tanggalRingkas, ENT_QUOTES, 'UTF-8') ?></p>
        <p class="font-semibold mt-1">Mengetahui / Pelaksana Tata Kelola SPBE</p>
        <p class="text-slate-500">Diskominfosantik Kabupaten Bekasi</p>
        <div class="h-16"></div>
        <p class="font-bold underline"><?= htmlspecialchars($user['nama_lengkap'], ENT_QUOTES, 'UTF-8') ?></p>
        <p class="text-[11px] text-slate-500"><?= htmlspecialchars(role_label($user['role']), ENT_QUOTES, 'UTF-8') ?></p>
      </div>
    </div>

  </div>
</body>
</html>
