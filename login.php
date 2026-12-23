<?php
/**
 * Halaman Login — AppPulse (Diskominfosantik Kabupaten Bekasi)
 * Mendukung 3 Role RBAC: admin_kominfo, tim_csirt, operator_opd
 */

declare(strict_types=1);

require_once __DIR__ . '/config/database.php';
ensure_session_started();

if (!empty($_SESSION['user_id'])) {
    header('Location: index.php');
    exit;
}

$error = '';
$usernameInput = '';

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $usernameInput = trim((string) ($_POST['username'] ?? ''));
    $passwordInput = (string) ($_POST['password'] ?? '');

    if ($usernameInput === '' || $passwordInput === '') {
        $error = 'Username dan password wajib diisi.';
    } else {
        $stmt = $pdo->prepare('
            SELECT u.id, u.username, u.password_hash, u.nama_lengkap, u.role, u.opd_id, o.singkatan AS opd_singkatan
            FROM users u
            LEFT JOIN opd o ON o.id = u.opd_id
            WHERE u.username = :username
            LIMIT 1
        ');
        $stmt->execute([':username' => $usernameInput]);
        $user = $stmt->fetch();

        if ($user && password_verify($passwordInput, (string) $user['password_hash'])) {
            session_regenerate_id(true);
            $_SESSION['user_id']       = (int) $user['id'];
            $_SESSION['username']      = (string) $user['username'];
            $_SESSION['nama_lengkap']  = (string) $user['nama_lengkap'];
            $_SESSION['role']          = (string) $user['role'];
            $_SESSION['opd_id']        = $user['opd_id'] !== null ? (int) $user['opd_id'] : null;
            $_SESSION['opd_singkatan'] = (string) ($user['opd_singkatan'] ?? '');

            record_audit_log(
                $pdo,
                (int) $user['id'],
                'LOGIN',
                'users',
                sprintf('Pengguna %s (%s) berhasil masuk ke AppPulse.', $user['nama_lengkap'], role_label((string) $user['role']))
            );

            header('Location: index.php');
            exit;
        }

        $error = 'Username atau password tidak sesuai. Silakan periksa kembali.';
    }
}
?>
<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Masuk — AppPulse | Diskominfosantik Kabupaten Bekasi</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <script src="https://cdn.tailwindcss.com"></script>
  <script src="https://unpkg.com/lucide@latest"></script>
  <style>
    body { font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif; }
  </style>
</head>
<body class="min-h-screen bg-slate-100 text-slate-800 flex items-center justify-center p-4">

  <div class="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-3xl shadow-xl border border-slate-200 overflow-hidden">

    <!-- Panel Kiri: Identitas AppPulse & Posisi Bisnis SPBE -->
    <div class="lg:col-span-5 bg-[#0B192C] text-white p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
      <div class="absolute -top-20 -right-20 w-56 h-56 rounded-full bg-emerald-500/10 blur-3xl pointer-events-none"></div>
      <div class="absolute -bottom-24 -left-16 w-60 h-60 rounded-full bg-cyan-500/10 blur-3xl pointer-events-none"></div>

      <div class="relative z-10">
        <div class="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-xs font-semibold mb-7">
          <span class="relative flex h-2 w-2">
            <span class="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
            <span class="relative inline-flex rounded-full h-2 w-2 bg-emerald-400"></span>
          </span>
          Prototype Standalone — Mode Simulasi Aman
        </div>

        <div class="flex items-center gap-3.5 mb-5">
          <div class="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500/25 to-cyan-500/25 border border-emerald-400/40 flex items-center justify-center shrink-0">
            <i data-lucide="activity" class="w-6 h-6 text-emerald-400"></i>
          </div>
          <div>
            <h1 class="text-2xl font-extrabold tracking-tight leading-none">AppPulse</h1>
            <p class="text-xs text-cyan-300 font-medium mt-1">Bekasi Digital Service Governance &amp; Health Monitor</p>
          </div>
        </div>

        <p class="text-sm text-slate-300 leading-relaxed mb-6">
          Ruang kendali operasional *back-office* Diskominfosantik Kabupaten Bekasi untuk tata kelola katalog SPBE, audit duplikasi/konsolidasi, dan pemantauan kesehatan layanan digital.
        </p>

        <div class="space-y-3 text-xs text-slate-300">
          <div class="flex items-start gap-2.5 bg-white/5 border border-white/10 rounded-xl p-3">
            <i data-lucide="database-zap" class="w-4 h-4 text-emerald-400 mt-0.5 shrink-0"></i>
            <div>
              <p class="font-semibold text-white">Pendamping Pemdigi</p>
              <p class="text-slate-400 mt-0.5">Menjaga kualitas katalog, PIC lengkap, bebas duplikasi &amp; salah deskripsi.</p>
            </div>
          </div>
          <div class="flex items-start gap-2.5 bg-white/5 border border-white/10 rounded-xl p-3">
            <i data-lucide="git-merge" class="w-4 h-4 text-cyan-400 mt-0.5 shrink-0"></i>
            <div>
              <p class="font-semibold text-white">Selaras BABA</p>
              <p class="text-slate-400 mt-0.5">Mengelola siklus hidup aplikasi pasca-registrasi hingga kajian konsolidasi SPBE.</p>
            </div>
          </div>
          <div class="flex items-start gap-2.5 bg-white/5 border border-white/10 rounded-xl p-3">
            <i data-lucide="shield-alert" class="w-4 h-4 text-purple-400 mt-0.5 shrink-0"></i>
            <div>
              <p class="font-semibold text-white">Jembatan ke SIMONAS / BEKASIKAB-CSIRT</p>
              <p class="text-slate-400 mt-0.5">Deteksi dini downtime, SSL kritis, &amp; anomali cloaking dengan eskalasi tiket.</p>
            </div>
          </div>
        </div>
      </div>

      <div class="relative z-10 mt-8 pt-5 border-t border-white/10 text-[11px] text-slate-400 flex items-center justify-between">
        <span>Diskominfosantik Kab. Bekasi</span>
        <span>v2.0 SPBE Suite</span>
      </div>
    </div>

    <!-- Panel Kanan: Form Login & Quick-Fill 3 Role Demo -->
    <div class="lg:col-span-7 p-8 sm:p-10 flex flex-col justify-center">
      <div class="mb-6">
        <h2 class="text-2xl font-extrabold text-slate-900 tracking-tight">Masuk ke Workspace</h2>
        <p class="text-sm text-slate-500 mt-1">Akses disesuaikan otomatis berdasarkan peran RBAC instansi Anda.</p>
      </div>

      <?php if ($error !== ''): ?>
        <div class="mb-5 flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          <i data-lucide="alert-circle" class="w-4 h-4 mt-0.5 shrink-0"></i>
          <span><?= htmlspecialchars($error, ENT_QUOTES, 'UTF-8') ?></span>
        </div>
      <?php endif; ?>

      <form method="POST" action="login.php" class="space-y-4">
        <div>
          <label for="username" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Username</label>
          <div class="relative">
            <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
              <i data-lucide="user" class="w-4 h-4"></i>
            </span>
            <input
              type="text"
              id="username"
              name="username"
              value="<?= htmlspecialchars($usernameInput, ENT_QUOTES, 'UTF-8') ?>"
              required
              autocomplete="username"
              placeholder="Masukkan username akun"
              class="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 transition"
            >
          </div>
        </div>

        <div>
          <label for="password" class="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">Password</label>
          <div class="relative">
            <span class="absolute inset-y-0 left-0 pl-3.5 flex items-center text-slate-400">
              <i data-lucide="lock" class="w-4 h-4"></i>
            </span>
            <input
              type="password"
              id="password"
              name="password"
              required
              autocomplete="current-password"
              placeholder="Masukkan password"
              class="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-600 focus:border-emerald-600 transition"
            >
          </div>
        </div>

        <button
          type="submit"
          class="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
        >
          <i data-lucide="log-in" class="w-4 h-4"></i>
          <span>Masuk ke AppPulse</span>
        </button>
      </form>

      <!-- Kotak Quick-Fill 3 Akun Demo RBAC -->
      <div class="mt-7 p-4 rounded-2xl bg-slate-50 border border-slate-200">
        <div class="flex items-center gap-2 mb-3">
          <i data-lucide="sparkles" class="w-4 h-4 text-emerald-600"></i>
          <span class="text-xs font-bold uppercase tracking-wider text-slate-700">Isi Cepat Akun Demo (3 Role RBAC)</span>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          <button
            type="button"
            class="btn-quick-fill text-left p-3 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200 hover:border-emerald-300 transition cursor-pointer"
            data-user="admin"
            data-pass="admin123"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-900">Super Admin</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">Full</span>
            </div>
            <p class="text-[11px] text-slate-500 mt-1 font-mono">admin / admin123</p>
            <p class="text-[10px] text-slate-400 mt-0.5">Diskominfosantik</p>
          </button>

          <button
            type="button"
            class="btn-quick-fill text-left p-3 rounded-xl bg-white hover:bg-purple-50 border border-slate-200 hover:border-purple-300 transition cursor-pointer"
            data-user="csirt"
            data-pass="csirt123"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-900">Tim CSIRT</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-purple-100 text-purple-800">SecOps</span>
            </div>
            <p class="text-[11px] text-slate-500 mt-1 font-mono">csirt / csirt123</p>
            <p class="text-[10px] text-slate-400 mt-0.5">BEKASIKAB-CSIRT</p>
          </button>

          <button
            type="button"
            class="btn-quick-fill text-left p-3 rounded-xl bg-white hover:bg-cyan-50 border border-slate-200 hover:border-cyan-300 transition cursor-pointer"
            data-user="opd_dpmptsp"
            data-pass="opd123"
          >
            <div class="flex items-center justify-between">
              <span class="text-xs font-bold text-slate-900">Operator OPD</span>
              <span class="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-cyan-100 text-cyan-800">DPMPTSP</span>
            </div>
            <p class="text-[11px] text-slate-500 mt-1 font-mono">opd_dpmptsp / opd123</p>
            <p class="text-[10px] text-slate-400 mt-0.5">Scope 1 OPD</p>
          </button>
        </div>
      </div>
    </div>
  </div>

  <script>
    if (window.lucide) lucide.createIcons();
    document.querySelectorAll('.btn-quick-fill').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.getElementById('username').value = btn.dataset.user || '';
        document.getElementById('password').value = btn.dataset.pass || '';
        document.getElementById('username').focus();
      });
    });
  </script>
</body>
</html>
