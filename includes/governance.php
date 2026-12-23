<?php
/**
 * Mesin Analisis Tata Kelola Data, Deteksi Duplikasi, Kebersihan Metadata,
 * dan Rasionalisasi Kemiripan Teks (Cosine + Jaccard Similarity)
 * AppPulse — Diskominfosantik Kabupaten Bekasi
 */

declare(strict_types=1);

/**
 * Normalisasi URL untuk deteksi duplikasi.
 */
function normalize_url_key(?string $url): string
{
    if ($url === null || trim($url) === '') {
        return '';
    }
    $clean = strtolower(trim($url));
    $clean = preg_replace('#^https?://#', '', $clean) ?? $clean;
    $clean = preg_replace('#^www\.#', '', $clean) ?? $clean;
    return rtrim($clean, '/');
}

/**
 * Normalisasi nama aplikasi untuk deteksi duplikasi nama.
 */
function normalize_name_key(string $name): string
{
    $clean = strtolower(trim($name));
    $clean = preg_replace('/[^a-z0-9]+/u', ' ', $clean) ?? $clean;
    return trim($clean);
}

/**
 * Daftar stopword Bahasa Indonesia & istilah generik instansi agar
 * perbandingan kemiripan fokus pada fungsi bisnis inti aplikasi.
 */
function get_id_stopwords(): array
{
    static $stopwords = null;
    if ($stopwords !== null) {
        return $stopwords;
    }

    $list = [
        'yang', 'dan', 'untuk', 'dari', 'dengan', 'pada', 'dalam', 'serta', 'atau',
        'adalah', 'oleh', 'bagi', 'secara', 'agar', 'sebagai', 'dapat', 'juga',
        'maupun', 'antara', 'terkait', 'tentang', 'melalui', 'berbagai', 'seluruh',
        'sebuah', 'ini', 'itu', 'akan', 'telah', 'sudah', 'belum', 'tidak', 'bukan',
        'kabupaten', 'bekasi', 'daerah', 'pemerintah', 'pemkab', 'lingkungan',
        'aplikasi', 'sistem', 'informasi', 'portal', 'layanan', 'online', 'daring',
        'milik', 'dinas', 'badan', 'opd', 'perangkat', 'instansi', 'resmi', 'utama',
        'masyarakat', 'warga', 'publik', 'terpadu', 'integrasi', 'terintegrasi',
        'berbasis', 'web', 'elektronik', 'mendukung', 'menyediakan',
    ];

    $stopwords = array_fill_keys($list, true);
    return $stopwords;
}

/**
 * Tokenisasi teks menjadi peta frekuensi kata (term frequency).
 */
function tokenize_text_tf(string $text): array
{
    $lower = mb_strtolower($text, 'UTF-8');
    $clean = preg_replace('/[^a-z0-9\s]/u', ' ', $lower) ?? $lower;
    $parts = preg_split('/\s+/', trim($clean)) ?: [];
    $stopwords = get_id_stopwords();

    $tf = [];
    foreach ($parts as $token) {
        if (mb_strlen($token, 'UTF-8') < 3) {
            continue;
        }
        if (isset($stopwords[$token])) {
            continue;
        }
        $tf[$token] = ($tf[$token] ?? 0) + 1;
    }

    return $tf;
}

/**
 * Menghitung Cosine Similarity & Jaccard Similarity dari dua vektor TF.
 */
function compute_text_similarity(array $tfA, array $tfB): array
{
    if (empty($tfA) || empty($tfB)) {
        return [
            'cosine'        => 0.0,
            'jaccard'       => 0.0,
            'score_percent' => 0.0,
            'shared_terms'  => [],
        ];
    }

    $dot = 0.0;
    $normA = 0.0;
    $normB = 0.0;
    $shared = [];

    foreach ($tfA as $term => $countA) {
        $normA += $countA * $countA;
        if (isset($tfB[$term])) {
            $dot += $countA * $tfB[$term];
            $shared[] = $term;
        }
    }

    foreach ($tfB as $countB) {
        $normB += $countB * $countB;
    }

    $cosine = ($normA > 0 && $normB > 0) ? ($dot / (sqrt($normA) * sqrt($normB))) : 0.0;

    $unionCount = count($tfA) + count($tfB) - count($shared);
    $jaccard = $unionCount > 0 ? (count($shared) / $unionCount) : 0.0;

    // Kombinasi bobot 70% Cosine + 30% Jaccard agar stabil pada deskripsi pendek maupun panjang
    $combined = ($cosine * 0.7) + ($jaccard * 0.3);

    return [
        'cosine'        => round($cosine * 100, 1),
        'jaccard'       => round($jaccard * 100, 1),
        'score_percent' => round($combined * 100, 1),
        'shared_terms'  => array_slice($shared, 0, 8),
    ];
}

/**
 * Mengecek indikasi salah copy-paste / ketidaksesuaian deskripsi dengan OPD pemilik.
 */
function detect_description_mismatch(array $app): ?string
{
    $desc = mb_strtolower((string) ($app['deskripsi'] ?? ''), 'UTF-8');
    $opdText = mb_strtolower(
        ((string) ($app['nama_opd'] ?? '')) . ' ' . ((string) ($app['opd_singkatan'] ?? '')),
        'UTF-8'
    );

    $domainRules = [
        [
            'label'          => 'Perpustakaan / Kearsipan (iBekasiKab / SLiMS)',
            'desc_keywords'  => [
                'ibekasikab',
                'perpustakaan digital',
                'otomatisasi perpustakaan',
                'koleksi bahan perpustakaan',
                'peminjaman buku',
                'koleksi bacaan',
                'e-book',
            ],
            'expected_opd'   => ['arsip', 'perpustakaan', 'disarpus'],
        ],
        [
            'label'          => 'Kesehatan / Rumah Sakit',
            'desc_keywords'  => ['rekam medis', 'rawat inap', 'poliklinik', 'farmasi rumah sakit'],
            'expected_opd'   => ['kesehatan', 'dinkes', 'rsud'],
        ],
        [
            'label'          => 'Pajak & Pendapatan Daerah',
            'desc_keywords'  => ['sptpd', 'pbb-p2', 'bphtb', 'pajak daerah'],
            'expected_opd'   => ['pendapatan', 'bapenda', 'keuangan', 'bpkad'],
        ],
        [
            'label'          => 'Kebencanaan / BPBD',
            'desc_keywords'  => ['penanggulangan bencana', 'tanggap darurat banjir', 'logistik bencana'],
            'expected_opd'   => ['bencana', 'bpbd'],
        ],
    ];

    foreach ($domainRules as $rule) {
        $matchedKeyword = null;
        foreach ($rule['desc_keywords'] as $kw) {
            if (strpos($desc, $kw) !== false) {
                $matchedKeyword = $kw;
                break;
            }
        }

        if ($matchedKeyword !== null) {
            $opdMatches = false;
            foreach ($rule['expected_opd'] as $opdKw) {
                if (strpos($opdText, $opdKw) !== false) {
                    $opdMatches = true;
                    break;
                }
            }

            if (!$opdMatches) {
                return sprintf(
                    'Indikasi salah copy-paste deskripsi: teks memuat konteks %s ("%s") yang tidak selaras dengan OPD pemilik (%s).',
                    $rule['label'],
                    $matchedKeyword,
                    (string) ($app['opd_singkatan'] ?? '-')
                );
            }
        }
    }

    return null;
}

/**
 * Menjalankan analisis audit kualitas data, duplikasi, dan tumpang tindih fungsi
 * secara dinamis dari daftar aplikasi pada database.
 */
function run_governance_audit(array $apps, ?int $filterOpdId = null, float $minSimilarity = 35.0): array
{
    // 1. Deteksi Duplikasi (berdasarkan Nama Identik atau URL Identik)
    $byName = [];
    $byUrl = [];
    $byAcronym = [];

    foreach ($apps as $app) {
        $rawName = (string) ($app['nama_aplikasi'] ?? '');
        $nameKey = normalize_name_key($rawName);
        if ($nameKey !== '') {
            $byName[$nameKey][] = $app;
            // Juga petakan akronim dalam tanda kurung seperti "Sistem ... (SIASN)" agar tertangkap dengan "SIASN"
            if (preg_match('/\(([A-Za-z0-9\-]{3,16})\)/', $rawName, $m)) {
                $acr = normalize_name_key($m[1]);
                if ($acr !== '' && $acr !== $nameKey) {
                    $byAcronym[$acr][] = $app;
                }
            } else {
                $byAcronym[$nameKey][] = $app;
            }
        }

        $urlKey = normalize_url_key($app['url'] ?? null);
        if ($urlKey !== '') {
            $byUrl[$urlKey][] = $app;
        }
    }

    $duplicateGroups = [];
    $duplicateAppIds = [];
    $seenClusterKeys = [];

    foreach ($byName as $nameKey => $group) {
        if (count($group) < 2) {
            continue;
        }
        $ids = array_map(static fn(array $a): int => (int) $a['id'], $group);
        sort($ids);
        $clusterKey = implode('-', $ids);

        // Cek apakah URL juga identik
        $urls = array_unique(array_filter(array_map(static fn(array $a): string => normalize_url_key($a['url'] ?? null), $group)));
        $sameUrl = count($urls) === 1 && count($group) > 1;

        $seenClusterKeys[$clusterKey] = true;
        foreach ($ids as $dupId) {
            $duplicateAppIds[$dupId] = true;
        }

        $duplicateGroups[] = [
            'cluster_key' => $clusterKey,
            'tipe'        => $sameUrl ? 'Nama & URL Identik' : 'Nama Aplikasi Ganda',
            'label'       => (string) $group[0]['nama_aplikasi'],
            'jumlah'      => count($group),
            'items'       => array_map(static fn(array $a): array => [
                'id'            => (int) $a['id'],
                'nama_aplikasi' => (string) $a['nama_aplikasi'],
                'url'           => $a['url'],
                'opd_id'        => (int) $a['opd_id'],
                'opd_singkatan' => (string) ($a['opd_singkatan'] ?? ''),
                'status_siklus' => (string) ($a['status_siklus'] ?? ''),
                'sumber_katalog'=> (string) ($a['sumber_katalog'] ?? ''),
            ], $group),
        ];
    }

    foreach ($byUrl as $urlKey => $group) {
        if (count($group) < 2) {
            continue;
        }
        $ids = array_map(static fn(array $a): int => (int) $a['id'], $group);
        sort($ids);
        $clusterKey = implode('-', $ids);
        if (isset($seenClusterKeys[$clusterKey])) {
            continue;
        }

        $seenClusterKeys[$clusterKey] = true;
        foreach ($ids as $dupId) {
            $duplicateAppIds[$dupId] = true;
        }

        $duplicateGroups[] = [
            'cluster_key' => $clusterKey,
            'tipe'        => 'URL Ganda',
            'label'       => $urlKey,
            'jumlah'      => count($group),
            'items'       => array_map(static fn(array $a): array => [
                'id'            => (int) $a['id'],
                'nama_aplikasi' => (string) $a['nama_aplikasi'],
                'url'           => $a['url'],
                'opd_id'        => (int) $a['opd_id'],
                'opd_singkatan' => (string) ($a['opd_singkatan'] ?? ''),
                'status_siklus' => (string) ($a['status_siklus'] ?? ''),
                'sumber_katalog'=> (string) ($a['sumber_katalog'] ?? ''),
            ], $group),
        ];
    }

    // Cek duplikasi berbasis akronim / nama alias (misal "Sistem Informasi ... (SIASN)" vs "SIASN")
    foreach ($byAcronym as $acrKey => $group) {
        if (count($group) < 2) {
            continue;
        }
        $ids = array_map(static fn(array $a): int => (int) $a['id'], $group);
        sort($ids);
        $clusterKey = implode('-', $ids);
        if (isset($seenClusterKeys[$clusterKey])) {
            continue;
        }

        $seenClusterKeys[$clusterKey] = true;
        foreach ($ids as $dupId) {
            $duplicateAppIds[$dupId] = true;
        }

        $duplicateGroups[] = [
            'cluster_key' => $clusterKey,
            'tipe'        => 'Nama Alias / Akronim Ganda',
            'label'       => strtoupper($acrKey),
            'jumlah'      => count($group),
            'items'       => array_map(static fn(array $a): array => [
                'id'            => (int) $a['id'],
                'nama_aplikasi' => (string) $a['nama_aplikasi'],
                'url'           => $a['url'],
                'opd_id'        => (int) $a['opd_id'],
                'opd_singkatan' => (string) ($a['opd_singkatan'] ?? ''),
                'status_siklus' => (string) ($a['status_siklus'] ?? ''),
                'sumber_katalog'=> (string) ($a['sumber_katalog'] ?? ''),
            ], $group),
        ];
    }

    // 2. Kebersihan & Kelengkapan Metadata
    $metadataIssues = [];
    $metadataIssueAppIds = [];

    foreach ($apps as $app) {
        $issues = [];
        $severity = 'Sedang';

        $picNama = trim((string) ($app['pic_nama'] ?? ''));
        $picKontak = trim((string) ($app['pic_kontak'] ?? ''));
        $url = trim((string) ($app['url'] ?? ''));
        $deskripsi = trim((string) ($app['deskripsi'] ?? ''));
        $kepemilikan = (string) ($app['kepemilikan'] ?? '');
        $lingkup = (string) ($app['lingkup_akses'] ?? '');

        if ($picNama === '') {
            $issues[] = 'Nama PIC aplikasi belum diisi.';
        }
        if ($picKontak === '') {
            $issues[] = 'Kontak PIC aplikasi belum dilengkapi.';
        }
        if ($kepemilikan !== 'Non-Web' && $lingkup !== 'Desktop/Mobile' && $url === '') {
            $issues[] = 'URL layanan web belum diisi.';
            $severity = 'Tinggi';
        }
        if (mb_strlen($deskripsi, 'UTF-8') < 25) {
            $issues[] = 'Deskripsi aplikasi terlalu singkat (< 25 karakter).';
        }

        $mismatch = detect_description_mismatch($app);
        if ($mismatch !== null) {
            $issues[] = $mismatch;
            $severity = 'Tinggi';
        }

        if (!empty($issues)) {
            $appId = (int) $app['id'];
            $metadataIssueAppIds[$appId] = true;
            $metadataIssues[] = [
                'id'            => $appId,
                'opd_id'        => (int) $app['opd_id'],
                'nama_aplikasi' => (string) $app['nama_aplikasi'],
                'opd_singkatan' => (string) ($app['opd_singkatan'] ?? ''),
                'url'           => $app['url'],
                'pic_nama'      => $app['pic_nama'],
                'pic_kontak'    => $app['pic_kontak'],
                'deskripsi'     => $deskripsi,
                'severity'      => $severity,
                'issues'        => $issues,
            ];
        }
    }

    // 3. Analisis Tumpang Tindih & Rasionalisasi SPBE (Algoritma Similarity Dinamis dari DB)
    $vectors = [];
    foreach ($apps as $idx => $app) {
        $text = ((string) ($app['nama_aplikasi'] ?? '')) . ' ' . ((string) ($app['deskripsi'] ?? ''));
        $vectors[$idx] = tokenize_text_tf($text);
    }

    $similarityPairs = [];
    $totalApps = count($apps);

    for ($i = 0; $i < $totalApps; $i++) {
        for ($j = $i + 1; $j < $totalApps; $j++) {
            $appA = $apps[$i];
            $appB = $apps[$j];

            // Lewati jika merupakan entri duplikat nama identik (sudah ditangani di Tab A)
            if (normalize_name_key((string) $appA['nama_aplikasi']) === normalize_name_key((string) $appB['nama_aplikasi'])) {
                continue;
            }

            // Abaikan jika salah satu diarsipkan
            if (($appA['status_siklus'] ?? '') === 'Diarsipkan' || ($appB['status_siklus'] ?? '') === 'Diarsipkan') {
                continue;
            }

            $sim = compute_text_similarity($vectors[$i], $vectors[$j]);
            if ($sim['score_percent'] >= $minSimilarity && count($sim['shared_terms']) >= 2) {
                $similarityPairs[] = [
                    'score_percent' => $sim['score_percent'],
                    'cosine'        => $sim['cosine'],
                    'jaccard'       => $sim['jaccard'],
                    'shared_terms'  => $sim['shared_terms'],
                    'app_a' => [
                        'id'            => (int) $appA['id'],
                        'opd_id'        => (int) $appA['opd_id'],
                        'nama_aplikasi' => (string) $appA['nama_aplikasi'],
                        'opd_singkatan' => (string) ($appA['opd_singkatan'] ?? ''),
                        'url'           => $appA['url'],
                        'status_siklus' => (string) ($appA['status_siklus'] ?? ''),
                        'deskripsi'     => (string) ($appA['deskripsi'] ?? ''),
                    ],
                    'app_b' => [
                        'id'            => (int) $appB['id'],
                        'opd_id'        => (int) $appB['opd_id'],
                        'nama_aplikasi' => (string) $appB['nama_aplikasi'],
                        'opd_singkatan' => (string) ($appB['opd_singkatan'] ?? ''),
                        'url'           => $appB['url'],
                        'status_siklus' => (string) ($appB['status_siklus'] ?? ''),
                        'deskripsi'     => (string) ($appB['deskripsi'] ?? ''),
                    ],
                ];
            }
        }
    }

    usort($similarityPairs, static function (array $a, array $b): int {
        return $b['score_percent'] <=> $a['score_percent'];
    });

    // Terapkan filter RBAC OPD jika login sebagai operator_opd
    if ($filterOpdId !== null) {
        $duplicateGroups = array_values(array_filter($duplicateGroups, static function (array $g) use ($filterOpdId): bool {
            foreach ($g['items'] as $item) {
                if ((int) $item['opd_id'] === $filterOpdId) {
                    return true;
                }
            }
            return false;
        }));

        $metadataIssues = array_values(array_filter($metadataIssues, static fn(array $m): bool => (int) $m['opd_id'] === $filterOpdId));

        $similarityPairs = array_values(array_filter($similarityPairs, static function (array $p) use ($filterOpdId): bool {
            return (int) $p['app_a']['opd_id'] === $filterOpdId || (int) $p['app_b']['opd_id'] === $filterOpdId;
        }));
    }

    // Hitung Skor Kualitas Data Katalog (%)
    $scopedApps = $filterOpdId !== null
        ? array_values(array_filter($apps, static fn(array $a): bool => (int) $a['opd_id'] === $filterOpdId))
        : $apps;

    $totalScoped = count($scopedApps);
    $cleanCount = 0;

    foreach ($scopedApps as $app) {
        $id = (int) $app['id'];
        $hasDup = isset($duplicateAppIds[$id]);
        $hasMeta = isset($metadataIssueAppIds[$id]);
        if (!$hasDup && !$hasMeta) {
            $cleanCount++;
        }
    }

    $qualityScore = $totalScoped > 0 ? round(($cleanCount / $totalScoped) * 100, 1) : 100.0;

    return [
        'quality_score'     => $qualityScore,
        'clean_count'       => $cleanCount,
        'total_evaluated'   => $totalScoped,
        'duplicates'        => $duplicateGroups,
        'metadata_issues'   => $metadataIssues,
        'similarity_pairs'  => $similarityPairs,
        'summary'           => [
            'duplicate_groups' => count($duplicateGroups),
            'metadata_issues'  => count($metadataIssues),
            'overlap_pairs'    => count($similarityPairs),
        ],
    ];
}
