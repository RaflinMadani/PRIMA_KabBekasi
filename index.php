<?php
/**
 * Shell Aplikasi Utama — AppPulse
 * Application Inventory, Data Governance & Health Pulse
 * Diskominfosantik Kabupaten Bekasi
 */

declare(strict_types=1);

require_once __DIR__ . '/config/database.php';

$user = require_login();
$canManageCatalog = in_array($user['role'], ['admin_kominfo', 'operator_opd'], true);
$roleBadgeClass = match ($user['role']) {
    'admin_kominfo' => 'bg-emerald-50 text-emerald-800 border-emerald-200',
    'tim_csirt'     => 'bg-purple-50 text-purple-800 border-purple-200',
    default         => 'bg-cyan-50 text-cyan-800 border-cyan-200',
};
$initialUserJson = json_encode(
    array_merge($user, [
        'role_label'         => role_label($user['role']),
        'can_manage_catalog' => $canManageCatalog,
    ]),
    JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT
);
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>AppPulse — Bekasi Digital Service Governance &amp; Health Monitor</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/lucide@latest"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js"></script>
  <style>
    body { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; }
    @keyframes spin { to { transform: rotate(360deg); } }
    .animate-spin-fast { animation: spin 0.75s linear infinite; }
  </style>
</head>
<body class="bg-[#F8FAFC] text-slate-800 antialiased">

  <!-- Toast Notification Container -->
  <div id="toast-container" class="fixed top-4 right-4 z-[60] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none"></div>

  <!-- Mobile Sidebar Backdrop -->
  <div id="sidebar-backdrop" class="fixed inset-0 bg-slate-900/60 z-30 hidden lg:hidden"></div>

  <div class="min-h-screen flex">

    <!-- ==================================================================== -->
    <!-- SIDEBAR NAVIGASI (#0B192C) — 7 MODUL UTAMA                           -->
    <!-- ==================================================================== -->
    <aside id="sidebar" class="fixed lg:sticky top-0 left-0 z-40 h-screen w-[276px] bg-[#0B192C] text-slate-200 flex flex-col justify-between transform -translate-x-full lg:translate-x-0 transition-transform duration-200 shrink-0 border-r border-slate-800">
      <div class="overflow-y-auto">
        <!-- Brand Header dengan Animasi Pulse -->
        <div class="px-5 py-5 border-b border-slate-800/90 flex items-center justify-between">
          <div class="flex items-center gap-3">
            <div class="relative w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500/20 to-cyan-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <i data-lucide="activity" class="w-5 h-5 text-emerald-400"></i>
              <span class="absolute -top-1 -right-1 flex h-3 w-3">
                <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span class="relative inline-flex rounded-full h-3 w-3 bg-emerald-400 border-2 border-[#0B192C]"></span>
              </span>
            </div>
            <div>
              <h1 class="text-base font-extrabold text-white tracking-tight leading-none">AppPulse</h1>
              <p class="text-[11px] text-cyan-300/90 font-medium mt-1">Diskominfosantik Bekasi</p>
            </div>
          </div>
          <button id="btn-close-sidebar" type="button" class="lg:hidden text-slate-400 hover:text-white p-1 cursor-pointer">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>

        <!-- Menu 7 Modul -->
        <nav class="p-3.5 space-y-1">
          <p class="px-3 pt-1 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">Operasional &amp; Tata Kelola</p>

          <button type="button" data-tab="dashboard" class="nav-tab w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer bg-emerald-600 text-white">
            <span class="flex items-center gap-3">
              <i data-lucide="layout-dashboard" class="w-4 h-4 shrink-0"></i>
              <span>Dashboard</span>
            </span>
          </button>

          <button type="button" data-tab="katalog" class="nav-tab w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-slate-300 hover:bg-slate-800/80 hover:text-white">
            <span class="flex items-center gap-3">
              <i data-lucide="server" class="w-4 h-4 shrink-0"></i>
              <span>Katalog Aplikasi</span>
            </span>
            <span id="badge-nav-katalog" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-800 text-slate-300">0</span>
          </button>

          <button type="button" data-tab="audit" class="nav-tab w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-slate-300 hover:bg-slate-800/80 hover:text-white">
            <span class="flex items-center gap-3">
              <i data-lucide="git-compare-arrows" class="w-4 h-4 shrink-0"></i>
              <span>Audit &amp; Konsolidasi</span>
            </span>
            <span id="badge-nav-audit" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300">0</span>
          </button>

          <button type="button" data-tab="insiden" class="nav-tab w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-slate-300 hover:bg-slate-800/80 hover:text-white">
            <span class="flex items-center gap-3">
              <i data-lucide="shield-alert" class="w-4 h-4 shrink-0"></i>
              <span>Insiden &amp; CSIRT</span>
            </span>
            <span id="badge-nav-insiden" class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-500/25 text-rose-300">0</span>
          </button>

          <p class="px-3 pt-4 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-slate-500">Pemantauan &amp; Pelaporan</p>

          <button type="button" data-tab="logs" class="nav-tab w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-slate-300 hover:bg-slate-800/80 hover:text-white">
            <i data-lucide="history" class="w-4 h-4 shrink-0"></i>
            <span>Log Pemantauan</span>
          </button>

          <button type="button" data-tab="trail" class="nav-tab w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-slate-300 hover:bg-slate-800/80 hover:text-white">
            <i data-lucide="clipboard-list" class="w-4 h-4 shrink-0"></i>
            <span>Audit Trail</span>
          </button>

          <button type="button" data-tab="laporan" class="nav-tab w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer text-slate-300 hover:bg-slate-800/80 hover:text-white">
            <i data-lucide="file-bar-chart-2" class="w-4 h-4 shrink-0"></i>
            <span>Laporan Eksekutif</span>
          </button>
        </nav>

        <!-- Info Ekosistem -->
        <div class="mx-3.5 mt-3 p-3 rounded-xl bg-white/5 border border-white/10 text-[11px] text-slate-400 leading-relaxed">
          <p class="font-semibold text-slate-200 mb-1">Integrasi Ekosistem SPBE</p>
          Pendamping <span class="text-emerald-300">Pemdigi</span>, selaras siklus <span class="text-cyan-300">BABA</span>, &amp; eskalasi dini ke <span class="text-purple-300">SIMONAS/CSIRT</span>.
        </div>
      </div>

      <!-- Profil Pengguna & Logout -->
      <div class="p-3.5 border-t border-slate-800/90 space-y-2">
        <div class="flex items-center gap-3 px-3 py-2.5 rounded-xl bg-slate-800/60">
          <div class="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-500/30 to-cyan-500/30 border border-emerald-400/40 flex items-center justify-center text-emerald-300 font-bold text-sm shrink-0">
            <?= htmlspecialchars(strtoupper(substr($user['nama_lengkap'], 0, 1)), ENT_QUOTES, 'UTF-8') ?>
          </div>
          <div class="min-w-0">
            <p class="text-xs font-bold text-white truncate"><?= htmlspecialchars($user['nama_lengkap'], ENT_QUOTES, 'UTF-8') ?></p>
            <p class="text-[10px] text-slate-400 truncate">
              <?= htmlspecialchars(role_label($user['role']), ENT_QUOTES, 'UTF-8') ?>
              <?= $user['opd_singkatan'] !== '' ? ' (' . htmlspecialchars($user['opd_singkatan'], ENT_QUOTES, 'UTF-8') . ')' : '' ?>
            </p>
          </div>
        </div>
        <a href="logout.php" class="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-slate-800 hover:bg-rose-600 text-slate-300 hover:text-white text-xs font-semibold transition">
          <i data-lucide="log-out" class="w-4 h-4"></i>
          <span>Keluar Sesi</span>
        </a>
      </div>
    </aside>

    <!-- ==================================================================== -->
    <!-- AREA KONTEN UTAMA                                                    -->
    <!-- ==================================================================== -->
    <div class="flex-1 flex flex-col min-w-0">

      <!-- Topbar -->
      <header class="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 py-3.5 flex items-center justify-between gap-4">
        <div class="flex items-center gap-3 min-w-0">
          <button id="btn-open-sidebar" type="button" class="lg:hidden p-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-100 cursor-pointer">
            <i data-lucide="menu" class="w-5 h-5"></i>
          </button>
          <div class="min-w-0">
            <h2 id="page-title" class="text-lg font-extrabold text-slate-900 tracking-tight truncate">Executive Dashboard</h2>
            <p id="page-subtitle" class="text-xs text-slate-500 truncate">Ringkasan tata kelola katalog SPBE, kualitas data, dan kesehatan layanan Kabupaten Bekasi</p>
          </div>
        </div>

        <div class="flex items-center gap-2 shrink-0">
          <span class="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold <?= $roleBadgeClass ?>">
            <i data-lucide="user-check" class="w-3.5 h-3.5"></i>
            <span><?= htmlspecialchars(role_label($user['role']), ENT_QUOTES, 'UTF-8') ?></span>
          </span>
          <span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold" title="Pemindaian berjalan dalam mode simulasi aman tanpa mengirim traffic ke server production">
            <span class="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
            <span class="hidden sm:inline">Mode Simulasi Aman</span>
            <span class="sm:hidden">Simulasi</span>
          </span>
        </div>
      </header>

      <main class="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto space-y-6">

        <!-- ================================================================ -->
        <!-- VIEW 1: EXECUTIVE DASHBOARD                                      -->
        <!-- ================================================================ -->
        <section id="view-dashboard" class="tab-view space-y-6">

          <!-- 5 Kartu KPI Utama -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
            <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
              <div class="flex items-center justify-between">
                <p class="text-[11px] font-bold uppercase tracking-wider text-slate-500">Total Aset Terdata</p>
                <div class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
                  <i data-lucide="layers" class="w-4 h-4"></i>
                </div>
              </div>
              <p id="kpi-total-aset" class="text-3xl font-extrabold text-slate-900 mt-2">0</p>
              <p id="kpi-aset-breakdown" class="text-xs text-slate-500 mt-2">0 Lokal &bull; 0 Pusat/Non-Web</p>
            </div>

            <div class="bg-white rounded-2xl border border-emerald-200/80 p-5 shadow-xs">
              <div class="flex items-center justify-between">
                <p class="text-[11px] font-bold uppercase tracking-wider text-emerald-700">Web Lokal Sehat</p>
                <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <i data-lucide="check-circle-2" class="w-4 h-4"></i>
                </div>
              </div>
              <p id="kpi-online" class="text-3xl font-extrabold text-emerald-700 mt-2">0</p>
              <p id="kpi-online-sub" class="text-xs text-emerald-700/80 mt-2">Dari 0 layanan web dipantau</p>
            </div>

            <div class="bg-white rounded-2xl border border-amber-200/90 p-5 shadow-xs">
              <div class="flex items-center justify-between">
                <p class="text-[11px] font-bold uppercase tracking-wider text-amber-800">Gangguan &amp; SSL Kritis</p>
                <div class="w-9 h-9 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <i data-lucide="alert-triangle" class="w-4 h-4"></i>
                </div>
              </div>
              <p id="kpi-gangguan-ssl" class="text-3xl font-extrabold text-amber-700 mt-2">0</p>
              <p id="kpi-gangguan-sub" class="text-xs text-slate-500 mt-2">0 Offline &bull; 0 SSL Kritis</p>
            </div>

            <div class="bg-white rounded-2xl border border-purple-200 p-5 shadow-xs">
              <div class="flex items-center justify-between">
                <p class="text-[11px] font-bold uppercase tracking-wider text-purple-800">Indikasi Anomali</p>
                <div class="w-9 h-9 rounded-xl bg-purple-50 text-purple-700 flex items-center justify-center">
                  <i data-lucide="shield-alert" class="w-4 h-4"></i>
                </div>
              </div>
              <p id="kpi-anomali" class="text-3xl font-extrabold text-purple-700 mt-2">0</p>
              <p class="text-xs text-purple-700/80 mt-2">Perlu eskalasi BEKASIKAB-CSIRT</p>
            </div>

            <button type="button" id="card-kpi-quality" class="text-left bg-white hover:bg-cyan-50/40 rounded-2xl border border-cyan-200 p-5 shadow-xs transition cursor-pointer">
              <div class="flex items-center justify-between">
                <p class="text-[11px] font-bold uppercase tracking-wider text-cyan-800">Skor Kualitas Katalog</p>
                <div class="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center">
                  <i data-lucide="sparkles" class="w-4 h-4"></i>
                </div>
              </div>
              <p id="kpi-quality-score" class="text-3xl font-extrabold text-cyan-800 mt-2">0%</p>
              <div class="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden mt-2">
                <div id="kpi-quality-bar" class="h-full bg-cyan-600 transition-all duration-300" style="width: 0%"></div>
              </div>
              <p id="kpi-quality-sub" class="text-[11px] text-slate-500 mt-1.5">Klik untuk buka Audit Katalog &rarr;</p>
            </button>
          </div>

          <!-- 2 Visualisasi Chart.js -->
          <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div class="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col">
              <div class="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h3 class="text-base font-bold text-slate-900">Distribusi Status Kesehatan Aplikasi per OPD (Top 12 OPD)</h3>
                  <p class="text-xs text-slate-500">Pemetaan ketersediaan layanan digital, SSL kritis, anomali, dan aset dikecualikan</p>
                </div>
                <button type="button" class="btn-jump-tab text-xs font-semibold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1 cursor-pointer" data-tab="katalog">
                  <span>Buka Katalog</span>
                  <i data-lucide="arrow-right" class="w-3.5 h-3.5"></i>
                </button>
              </div>
              <div class="relative flex-1 min-h-[340px]">
                <canvas id="chart-opd"></canvas>
              </div>
            </div>

            <div class="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col">
              <div class="mb-4">
                <h3 class="text-base font-bold text-slate-900">Kepemilikan &amp; Cakupan Scan</h3>
                <p class="text-xs text-slate-500">Pemisahan layanan lokal Pemkab vs Pusat &amp; Non-Web</p>
              </div>
              <div class="relative flex-1 min-h-[260px] flex items-center justify-center">
                <canvas id="chart-kepemilikan"></canvas>
              </div>
            </div>
          </div>

          <!-- Panel Prioritas Aksi (Early Warning) -->
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
            <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div class="flex items-center gap-2.5">
                <span class="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse"></span>
                <div>
                  <h3 class="text-base font-bold text-slate-900">Panel Prioritas Aksi (Early Warning)</h3>
                  <p class="text-xs text-slate-500">Aplikasi berstatus Anomali, Offline, dan SSL Kritis (&lt; 14 hari) yang membutuhkan eskalasi segera</p>
                </div>
              </div>
              <div class="flex items-center gap-2">
                <span id="early-warning-count" class="px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700">0 Temuan</span>
                <button type="button" class="btn-jump-tab px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer" data-tab="insiden">
                  Lihat Semua Tiket
                </button>
              </div>
            </div>
            <div id="early-warning-list" class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
              <p class="text-sm text-slate-400 col-span-full text-center py-8">Memuat daftar prioritas aksi...</p>
            </div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- VIEW 2: KATALOG INVENTARIS SPBE                                  -->
        <!-- ================================================================ -->
        <section id="view-katalog" class="tab-view hidden space-y-5">

          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 class="text-base font-bold text-slate-900">Katalog Inventaris Aplikasi SPBE</h3>
                <p class="text-xs text-slate-500">Pendamping Pemdigi &amp; BABA — kelola metadata, siklus hidup, dan jalankan pemindaian web lokal.</p>
              </div>
              <div class="flex flex-wrap items-center gap-2">
                <button type="button" id="btn-scan-all" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition cursor-pointer">
                  <i data-lucide="radar" class="w-4 h-4"></i>
                  <span>Scan Semua Web Lokal</span>
                </button>
                <?php if ($canManageCatalog): ?>
                  <button type="button" id="btn-add-app" class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0B192C] hover:bg-slate-800 text-white text-xs sm:text-sm font-semibold shadow-xs transition cursor-pointer">
                    <i data-lucide="plus" class="w-4 h-4"></i>
                    <span>Tambah Aplikasi</span>
                  </button>
                <?php endif; ?>
              </div>
            </div>

            <!-- Progress Bar Scan Semua Web Lokal -->
            <div id="scan-all-progress" class="hidden p-4 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div class="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-emerald-900">
                <span id="scan-all-label" class="flex items-center gap-2">
                  <i data-lucide="loader-2" class="w-4 h-4 animate-spin-fast text-emerald-600"></i>
                  Memindai web lokal Pemkab...
                </span>
                <span id="scan-all-meta" class="font-mono text-emerald-800">0%</span>
              </div>
              <div class="w-full h-2 bg-emerald-200/80 rounded-full overflow-hidden">
                <div id="scan-all-bar" class="h-full bg-emerald-600 transition-all duration-200" style="width: 0%"></div>
              </div>
            </div>

            <!-- Filter Multi-Kriteria -->
            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div class="sm:col-span-2 lg:col-span-3 relative">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                  <i data-lucide="search" class="w-4 h-4"></i>
                </span>
                <input type="text" id="filter-search" placeholder="Cari nama, URL, PIC..." class="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
              </div>

              <div class="lg:col-span-2">
                <select id="filter-opd" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Semua OPD</option>
                </select>
              </div>

              <div class="lg:col-span-2">
                <select id="filter-kategori" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Semua Kategori SPBE</option>
                  <option value="Layanan Publik">Layanan Publik</option>
                  <option value="Administrasi Pemerintahan">Administrasi Pemerintahan</option>
                </select>
              </div>

              <div class="lg:col-span-2">
                <select id="filter-kepemilikan" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Semua Kepemilikan</option>
                  <option value="Lokal Pemkab">Lokal Pemkab</option>
                  <option value="Aplikasi Pusat">Aplikasi Pusat</option>
                  <option value="Non-Web">Non-Web</option>
                </select>
              </div>

              <div class="lg:col-span-1">
                <select id="filter-kesehatan" class="w-full px-2.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Kesehatan</option>
                  <option value="Online">Online</option>
                  <option value="Offline">Offline</option>
                  <option value="SSL Kritis">SSL Kritis</option>
                  <option value="Anomali">Anomali</option>
                  <option value="Dikecualikan">Dikecualikan</option>
                </select>
              </div>

              <div class="lg:col-span-2 flex gap-1.5">
                <select id="filter-siklus" class="flex-1 min-w-0 px-2.5 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Siklus Hidup</option>
                  <option value="Aktif">Aktif</option>
                  <option value="Perlu Evaluasi">Perlu Evaluasi</option>
                  <option value="Kaji Konsolidasi">Kaji Konsolidasi</option>
                  <option value="Diarsipkan">Diarsipkan</option>
                </select>
                <button type="button" id="btn-reset-filters" title="Reset Filter" class="px-2.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0">
                  <i data-lucide="rotate-ccw" class="w-4 h-4"></i>
                </button>
              </div>
            </div>
          </div>

          <!-- Tabel Katalog -->
          <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="px-4 py-3.5">Aplikasi &amp; URL</th>
                    <th class="px-4 py-3.5">OPD &amp; SPBE</th>
                    <th class="px-4 py-3.5">Kepemilikan</th>
                    <th class="px-4 py-3.5">Siklus Hidup</th>
                    <th class="px-4 py-3.5">Kesehatan</th>
                    <th class="px-4 py-3.5">SSL &amp; Latensi</th>
                    <th class="px-4 py-3.5 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody id="table-katalog-body" class="divide-y divide-slate-100 text-sm">
                  <tr>
                    <td colspan="7" class="px-4 py-12 text-center text-slate-400">Memuat katalog aplikasi SPBE...</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span id="katalog-count-info">Menampilkan 0 aplikasi</span>
              <span>Aplikasi Pusat &amp; Non-Web otomatis dikecualikan dari pemindaian HTTP eksternal.</span>
            </div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- VIEW 3: AUDIT KUALITAS DATA & RASIONALISASI SPBE                 -->
        <!-- ================================================================ -->
        <section id="view-audit" class="tab-view hidden space-y-5">

          <!-- Header Audit & Skor Kualitas -->
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
            <div>
              <div class="flex items-center gap-2.5">
                <h3 class="text-base font-bold text-slate-900">Audit Kualitas Data &amp; Rasionalisasi SPBE</h3>
                <span id="audit-quality-pill" class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-cyan-100 text-cyan-800">Skor: 0%</span>
              </div>
              <p class="text-xs text-slate-500 mt-1">
                Dihitung langsung dari database menggunakan deteksi duplikasi, validasi kebersihan metadata, dan algoritma <strong>Cosine + Jaccard Similarity</strong> teks deskripsi.
              </p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <label for="audit-threshold" class="text-xs font-semibold text-slate-600">Ambang Kemiripan:</label>
              <select id="audit-threshold" class="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                <option value="25">25% (Sensitif)</option>
                <option value="35" selected>35% (Standar SPBE)</option>
                <option value="50">50% (Ketat)</option>
              </select>
              <button type="button" id="btn-refresh-audit" class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition">
                <i data-lucide="refresh-cw" class="w-3.5 h-3.5"></i>
                <span>Analisis Ulang</span>
              </button>
            </div>
          </div>

          <!-- Sub-Tabs Audit (A, B, C) -->
          <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div class="border-b border-slate-200 px-4 pt-3 flex flex-wrap gap-2 bg-slate-50/70">
              <button type="button" data-audit-tab="dup" class="audit-subtab px-4 py-2.5 text-xs sm:text-sm font-bold border-b-2 border-emerald-600 text-emerald-700 cursor-pointer flex items-center gap-2">
                <span>Tab A — Duplikasi Katalog</span>
                <span id="audit-count-dup" class="px-2 py-0.5 rounded-full text-[11px] bg-rose-100 text-rose-700">0</span>
              </button>
              <button type="button" data-audit-tab="meta" class="audit-subtab px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-2">
                <span>Tab B — Kebersihan Metadata</span>
                <span id="audit-count-meta" class="px-2 py-0.5 rounded-full text-[11px] bg-amber-100 text-amber-800">0</span>
              </button>
              <button type="button" data-audit-tab="sim" class="audit-subtab px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 border-transparent text-slate-500 hover:text-slate-800 cursor-pointer flex items-center gap-2">
                <span>Tab C — Tumpang Tindih &amp; Rasionalisasi</span>
                <span id="audit-count-sim" class="px-2 py-0.5 rounded-full text-[11px] bg-purple-100 text-purple-800">0</span>
              </button>
            </div>

            <div class="p-5">
              <div id="audit-panel-dup" class="audit-panel space-y-4"></div>
              <div id="audit-panel-meta" class="audit-panel hidden space-y-3"></div>
              <div id="audit-panel-sim" class="audit-panel hidden space-y-4"></div>
            </div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- VIEW 4: TIKET INSIDEN & ESKALASI CSIRT                           -->
        <!-- ================================================================ -->
        <section id="view-insiden" class="tab-view hidden space-y-5">

          <!-- Ringkasan Tiket -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div class="bg-white rounded-2xl border border-rose-200 p-4 shadow-xs">
              <p class="text-[11px] font-bold uppercase text-rose-700">Tiket Terbuka</p>
              <p id="ticket-stat-terbuka" class="text-2xl font-extrabold text-rose-700 mt-1">0</p>
            </div>
            <div class="bg-white rounded-2xl border border-amber-200 p-4 shadow-xs">
              <p class="text-[11px] font-bold uppercase text-amber-800">Ditindaklanjuti</p>
              <p id="ticket-stat-proses" class="text-2xl font-extrabold text-amber-700 mt-1">0</p>
            </div>
            <div class="bg-white rounded-2xl border border-emerald-200 p-4 shadow-xs">
              <p class="text-[11px] font-bold uppercase text-emerald-700">Selesai</p>
              <p id="ticket-stat-selesai" class="text-2xl font-extrabold text-emerald-700 mt-1">0</p>
            </div>
            <div class="bg-white rounded-2xl border border-purple-200 p-4 shadow-xs">
              <p class="text-[11px] font-bold uppercase text-purple-800">Eskalasi CSIRT Aktif</p>
              <p id="ticket-stat-csirt" class="text-2xl font-extrabold text-purple-700 mt-1">0</p>
            </div>
          </div>

          <!-- Filter & Buat Tiket -->
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 class="text-base font-bold text-slate-900">Manajemen Tiket Insiden &amp; Eskalasi</h3>
                <p class="text-xs text-slate-500">Jembatan proaktif ke PIC OPD, Admin Pemdigi, dan Tim BEKASIKAB-CSIRT.</p>
              </div>
              <button type="button" id="btn-create-ticket" class="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-semibold shadow-xs transition cursor-pointer">
                <i data-lucide="plus-circle" class="w-4 h-4"></i>
                <span>Buat Tiket Eskalasi</span>
              </button>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5">
              <div class="lg:col-span-4 relative">
                <span class="absolute inset-y-0 left-0 pl-3 flex items-center text-slate-400">
                  <i data-lucide="search" class="w-4 h-4"></i>
                </span>
                <input type="text" id="filter-ticket-search" placeholder="Cari kode tiket, aplikasi, temuan..." class="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
              </div>
              <div class="lg:col-span-3">
                <select id="filter-ticket-tujuan" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Semua Tujuan Eskalasi</option>
                  <option value="BEKASIKAB-CSIRT">BEKASIKAB-CSIRT</option>
                  <option value="PIC OPD">PIC OPD</option>
                  <option value="Admin Pemdigi">Admin Pemdigi</option>
                </select>
              </div>
              <div class="lg:col-span-3">
                <select id="filter-ticket-status" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Semua Status Tiket</option>
                  <option value="Terbuka">Terbuka</option>
                  <option value="Ditindaklanjuti">Ditindaklanjuti</option>
                  <option value="Selesai">Selesai</option>
                </select>
              </div>
              <div class="lg:col-span-2">
                <select id="filter-ticket-prioritas" class="w-full px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                  <option value="">Semua Prioritas</option>
                  <option value="Tinggi">Tinggi</option>
                  <option value="Sedang">Sedang</option>
                  <option value="Rendah">Rendah</option>
                </select>
              </div>
            </div>
          </div>

          <!-- Daftar Tiket -->
          <div id="tickets-list" class="space-y-3">
            <div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">Memuat tiket insiden...</div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- VIEW 5: LOG PEMANTAUAN                                           -->
        <!-- ================================================================ -->
        <section id="view-logs" class="tab-view hidden space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-base font-bold text-slate-900">Riwayat Pemantauan Multi-Lapis</h3>
              <p class="text-xs text-slate-500">Rekaman historis HTTP code, latensi, DNS, sisa hari SSL, dan deteksi cloaking Chrome vs Googlebot.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="text" id="filter-log-search" placeholder="Cari aplikasi / catatan..." class="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <select id="filter-log-status" class="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                <option value="">Semua Status</option>
                <option value="Online">Online</option>
                <option value="Offline">Offline</option>
                <option value="SSL Kritis">SSL Kritis</option>
                <option value="Anomali">Anomali</option>
              </select>
              <button type="button" id="btn-refresh-logs" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer">
                <i data-lucide="refresh-cw" class="w-4 h-4"></i>
                <span>Muat Ulang</span>
              </button>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="px-4 py-3.5">Waktu Cek</th>
                    <th class="px-4 py-3.5">Aplikasi &amp; OPD</th>
                    <th class="px-4 py-3.5">Status</th>
                    <th class="px-4 py-3.5">HTTP / Latensi</th>
                    <th class="px-4 py-3.5">DNS / SSL</th>
                    <th class="px-4 py-3.5">UA Diff</th>
                    <th class="px-4 py-3.5">Catatan Teknis &amp; Pemicu</th>
                  </tr>
                </thead>
                <tbody id="table-logs-body" class="divide-y divide-slate-100 text-xs">
                  <tr>
                    <td colspan="7" class="px-4 py-10 text-center text-slate-400">Memuat log pemantauan...</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- VIEW 6: AUDIT TRAIL                                              -->
        <!-- ================================================================ -->
        <section id="view-trail" class="tab-view hidden space-y-5">
          <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 class="text-base font-bold text-slate-900">Jejak Aktivitas Pengguna (Audit Trail)</h3>
              <p class="text-xs text-slate-500">Rekam akuntabilitas otomatis untuk setiap aksi login, perubahan katalog, pemindaian, dan eskalasi tiket.</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <input type="text" id="filter-trail-search" placeholder="Cari pengguna / keterangan..." class="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <select id="filter-trail-aksi" class="px-3 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
                <option value="">Semua Aksi</option>
                <option value="LOGIN">LOGIN</option>
                <option value="TAMBAH_APLIKASI">TAMBAH_APLIKASI</option>
                <option value="EDIT_APLIKASI">EDIT_APLIKASI</option>
                <option value="UPDATE_SIKLUS">UPDATE_SIKLUS</option>
                <option value="HAPUS_APLIKASI">HAPUS_APLIKASI</option>
                <option value="RUN_SCAN">RUN_SCAN</option>
                <option value="CREATE_TICKET">CREATE_TICKET</option>
                <option value="UPDATE_TICKET">UPDATE_TICKET</option>
                <option value="EXPORT_CSV">EXPORT_CSV</option>
                <option value="CETAK_LAPORAN">CETAK_LAPORAN</option>
              </select>
              <button type="button" id="btn-refresh-trail" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer">
                <i data-lucide="refresh-cw" class="w-4 h-4"></i>
                <span>Muat Ulang</span>
              </button>
            </div>
          </div>

          <div class="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th class="px-4 py-3.5">Waktu</th>
                    <th class="px-4 py-3.5">Pengguna</th>
                    <th class="px-4 py-3.5">Aksi</th>
                    <th class="px-4 py-3.5">Entitas</th>
                    <th class="px-4 py-3.5">Keterangan Aktivitas</th>
                  </tr>
                </thead>
                <tbody id="table-trail-body" class="divide-y divide-slate-100 text-xs">
                  <tr>
                    <td colspan="5" class="px-4 py-10 text-center text-slate-400">Memuat jejak aktivitas...</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </section>

        <!-- ================================================================ -->
        <!-- VIEW 7: LAPORAN EKSEKUTIF                                        -->
        <!-- ================================================================ -->
        <section id="view-laporan" class="tab-view hidden space-y-6">
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <!-- Kartu Laporan PDF -->
            <div class="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5">
              <div>
                <div class="w-12 h-12 rounded-2xl bg-[#0B192C] text-emerald-400 flex items-center justify-center mb-4">
                  <i data-lucide="printer" class="w-6 h-6"></i>
                </div>
                <h3 class="text-lg font-extrabold text-slate-900">Laporan Eksekutif Siap Cetak / PDF</h3>
                <p class="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Dokumen resmi berkop <strong>Pemerintah Kabupaten Bekasi — Diskominfosantik</strong> yang disusun otomatis dari data terbaru database.
                </p>
                <ul class="mt-4 space-y-2 text-xs text-slate-600">
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Ringkasan Eksekutif &amp; Skor Kesehatan Layanan Lokal</li>
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Tabel Rekap Aplikasi Bermasalah (Anomali, Offline, SSL Kritis)</li>
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Temuan Audit Duplikasi, Metadata, &amp; Konsolidasi SPBE</li>
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Rekap Tiket Eskalasi Aktif &amp; Blok Tanda Tangan Resmi</li>
                </ul>
              </div>
              <a href="cetak_laporan.php" target="_blank" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-sm font-semibold transition">
                <i data-lucide="external-link" class="w-4 h-4"></i>
                <span>Buka Pratinjau Laporan &amp; Simpan PDF</span>
              </a>
            </div>

            <!-- Kartu Export CSV -->
            <div class="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs flex flex-col justify-between gap-5">
              <div>
                <div class="w-12 h-12 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center mb-4">
                  <i data-lucide="file-spreadsheet" class="w-6 h-6"></i>
                </div>
                <h3 class="text-lg font-extrabold text-slate-900">Ekspor Dataset Katalog SPBE (CSV / Excel)</h3>
                <p class="text-sm text-slate-600 mt-1.5 leading-relaxed">
                  Unduh seluruh data inventaris aplikasi dalam format <code>.csv</code> ber-encoding UTF-8 BOM sehingga langsung rapi saat dibuka di Microsoft Excel atau Google Sheets.
                </p>
                <ul class="mt-4 space-y-2 text-xs text-slate-600">
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Lengkap 24 kolom: OPD, Kategori SPBE, Kepemilikan, Siklus, PIC</li>
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Status Kesehatan, HTTP Code, Latensi, DNS, &amp; Sisa Hari SSL</li>
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Indikasi Cloaking (User-Agent Diff) &amp; Catatan Teknis Terakhir</li>
                  <li class="flex items-center gap-2"><i data-lucide="check" class="w-4 h-4 text-emerald-600"></i> Cakupan data otomatis mengikuti peran RBAC pengguna</li>
                </ul>
              </div>
              <a href="export_csv.php" class="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold transition">
                <i data-lucide="download" class="w-4 h-4"></i>
                <span>Unduh File CSV Sekarang</span>
              </a>
            </div>
          </div>
        </section>

      </main>
    </div>
  </div>

  <!-- ====================================================================== -->
  <!-- MODAL 1: TAMBAH / EDIT APLIKASI                                        -->
  <!-- ====================================================================== -->
  <div id="modal-app-form" class="app-modal fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden">
      <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 id="modal-app-title" class="text-lg font-bold text-slate-900">Tambah Aplikasi SPBE</h3>
          <p class="text-xs text-slate-500">Lengkapi metadata inventaris, klasifikasi kepemilikan, dan skenario simulasi.</p>
        </div>
        <button type="button" class="btn-close-modal p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" data-target="modal-app-form">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>
      </div>

      <form id="form-aplikasi" class="p-6 overflow-y-auto space-y-4">
        <input type="hidden" id="app-id">

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label for="app-nama" class="block text-xs font-semibold text-slate-700 mb-1">Nama Aplikasi *</label>
            <input type="text" id="app-nama" required placeholder="Contoh: Bebunge V2" class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
          </div>

          <div>
            <label for="app-opd" class="block text-xs font-semibold text-slate-700 mb-1">OPD Pemilik *</label>
            <select id="app-opd" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="">-- Pilih OPD --</option>
            </select>
          </div>

          <div class="sm:col-span-2">
            <label for="app-url" class="block text-xs font-semibold text-slate-700 mb-1">URL Aplikasi (kosongkan jika Non-Web)</label>
            <input type="url" id="app-url" placeholder="https://layanan.bekasikab.go.id" class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
          </div>

          <div>
            <label for="app-kategori" class="block text-xs font-semibold text-slate-700 mb-1">Kategori SPBE *</label>
            <select id="app-kategori" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Layanan Publik">Layanan Publik</option>
              <option value="Administrasi Pemerintahan">Administrasi Pemerintahan</option>
            </select>
          </div>

          <div>
            <label for="app-kepemilikan" class="block text-xs font-semibold text-slate-700 mb-1">Kepemilikan *</label>
            <select id="app-kepemilikan" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Lokal Pemkab">Lokal Pemkab</option>
              <option value="Aplikasi Pusat">Aplikasi Pusat (Kementerian/Nasional)</option>
              <option value="Non-Web">Non-Web (Desktop/Mobile)</option>
            </select>
          </div>

          <div>
            <label for="app-lingkup" class="block text-xs font-semibold text-slate-700 mb-1">Lingkup Akses *</label>
            <select id="app-lingkup" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Publik">Publik (Internet)</option>
              <option value="Intranet">Intranet (Internal Pemda)</option>
              <option value="Desktop/Mobile">Desktop/Mobile</option>
            </select>
          </div>

          <div>
            <label for="app-siklus" class="block text-xs font-semibold text-slate-700 mb-1">Status Siklus Hidup (BABA) *</label>
            <select id="app-siklus" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Aktif">Aktif</option>
              <option value="Perlu Evaluasi">Perlu Evaluasi</option>
              <option value="Kaji Konsolidasi">Kaji Konsolidasi</option>
              <option value="Diarsipkan">Diarsipkan</option>
            </select>
          </div>

          <div>
            <label for="app-pic-nama" class="block text-xs font-semibold text-slate-700 mb-1">Nama PIC Aplikasi</label>
            <input type="text" id="app-pic-nama" placeholder="Nama penanggung jawab teknis" class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
          </div>

          <div>
            <label for="app-pic-kontak" class="block text-xs font-semibold text-slate-700 mb-1">Kontak PIC (HP / Surel)</label>
            <input type="text" id="app-pic-kontak" placeholder="0812-xxxx-xxxx" class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
          </div>

          <div>
            <label for="app-tahun" class="block text-xs font-semibold text-slate-700 mb-1">Tahun Rilis *</label>
            <input type="number" id="app-tahun" min="2000" max="2035" value="2025" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600">
          </div>

          <div>
            <label for="app-sumber" class="block text-xs font-semibold text-slate-700 mb-1">Sumber Katalog *</label>
            <select id="app-sumber" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Pemdigi">Pemdigi</option>
              <option value="Inventaris Internal">Inventaris Internal</option>
            </select>
          </div>

          <div class="sm:col-span-2">
            <label for="app-mode" class="block text-xs font-semibold text-slate-700 mb-1">Skenario Mode Simulasi Pemindaian *</label>
            <select id="app-mode" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="normal">Normal — Online (HTTP 200, SSL Valid, Bersih)</option>
              <option value="down_503">Downtime — Offline (HTTP 503 Service Unavailable)</option>
              <option value="broken_link">Broken Link — Offline (HTTP 404 Not Found)</option>
              <option value="ssl_expiring">SSL Hampir Habis — SSL Kritis (&lt; 14 hari)</option>
              <option value="ssl_expired">SSL Kedaluwarsa — SSL Kritis (Expired)</option>
              <option value="anomali_cloaking">Anomali Cloaking — Chrome vs Googlebot Berbeda (SEO Poisoning)</option>
              <option value="anomali_defacement">Anomali Defacement — Perubahan Hash DOM &amp; Redirect Eksternal</option>
              <option value="excluded">Dikecualikan — Aplikasi Pusat / Non-Web / Intranet</option>
            </select>
          </div>

          <div class="sm:col-span-2">
            <label for="app-deskripsi" class="block text-xs font-semibold text-slate-700 mb-1">Deskripsi Fungsi Aplikasi * <span class="font-normal text-slate-400">(dianalisis otomatis oleh mesin kemiripan teks Audit Konsolidasi)</span></label>
            <textarea id="app-deskripsi" rows="3" required placeholder="Jelaskan fungsi utama layanan aplikasi secara jelas..." class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600"></textarea>
          </div>
        </div>

        <div class="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button type="button" class="btn-close-modal px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer" data-target="modal-app-form">Batal</button>
          <button type="submit" id="btn-submit-app" class="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-sm font-semibold transition cursor-pointer">
            <i data-lucide="save" class="w-4 h-4"></i>
            <span>Simpan Aplikasi</span>
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- ====================================================================== -->
  <!-- MODAL 2: DETAIL TEKNIS APLIKASI, SSL, CLOAKING & RIWAYAT               -->
  <!-- ====================================================================== -->
  <div id="modal-detail" class="app-modal fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
      <div class="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div class="min-w-0">
          <div class="flex items-center gap-2">
            <h3 id="detail-nama" class="text-lg font-extrabold text-slate-900 truncate">Detail Aplikasi</h3>
            <span id="detail-status-pill"></span>
          </div>
          <a id="detail-url" href="#" target="_blank" rel="noopener noreferrer" class="text-xs text-emerald-700 hover:underline break-all"></a>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <button type="button" id="btn-detail-scan" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer">
            <i data-lucide="activity" class="w-3.5 h-3.5"></i>
            <span>Pindai Sekarang</span>
          </button>
          <button type="button" id="btn-detail-escalate" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer">
            <i data-lucide="shield-alert" class="w-3.5 h-3.5"></i>
            <span>Eskalasi Tiket</span>
          </button>
          <button type="button" class="btn-close-modal p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" data-target="modal-detail">
            <i data-lucide="x" class="w-5 h-5"></i>
          </button>
        </div>
      </div>

      <div class="p-6 overflow-y-auto space-y-5">
        <!-- Kotak Peringatan Anomali / Gangguan -->
        <div id="detail-alert-box" class="hidden rounded-2xl p-4 border"></div>

        <!-- Metrik Teknis Multi-Lapis -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-semibold text-slate-500">HTTP &amp; Latensi</p>
            <p id="detail-http-latency" class="text-sm font-extrabold text-slate-900 mt-1">-</p>
            <p id="detail-last-check" class="text-[11px] text-slate-500 mt-1">-</p>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-semibold text-slate-500">Status DNS</p>
            <p id="detail-dns" class="text-sm font-extrabold text-slate-900 mt-1">-</p>
            <p id="detail-lingkup" class="text-[11px] text-slate-500 mt-1">-</p>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-semibold text-slate-500">Sertifikat SSL/TLS</p>
            <p id="detail-ssl-text" class="text-sm font-extrabold text-slate-900 mt-1">-</p>
            <div class="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden mt-2">
              <div id="detail-ssl-bar" class="h-full bg-emerald-500 transition-all" style="width: 0%"></div>
            </div>
          </div>
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <p class="text-[11px] font-semibold text-slate-500">Chrome vs Googlebot</p>
            <p id="detail-ua-diff" class="text-sm font-extrabold text-slate-900 mt-1">-</p>
            <p class="text-[11px] text-slate-500 mt-1">Deteksi Cloaking / SEO</p>
          </div>
        </div>

        <!-- Metadata SPBE -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs bg-slate-50/70 rounded-xl p-4 border border-slate-200">
          <div>
            <p class="text-slate-500">OPD Pemilik</p>
            <p id="detail-opd" class="font-bold text-slate-900 mt-0.5">-</p>
            <p id="detail-opd-kontak" class="text-slate-500 mt-0.5">-</p>
          </div>
          <div>
            <p class="text-slate-500">Klasifikasi SPBE &amp; Siklus</p>
            <p id="detail-spbe" class="font-bold text-slate-900 mt-0.5">-</p>
            <p id="detail-sumber" class="text-slate-500 mt-0.5">-</p>
          </div>
          <div>
            <p class="text-slate-500">PIC Aplikasi</p>
            <p id="detail-pic" class="font-bold text-slate-900 mt-0.5">-</p>
            <p id="detail-pic-kontak" class="text-slate-500 mt-0.5">-</p>
          </div>
          <div class="sm:col-span-3 pt-2.5 border-t border-slate-200">
            <p class="text-slate-500">Deskripsi Layanan</p>
            <p id="detail-deskripsi" class="text-slate-700 mt-1 leading-relaxed">-</p>
          </div>
        </div>

        <!-- Riwayat Log Aplikasi -->
        <div>
          <h4 class="text-sm font-bold text-slate-900 mb-2 flex items-center gap-2">
            <i data-lucide="history" class="w-4 h-4 text-emerald-600"></i>
            <span>Riwayat Pemantauan Aplikasi Ini</span>
          </h4>
          <div class="border border-slate-200 rounded-xl overflow-hidden">
            <div class="overflow-x-auto max-h-56">
              <table class="w-full text-left border-collapse text-xs">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                    <th class="px-3 py-2">Waktu</th>
                    <th class="px-3 py-2">Hasil</th>
                    <th class="px-3 py-2">HTTP / ms</th>
                    <th class="px-3 py-2">SSL / UA</th>
                    <th class="px-3 py-2">Catatan Teknis</th>
                  </tr>
                </thead>
                <tbody id="detail-logs-body" class="divide-y divide-slate-100">
                  <tr><td colspan="5" class="px-3 py-6 text-center text-slate-400">Memuat riwayat...</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>

  <!-- ====================================================================== -->
  <!-- MODAL 3: BUAT TIKET INSIDEN & ESKALASI                                 -->
  <!-- ====================================================================== -->
  <div id="modal-ticket-create" class="app-modal fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
      <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 class="text-lg font-bold text-slate-900">Buat Tiket Insiden &amp; Eskalasi</h3>
          <p class="text-xs text-slate-500">Teruskan temuan gangguan/anomali ke PIC OPD, Admin Pemdigi, atau BEKASIKAB-CSIRT.</p>
        </div>
        <button type="button" class="btn-close-modal p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" data-target="modal-ticket-create">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>
      </div>

      <form id="form-ticket-create" class="p-6 space-y-4">
        <div>
          <label for="tk-app" class="block text-xs font-semibold text-slate-700 mb-1">Aplikasi Terdampak *</label>
          <select id="tk-app" required class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
            <option value="">-- Pilih Aplikasi --</option>
          </select>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="tk-jenis" class="block text-xs font-semibold text-slate-700 mb-1">Jenis Insiden *</label>
            <select id="tk-jenis" required class="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Downtime">Downtime</option>
              <option value="SSL Kedaluwarsa">SSL Kedaluwarsa</option>
              <option value="Anomali Keamanan">Anomali Keamanan</option>
              <option value="Broken Link">Broken Link</option>
              <option value="Audit Data">Audit Data</option>
            </select>
          </div>
          <div>
            <label for="tk-prioritas" class="block text-xs font-semibold text-slate-700 mb-1">Prioritas *</label>
            <select id="tk-prioritas" required class="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Tinggi">Tinggi</option>
              <option value="Sedang">Sedang</option>
              <option value="Rendah">Rendah</option>
            </select>
          </div>
          <div>
            <label for="tk-tujuan" class="block text-xs font-semibold text-slate-700 mb-1">Tujuan Eskalasi *</label>
            <select id="tk-tujuan" required class="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="PIC OPD">PIC OPD</option>
              <option value="BEKASIKAB-CSIRT">BEKASIKAB-CSIRT</option>
              <option value="Admin Pemdigi">Admin Pemdigi</option>
            </select>
          </div>
        </div>

        <div>
          <label for="tk-ringkasan" class="block text-xs font-semibold text-slate-700 mb-1">Ringkasan Temuan *</label>
          <textarea id="tk-ringkasan" rows="4" required placeholder="Uraikan temuan teknis, kode HTTP, atau anomali yang perlu ditindaklanjuti..." class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600"></textarea>
        </div>

        <div class="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <button type="button" class="btn-close-modal px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer" data-target="modal-ticket-create">Batal</button>
          <button type="submit" id="btn-submit-ticket" class="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer">
            <i data-lucide="send" class="w-4 h-4"></i>
            <span>Kirim Eskalasi</span>
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- ====================================================================== -->
  <!-- MODAL 4: UPDATE PROGRES TIKET INSIDEN                                  -->
  <!-- ====================================================================== -->
  <div id="modal-ticket-update" class="app-modal fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
      <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <div>
          <h3 id="upd-tk-title" class="text-lg font-bold text-slate-900">Tindak Lanjuti Tiket</h3>
          <p id="upd-tk-sub" class="text-xs text-slate-500">-</p>
        </div>
        <button type="button" class="btn-close-modal p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer" data-target="modal-ticket-update">
          <i data-lucide="x" class="w-5 h-5"></i>
        </button>
      </div>

      <form id="form-ticket-update" class="p-6 space-y-4">
        <input type="hidden" id="upd-tk-id">

        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
          <p class="font-bold text-slate-900 mb-1">Ringkasan Temuan Awal:</p>
          <p id="upd-tk-ringkasan">-</p>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label for="upd-tk-status" class="block text-xs font-semibold text-slate-700 mb-1">Status Tiket *</label>
            <select id="upd-tk-status" required class="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Terbuka">Terbuka</option>
              <option value="Ditindaklanjuti">Ditindaklanjuti</option>
              <option value="Selesai">Selesai</option>
            </select>
          </div>
          <div>
            <label for="upd-tk-prioritas" class="block text-xs font-semibold text-slate-700 mb-1">Prioritas *</label>
            <select id="upd-tk-prioritas" required class="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="Tinggi">Tinggi</option>
              <option value="Sedang">Sedang</option>
              <option value="Rendah">Rendah</option>
            </select>
          </div>
          <div>
            <label for="upd-tk-tujuan" class="block text-xs font-semibold text-slate-700 mb-1">Tujuan Eskalasi *</label>
            <select id="upd-tk-tujuan" required class="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600">
              <option value="PIC OPD">PIC OPD</option>
              <option value="BEKASIKAB-CSIRT">BEKASIKAB-CSIRT</option>
              <option value="Admin Pemdigi">Admin Pemdigi</option>
            </select>
          </div>
        </div>

        <div>
          <label for="upd-tk-catatan" class="block text-xs font-semibold text-slate-700 mb-1">Catatan Tindak Lanjut / Penyelesaian</label>
          <textarea id="upd-tk-catatan" rows="4" placeholder="Tuliskan langkah mitigasi, hasil koordinasi OPD/CSIRT, atau keterangan penyelesaian..." class="w-full px-3.5 py-2 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600"></textarea>
        </div>

        <div class="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
          <button type="button" class="btn-close-modal px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer" data-target="modal-ticket-update">Batal</button>
          <button type="submit" id="btn-submit-ticket-upd" class="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer">
            <i data-lucide="check-circle-2" class="w-4 h-4"></i>
            <span>Simpan Progres</span>
          </button>
        </div>
      </form>
    </div>
  </div>

  <!-- ====================================================================== -->
  <!-- MODAL 5: KONFIRMASI HAPUS APLIKASI                                     -->
  <!-- ====================================================================== -->
  <div id="modal-delete" class="app-modal fixed inset-0 z-50 hidden items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
    <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-6">
      <div class="flex items-start gap-3.5">
        <div class="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
          <i data-lucide="trash-2" class="w-5 h-5"></i>
        </div>
        <div>
          <h3 class="text-base font-bold text-slate-900">Hapus Aplikasi dari Katalog?</h3>
          <p id="delete-confirm-text" class="text-sm text-slate-600 mt-1">Data aplikasi beserta riwayat log dan tiket terkait akan dihapus permanen.</p>
        </div>
      </div>
      <div class="mt-6 flex items-center justify-end gap-2.5">
        <button type="button" class="btn-close-modal px-4 py-2 rounded-xl border border-slate-300 text-slate-700 hover:bg-slate-50 text-sm font-medium cursor-pointer" data-target="modal-delete">Batal</button>
        <button type="button" id="btn-confirm-delete" class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold cursor-pointer">Ya, Hapus Permanen</button>
      </div>
    </div>
  </div>

  <script>
    window.APPPULSE_USER = <?= $initialUserJson ?>;
  </script>
  <script src="assets/app.js"></script>
</body>
</html>
