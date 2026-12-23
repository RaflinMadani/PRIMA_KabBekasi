/**
 * AppPulse — Frontend SPA Controller (Vanilla JS ES6+)
 * Diskominfosantik Kabupaten Bekasi
 */

(() => {
  'use strict';

  const userCtx = window.APPPULSE_USER || {
    role: 'operator_opd',
    opd_id: null,
    can_manage_catalog: false,
  };

  const state = {
    activeTab: 'dashboard',
    activeAuditSubTab: 'dup',
    dashboard: null,
    opdList: [],
    apps: [],
    auditData: null,
    tickets: [],
    logs: [],
    trail: [],
    activeDetailId: null,
    pendingDeleteId: null,
    justCheckedIds: new Set(),
    isScanningAll: false,
    chartOpd: null,
    chartKepemilikan: null,
    searchDebounce: null,
  };

  // --------------------------------------------------------------------------
  // Utilitas Umum & Sanitasi XSS
  // --------------------------------------------------------------------------
  function escapeHtml(value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(url) {
    const val = String(url || '').trim();
    return /^https?:\/\//i.test(val) ? val : '#';
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function formatDateTime(dtStr, isJustNow = false) {
    if (isJustNow) return 'Baru saja';
    if (!dtStr) return '—';
    const d = new Date(String(dtStr).replace(' ', 'T'));
    if (Number.isNaN(d.getTime())) return dtStr;
    const pad = (n) => String(n).padStart(2, '0');
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    return `${pad(d.getDate())} ${months[d.getMonth()]} ${d.getFullYear()}, ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function renderIcons() {
    if (window.lucide) {
      window.lucide.createIcons();
    }
  }

  function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const styles = {
      success: 'bg-emerald-950 text-white border-emerald-700',
      error: 'bg-rose-950 text-white border-rose-700',
      warning: 'bg-amber-950 text-white border-amber-700',
      purple: 'bg-purple-950 text-white border-purple-700',
      info: 'bg-[#0B192C] text-white border-slate-700',
    };
    const icons = {
      success: 'check-circle-2',
      error: 'x-circle',
      warning: 'alert-triangle',
      purple: 'shield-alert',
      info: 'info',
    };

    const el = document.createElement('div');
    el.className = `pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-xl border shadow-lg text-xs sm:text-sm transition-all duration-200 ${styles[type] || styles.info}`;
    el.innerHTML = `
      <i data-lucide="${icons[type] || icons.info}" class="w-4 h-4 mt-0.5 shrink-0"></i>
      <div class="flex-1 leading-snug">${escapeHtml(message)}</div>
    `;
    container.appendChild(el);
    renderIcons();

    setTimeout(() => {
      el.classList.add('opacity-0', 'translate-x-2');
      setTimeout(() => el.remove(), 220);
    }, 3800);
  }

  async function apiFetch(url, options = {}) {
    const resp = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
      ...options,
    });

    if (resp.status === 401) {
      window.location.href = 'login.php';
      throw new Error('Sesi berakhir.');
    }

    const payload = await resp.json();
    if (!resp.ok || !payload.success) {
      throw new Error(payload.message || 'Permintaan ke server gagal.');
    }
    return payload;
  }

  // --------------------------------------------------------------------------
  // Badge Renderers (Semantik Warna Konsisten)
  // --------------------------------------------------------------------------
  function renderHealthBadge(status, httpCode = null) {
    const codeSuffix = httpCode ? ` (${escapeHtml(httpCode)})` : '';
    switch (status) {
      case 'Online':
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Online${codeSuffix}</span>`;
      case 'SSL Kritis':
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300"><span class="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>SSL Kritis${codeSuffix}</span>`;
      case 'Offline':
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>Offline${codeSuffix}</span>`;
      case 'Anomali':
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-900 border border-purple-300"><span class="w-1.5 h-1.5 rounded-full bg-purple-600 animate-ping"></span>Anomali${codeSuffix}</span>`;
      default:
        return `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200"><span class="w-1.5 h-1.5 rounded-full bg-slate-400"></span>Dikecualikan</span>`;
    }
  }

  function renderSiklusBadge(siklus) {
    switch (siklus) {
      case 'Aktif':
        return `<span class="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">Aktif</span>`;
      case 'Perlu Evaluasi':
        return `<span class="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">Perlu Evaluasi</span>`;
      case 'Kaji Konsolidasi':
        return `<span class="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold bg-purple-50 text-purple-800 border border-purple-200">Kaji Konsolidasi</span>`;
      default:
        return `<span class="inline-flex px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-200 text-slate-600">Diarsipkan</span>`;
    }
  }

  function renderTicketStatusBadge(status) {
    if (status === 'Terbuka') {
      return `<span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">Terbuka</span>`;
    }
    if (status === 'Ditindaklanjuti') {
      return `<span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">Ditindaklanjuti</span>`;
    }
    return `<span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">Selesai</span>`;
  }

  function renderPriorityBadge(prio) {
    if (prio === 'Tinggi') {
      return `<span class="inline-flex px-2 py-0.5 rounded text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200">Tinggi</span>`;
    }
    if (prio === 'Sedang') {
      return `<span class="inline-flex px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">Sedang</span>`;
    }
    return `<span class="inline-flex px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-600 border border-slate-200">Rendah</span>`;
  }

  function renderEscalationBadge(tujuan) {
    if (tujuan === 'BEKASIKAB-CSIRT') {
      return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-purple-100 text-purple-900 border border-purple-200"><i data-lucide="shield-alert" class="w-3 h-3"></i>BEKASIKAB-CSIRT</span>`;
    }
    if (tujuan === 'Admin Pemdigi') {
      return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-cyan-100 text-cyan-900 border border-cyan-200"><i data-lucide="database" class="w-3 h-3"></i>Admin Pemdigi</span>`;
    }
    return `<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200"><i data-lucide="building-2" class="w-3 h-3"></i>PIC OPD</span>`;
  }

  // --------------------------------------------------------------------------
  // Navigasi 7 Menu Utama & Sidebar Responsif
  // --------------------------------------------------------------------------
  const TAB_META = {
    dashboard: {
      title: 'Executive Dashboard',
      subtitle: 'Ringkasan tata kelola katalog SPBE, kualitas data, dan kesehatan layanan Kabupaten Bekasi',
    },
    katalog: {
      title: 'Katalog Inventaris SPBE',
      subtitle: 'Pendamping Pemdigi & BABA — kelola metadata, siklus hidup, dan pemindaian web lokal',
    },
    audit: {
      title: 'Audit Kualitas Data & Rasionalisasi SPBE',
      subtitle: 'Deteksi duplikasi katalog, kebersihan metadata, dan analisis kemiripan fungsi berbasis teks',
    },
    insiden: {
      title: 'Tiket Insiden & Eskalasi CSIRT',
      subtitle: 'Koordinasi penanganan downtime, SSL kedaluwarsa, audit data, dan anomali keamanan',
    },
    logs: {
      title: 'Riwayat Pemantauan Multi-Lapis',
      subtitle: 'Log lengkap HTTP, latensi, DNS, SSL, dan deteksi cloaking Chrome vs Googlebot',
    },
    trail: {
      title: 'Jejak Aktivitas (Audit Trail)',
      subtitle: 'Akuntabilitas operasional seluruh aksi pengguna pada workspace AppPulse',
    },
    laporan: {
      title: 'Laporan Eksekutif & Ekspor',
      subtitle: 'Unduh dataset katalog SPBE (CSV) dan cetak laporan resmi berkop Diskominfosantik (PDF)',
    },
  };

  function switchTab(tabName) {
    state.activeTab = tabName;

    document.querySelectorAll('.tab-view').forEach((sec) => sec.classList.add('hidden'));
    const activeSec = document.getElementById(`view-${tabName}`);
    if (activeSec) activeSec.classList.remove('hidden');

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const isActive = btn.dataset.tab === tabName;
      btn.classList.toggle('bg-emerald-600', isActive);
      btn.classList.toggle('text-white', isActive);
      btn.classList.toggle('text-slate-300', !isActive);
      btn.classList.toggle('hover:bg-slate-800/80', !isActive);
      btn.classList.toggle('hover:text-white', !isActive);
    });

    const meta = TAB_META[tabName] || TAB_META.dashboard;
    document.getElementById('page-title').textContent = meta.title;
    document.getElementById('page-subtitle').textContent = meta.subtitle;

    closeSidebarMobile();

    if (tabName === 'dashboard') loadDashboard();
    if (tabName === 'katalog') loadKatalog();
    if (tabName === 'audit') loadAuditKonsolidasi();
    if (tabName === 'insiden') loadTickets();
    if (tabName === 'logs') loadGlobalLogs();
    if (tabName === 'trail') loadAuditTrail();
  }

  function switchAuditSubTab(subTab) {
    state.activeAuditSubTab = subTab;
    document.querySelectorAll('.audit-panel').forEach((p) => p.classList.add('hidden'));
    const target = document.getElementById(`audit-panel-${subTab}`);
    if (target) target.classList.remove('hidden');

    document.querySelectorAll('.audit-subtab').forEach((btn) => {
      const active = btn.dataset.auditTab === subTab;
      btn.classList.toggle('border-emerald-600', active);
      btn.classList.toggle('text-emerald-700', active);
      btn.classList.toggle('font-bold', active);
      btn.classList.toggle('border-transparent', !active);
      btn.classList.toggle('text-slate-500', !active);
      btn.classList.toggle('font-semibold', !active);
    });
  }

  function openSidebarMobile() {
    document.getElementById('sidebar').classList.remove('-translate-x-full');
    document.getElementById('sidebar-backdrop').classList.remove('hidden');
  }

  function closeSidebarMobile() {
    document.getElementById('sidebar').classList.add('-translate-x-full');
    document.getElementById('sidebar-backdrop').classList.add('hidden');
  }

  // --------------------------------------------------------------------------
  // 1. EXECUTIVE DASHBOARD
  // --------------------------------------------------------------------------
  async function loadDashboard() {
    try {
      const res = await apiFetch('api/get_dashboard.php', { method: 'GET' });
      state.dashboard = res;
      state.opdList = res.opd_list || [];

      populateOpdDropdowns();
      renderDashboardKpi(res);
      renderCharts(res);
      renderEarlyWarning(res.early_warning || []);
      updateSidebarBadges(res);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function updateSidebarBadges(dash) {
    const kpi = dash.kpi || {};
    const aud = dash.audit_summary || {};
    const totalAuditFindings = Number(aud.duplicate_groups || 0) + Number(aud.metadata_issues || 0) + Number(aud.overlap_pairs || 0);

    document.getElementById('badge-nav-katalog').textContent = kpi.total_aset || 0;
    document.getElementById('badge-nav-audit').textContent = totalAuditFindings;
    document.getElementById('badge-nav-insiden').textContent = kpi.open_tickets || 0;
  }

  function populateOpdDropdowns() {
    const filterEl = document.getElementById('filter-opd');
    const formEl = document.getElementById('app-opd');
    const prevFilter = filterEl.value;
    const prevForm = formEl.value;

    const options = state.opdList
      .map((o) => `<option value="${o.id}">${escapeHtml(o.singkatan)} — ${escapeHtml(o.nama_opd)}</option>`)
      .join('');

    if (userCtx.role === 'operator_opd' && state.opdList.length === 1) {
      filterEl.innerHTML = options;
      filterEl.value = String(state.opdList[0].id);
      filterEl.disabled = true;

      formEl.innerHTML = options;
      formEl.value = String(state.opdList[0].id);
      formEl.disabled = true;
    } else {
      filterEl.innerHTML = `<option value="">Semua OPD</option>${options}`;
      filterEl.value = prevFilter;
      formEl.innerHTML = `<option value="">-- Pilih OPD --</option>${options}`;
      formEl.value = prevForm;
    }
  }

  function renderDashboardKpi(res) {
    const kpi = res.kpi || {};
    document.getElementById('kpi-total-aset').textContent = kpi.total_aset ?? 0;
    document.getElementById('kpi-aset-breakdown').textContent =
      `${kpi.total_lokal ?? 0} Lokal • ${(kpi.total_pusat ?? 0) + (kpi.total_non_web ?? 0)} Pusat/Non-Web`;

    document.getElementById('kpi-online').textContent = kpi.online ?? 0;
    document.getElementById('kpi-online-sub').textContent = `Dari ${kpi.total_dipantau ?? 0} web lokal dipantau`;

    document.getElementById('kpi-gangguan-ssl').textContent = kpi.gangguan_dan_ssl ?? 0;
    document.getElementById('kpi-gangguan-sub').textContent = `${kpi.offline ?? 0} Offline • ${kpi.ssl_kritis ?? 0} SSL Kritis`;

    document.getElementById('kpi-anomali').textContent = kpi.anomali ?? 0;

    const score = Number(kpi.quality_score ?? 0);
    document.getElementById('kpi-quality-score').textContent = `${score}%`;
    document.getElementById('kpi-quality-bar').style.width = `${Math.max(0, Math.min(100, score))}%`;
    document.getElementById('kpi-quality-sub').textContent = `${kpi.clean_count ?? 0}/${kpi.total_aset ?? 0} entri bersih • Audit →`;
  }

  function renderCharts(res) {
    if (typeof Chart === 'undefined') return;

    // 1. Horizontal Stacked Bar Chart (Top 12 OPD agar label tetap rapi & terbaca)
    const barCanvas = document.getElementById('chart-opd');
    if (barCanvas) {
      const chartOpd = (res.chart_opd || []).slice(0, 12);
      const labels = chartOpd.map((r) => r.singkatan);

      if (state.chartOpd) state.chartOpd.destroy();

      state.chartOpd = new Chart(barCanvas, {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Online', data: chartOpd.map((r) => Number(r.online_count || 0)), backgroundColor: '#10b981', borderRadius: 3 },
            { label: 'SSL Kritis', data: chartOpd.map((r) => Number(r.ssl_kritis_count || 0)), backgroundColor: '#f59e0b', borderRadius: 3 },
            { label: 'Offline', data: chartOpd.map((r) => Number(r.offline_count || 0)), backgroundColor: '#f43f5e', borderRadius: 3 },
            { label: 'Anomali', data: chartOpd.map((r) => Number(r.anomali_count || 0)), backgroundColor: '#9333ea', borderRadius: 3 },
            { label: 'Dikecualikan', data: chartOpd.map((r) => Number(r.dikecualikan_count || 0)), backgroundColor: '#94a3b8', borderRadius: 3 },
          ],
        },
        options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14, font: { size: 11 } } },
            tooltip: { mode: 'index', intersect: false },
          },
          scales: {
            x: { stacked: true, beginAtZero: true, ticks: { stepSize: 2, precision: 0, font: { size: 11 } }, grid: { color: '#f1f5f9' } },
            y: { stacked: true, grid: { display: false }, ticks: { font: { size: 11, weight: '600' } } },
          },
        },
      });
    }

    // 2. Doughnut Chart Kepemilikan & Cakupan
    const donutCanvas = document.getElementById('chart-kepemilikan');
    if (donutCanvas) {
      const comp = res.chart_kepemilikan || {};
      if (state.chartKepemilikan) state.chartKepemilikan.destroy();

      state.chartKepemilikan = new Chart(donutCanvas, {
        type: 'doughnut',
        data: {
          labels: ['Web Lokal Dipantau', 'Lokal Intranet', 'Aplikasi Pusat', 'Non-Web (Desktop/Mobile)'],
          datasets: [
            {
              data: [
                Number(comp.web_lokal_dipantau || 0),
                Number(comp.lokal_intranet || 0),
                Number(comp.aplikasi_pusat || 0),
                Number(comp.non_web || 0),
              ],
              backgroundColor: ['#10b981', '#06b6d4', '#64748b', '#cbd5e1'],
              borderWidth: 2,
              borderColor: '#ffffff',
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout: '64%',
          plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 12, font: { size: 11 } } },
          },
        },
      });
    }
  }

  function renderEarlyWarning(list) {
    const container = document.getElementById('early-warning-list');
    document.getElementById('early-warning-count').textContent = `${list.length} Temuan`;

    if (!list.length) {
      container.innerHTML = `
        <div class="col-span-full text-center py-10 px-4 rounded-xl bg-emerald-50/70 border border-emerald-200">
          <i data-lucide="shield-check" class="w-8 h-8 text-emerald-600 mx-auto mb-2"></i>
          <p class="text-sm font-bold text-emerald-900">Semua Layanan Web Lokal Sehat</p>
          <p class="text-xs text-emerald-700 mt-0.5">Tidak ada gangguan downtime, SSL kritis, atau anomali keamanan saat ini.</p>
        </div>
      `;
      renderIcons();
      return;
    }

    container.innerHTML = list
      .map((item) => {
        const st = item.status_kesehatan;
        const borderStyle =
          st === 'Anomali'
            ? 'bg-purple-50/70 border-purple-200'
            : st === 'Offline'
              ? 'bg-rose-50/70 border-rose-200'
              : 'bg-amber-50/70 border-amber-200';
        const sslInfo =
          item.ssl_sisa_hari !== null
            ? item.ssl_sisa_hari < 0
              ? `SSL Expired (${Math.abs(item.ssl_sisa_hari)} hr lalu)`
              : `SSL sisa ${item.ssl_sisa_hari} hr`
            : '';

        return `
          <div class="p-4 rounded-xl border ${borderStyle} flex flex-col justify-between gap-3">
            <div class="space-y-2">
              <div class="flex items-start justify-between gap-2">
                <div class="min-w-0">
                  <p class="text-sm font-bold text-slate-900 truncate">${escapeHtml(item.nama_aplikasi)}</p>
                  <p class="text-[11px] text-slate-600">${escapeHtml(item.opd_singkatan)} &bull; HTTP ${escapeHtml(item.http_code || '-')}${sslInfo ? ' &bull; ' + escapeHtml(sslInfo) : ''}</p>
                </div>
                ${renderHealthBadge(st)}
              </div>
              <p class="text-xs text-slate-700 leading-relaxed line-clamp-2">${escapeHtml(item.catatan_terakhir || 'Perlu verifikasi teknis segera.')}</p>
            </div>
            <div class="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
              <button type="button" class="btn-open-detail text-xs font-semibold text-slate-800 hover:text-emerald-700 inline-flex items-center gap-1 cursor-pointer" data-id="${item.id}">
                <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                <span>Detail</span>
              </button>
              <button type="button" class="btn-quick-escalate px-2.5 py-1 rounded-lg bg-[#0B192C] hover:bg-rose-600 text-white text-[11px] font-semibold inline-flex items-center gap-1 transition cursor-pointer" data-id="${item.id}">
                <i data-lucide="send" class="w-3 h-3"></i>
                <span>Buat Tiket Eskalasi</span>
              </button>
            </div>
          </div>
        `;
      })
      .join('');

    renderIcons();
  }

  // --------------------------------------------------------------------------
  // 2. KATALOG INVENTARIS SPBE
  // --------------------------------------------------------------------------
  async function loadKatalog() {
    const params = new URLSearchParams();
    const search = document.getElementById('filter-search').value.trim();
    const opd = document.getElementById('filter-opd').value;
    const kategori = document.getElementById('filter-kategori').value;
    const kepemilikan = document.getElementById('filter-kepemilikan').value;
    const kesehatan = document.getElementById('filter-kesehatan').value;
    const siklus = document.getElementById('filter-siklus').value;

    if (search) params.set('search', search);
    if (opd) params.set('opd_id', opd);
    if (kategori) params.set('kategori_spbe', kategori);
    if (kepemilikan) params.set('kepemilikan', kepemilikan);
    if (kesehatan) params.set('status_kesehatan', kesehatan);
    if (siklus) params.set('status_siklus', siklus);

    try {
      const res = await apiFetch(`api/get_aplikasi.php?${params.toString()}`, { method: 'GET' });
      state.apps = res.data || [];
      renderKatalogTable();
      populateTicketAppSelect();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderKatalogTable() {
    const tbody = document.getElementById('table-katalog-body');
    const info = document.getElementById('katalog-count-info');
    const totalAll = state.dashboard?.kpi?.total_aset ?? state.apps.length;
    info.textContent = `Menampilkan ${state.apps.length} dari ${totalAll} layanan`;

    if (!state.apps.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="7" class="px-4 py-12 text-center text-slate-400">
            <i data-lucide="search-x" class="w-8 h-8 mx-auto mb-2 text-slate-300"></i>
            <p class="text-sm font-medium text-slate-500">Tidak ada aplikasi sesuai kriteria filter.</p>
          </td>
        </tr>
      `;
      renderIcons();
      return;
    }

    tbody.innerHTML = state.apps
      .map((app) => {
        const scannable = Boolean(app.scannable);
        const sslText =
          app.ssl_status === 'N/A'
            ? '<span class="text-slate-400">N/A</span>'
            : app.ssl_sisa_hari !== null && app.ssl_sisa_hari < 0
              ? `<span class="text-rose-700 font-bold">Exp ${Math.abs(app.ssl_sisa_hari)} hr</span>`
              : app.ssl_sisa_hari !== null && app.ssl_sisa_hari <= 14
                ? `<span class="text-amber-700 font-bold">${app.ssl_sisa_hari} hari</span>`
                : `<span class="text-emerald-700 font-medium">${app.ssl_sisa_hari ?? '-'} hari</span>`;

        const latencyText = app.latensi_ms > 0 ? `${app.latensi_ms} ms` : '—';
        const urlHtml = app.url
          ? `<a href="${escapeHtml(safeUrl(app.url))}" target="_blank" rel="noopener noreferrer" class="text-[11px] text-slate-500 hover:text-emerald-700 truncate block">${escapeHtml(app.url)}</a>`
          : `<span class="text-[11px] text-slate-400 italic">Non-Web / Tanpa URL publik</span>`;

        const checkBtnHtml = scannable
          ? `<button type="button" class="btn-check-app inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-xs font-semibold transition cursor-pointer" data-id="${app.id}" title="Jalankan Simulasi Cek Status">
               <i data-lucide="activity" class="w-3.5 h-3.5"></i><span>Cek</span>
             </button>`
          : `<button type="button" disabled class="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-400 border border-slate-200 text-xs font-medium cursor-not-allowed" title="Dikecualikan dari HTTP scan eksternal">
               <i data-lucide="ban" class="w-3.5 h-3.5"></i><span>Cek</span>
             </button>`;

        const crudBtns = userCtx.can_manage_catalog
          ? `<button type="button" class="btn-edit-app p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer" data-id="${app.id}" title="Edit Aplikasi"><i data-lucide="pencil" class="w-3.5 h-3.5"></i></button>
             <button type="button" class="btn-delete-app p-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer" data-id="${app.id}" title="Hapus Aplikasi"><i data-lucide="trash-2" class="w-3.5 h-3.5"></i></button>`
          : '';

        return `
          <tr id="app-row-${app.id}" class="hover:bg-slate-50/80 transition">
            <td class="px-4 py-3.5 max-w-[260px]">
              <div class="flex items-center gap-1.5">
                <span class="font-bold text-slate-900 truncate" title="${escapeHtml(app.nama_aplikasi)}">${escapeHtml(app.nama_aplikasi)}</span>
                ${!app.pic_nama ? `<span title="PIC belum diisi" class="w-2 h-2 rounded-full bg-amber-500 shrink-0"></span>` : ''}
              </div>
              ${urlHtml}
            </td>
            <td class="px-4 py-3.5 whitespace-nowrap">
              <div class="text-xs font-semibold text-slate-800">${escapeHtml(app.opd_singkatan)}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(app.kategori_spbe)}</div>
            </td>
            <td class="px-4 py-3.5 whitespace-nowrap">
              <div class="text-xs font-medium text-slate-700">${escapeHtml(app.kepemilikan)}</div>
              <div class="text-[11px] text-slate-400">${escapeHtml(app.lingkup_akses)}</div>
            </td>
            <td class="px-4 py-3.5 whitespace-nowrap">${renderSiklusBadge(app.status_siklus)}</td>
            <td class="px-4 py-3.5 whitespace-nowrap">${renderHealthBadge(app.status_kesehatan, app.http_code)}</td>
            <td class="px-4 py-3.5 whitespace-nowrap text-xs">
              <div>SSL: ${sslText}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(latencyText)} &bull; ${escapeHtml(formatDateTime(app.terakhir_dicek, state.justCheckedIds.has(app.id)))}</div>
            </td>
            <td class="px-4 py-3.5 whitespace-nowrap text-right">
              <div class="inline-flex items-center gap-1">
                ${checkBtnHtml}
                <button type="button" class="btn-open-detail p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer" data-id="${app.id}" title="Detail Teknis &amp; Riwayat">
                  <i data-lucide="eye" class="w-3.5 h-3.5"></i>
                </button>
                <button type="button" class="btn-quick-escalate p-1.5 rounded-lg border border-purple-200 hover:bg-purple-50 text-purple-700 cursor-pointer" data-id="${app.id}" title="Buat Tiket Eskalasi">
                  <i data-lucide="shield-alert" class="w-3.5 h-3.5"></i>
                </button>
                ${crudBtns}
              </div>
            </td>
          </tr>
        `;
      })
      .join('');

    renderIcons();
  }

  // --------------------------------------------------------------------------
  // Simulasi Scan Satuan & Massal (Scan Semua Web Lokal)
  // --------------------------------------------------------------------------
  async function scanSingleApp(appId, btnEl = null, batchMode = false) {
    const id = Number(appId);
    if (!id) return null;

    let origHtml = '';
    if (btnEl) {
      origHtml = btnEl.innerHTML;
      btnEl.disabled = true;
      btnEl.classList.add('opacity-75', 'cursor-wait');
      btnEl.innerHTML = `<i data-lucide="loader-2" class="w-3.5 h-3.5 animate-spin-fast"></i><span>Scan...</span>`;
      renderIcons();
    }

    try {
      await sleep(batchMode ? 70 : 750 + Math.floor(Math.random() * 250));

      const res = await apiFetch('api/check_status.php', {
        method: 'POST',
        body: JSON.stringify({ id, batch: batchMode }),
      });

      state.justCheckedIds.add(id);

      if (!batchMode) {
        await Promise.all([loadDashboard(), loadKatalog()]);
        if (state.activeDetailId === id) {
          const fresh = state.apps.find((a) => a.id === id);
          if (fresh) {
            populateDetailModal(fresh);
            loadDetailLogs(id);
          }
        }
        const st = res.result.status_kesehatan;
        const tType = st === 'Online' ? 'success' : st === 'Anomali' ? 'purple' : st === 'SSL Kritis' ? 'warning' : 'error';
        showToast(res.message, tType);
      }

      return res.result;
    } catch (err) {
      if (!batchMode) showToast(err.message, 'error');
      return null;
    } finally {
      if (btnEl && document.body.contains(btnEl)) {
        btnEl.disabled = false;
        btnEl.classList.remove('opacity-75', 'cursor-wait');
        btnEl.innerHTML = origHtml;
        renderIcons();
      }
    }
  }

  async function scanAllLocalWeb() {
    if (state.isScanningAll) return;

    const scannableApps = state.apps.filter((a) => Boolean(a.scannable));
    if (!scannableApps.length) {
      showToast('Tidak ada aplikasi Web Lokal Publik pada daftar untuk dipindai.', 'info');
      return;
    }

    state.isScanningAll = true;
    const btn = document.getElementById('btn-scan-all');
    const wrap = document.getElementById('scan-all-progress');
    const label = document.getElementById('scan-all-label');
    const meta = document.getElementById('scan-all-meta');
    const bar = document.getElementById('scan-all-bar');

    btn.disabled = true;
    btn.classList.add('opacity-60', 'cursor-not-allowed');
    wrap.classList.remove('hidden');

    const total = scannableApps.length;
    let done = 0;

    for (const app of scannableApps) {
      const remSec = Math.max(1, Math.ceil((total - done) * 0.11));
      label.innerHTML = `<i data-lucide="loader-2" class="w-4 h-4 animate-spin-fast text-emerald-600"></i> Memindai (${done + 1}/${total}): ${escapeHtml(app.nama_aplikasi)}`;
      meta.textContent = `${Math.round((done / total) * 100)}% • Est. ~${remSec} dtk`;
      renderIcons();

      const rowBtn = document.querySelector(`.btn-check-app[data-id="${app.id}"]`);
      await scanSingleApp(app.id, rowBtn, true);

      done++;
      const pct = Math.round((done / total) * 100);
      bar.style.width = `${pct}%`;
      meta.textContent = `${pct}% (${done}/${total})`;
    }

    await Promise.all([loadDashboard(), loadKatalog()]);
    showToast(`Pemindaian massal selesai untuk ${total} aplikasi Web Lokal Pemkab.`, 'success');

    setTimeout(() => {
      wrap.classList.add('hidden');
      bar.style.width = '0%';
      btn.disabled = false;
      btn.classList.remove('opacity-60', 'cursor-not-allowed');
      state.isScanningAll = false;
    }, 700);
  }

  // --------------------------------------------------------------------------
  // 3. AUDIT KUALITAS DATA & RASIONALISASI SPBE
  // --------------------------------------------------------------------------
  async function loadAuditKonsolidasi() {
    const threshold = document.getElementById('audit-threshold').value || '35';
    try {
      const res = await apiFetch(`api/get_audit_konsolidasi.php?min_similarity=${encodeURIComponent(threshold)}`, {
        method: 'GET',
      });
      state.auditData = res;

      document.getElementById('audit-quality-pill').textContent = `Skor Kualitas: ${res.quality_score}% (${res.clean_count}/${res.total_evaluated} bersih)`;
      document.getElementById('audit-count-dup').textContent = (res.duplicates || []).length;
      document.getElementById('audit-count-meta').textContent = (res.metadata_issues || []).length;
      document.getElementById('audit-count-sim').textContent = (res.similarity_pairs || []).length;

      renderAuditDuplicates(res.duplicates || []);
      renderAuditMetadata(res.metadata_issues || []);
      renderAuditSimilarity(res.similarity_pairs || []);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderAuditDuplicates(groups) {
    const panel = document.getElementById('audit-panel-dup');
    if (!groups.length) {
      panel.innerHTML = `<div class="p-8 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">Tidak ditemukan duplikasi nama maupun URL pada katalog.</div>`;
      return;
    }

    panel.innerHTML = groups
      .map(
        (g) => `
        <div class="rounded-2xl border border-rose-200 bg-rose-50/40 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">${escapeHtml(g.tipe)}</span>
              <h4 class="text-sm font-extrabold text-slate-900">${escapeHtml(g.label)} (${g.jumlah} entri)</h4>
            </div>
            <button type="button" class="btn-audit-ticket px-3 py-1.5 rounded-xl bg-[#0B192C] hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              data-app-id="${g.items[0].id}"
              data-summary="Terdeteksi duplikasi entri katalog (${escapeHtml(g.tipe)}) untuk aplikasi ${escapeHtml(g.label)} sebanyak ${g.jumlah} entri. Mohon verifikasi dan pembersihan di Pemdigi.">
              <i data-lucide="send" class="w-3.5 h-3.5"></i>
              <span>Eskalasi ke Admin Pemdigi</span>
            </button>
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${g.items
              .map(
                (item) => `
                <div class="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col justify-between gap-2.5">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-xs font-bold text-slate-900">#${item.id} &bull; ${escapeHtml(item.nama_aplikasi)}</span>
                      ${renderSiklusBadge(item.status_siklus)}
                    </div>
                    <p class="text-[11px] text-slate-600 mt-1">OPD: <strong>${escapeHtml(item.opd_singkatan)}</strong> &bull; Sumber: ${escapeHtml(item.sumber_katalog)}</p>
                    <p class="text-[11px] text-slate-500 break-all mt-0.5">${escapeHtml(item.url || 'Tanpa URL')}</p>
                  </div>
                  <div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                    ${
                      userCtx.can_manage_catalog
                        ? `<button type="button" class="btn-set-siklus px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-600 text-amber-800 hover:text-white border border-amber-200 text-[11px] font-semibold cursor-pointer" data-id="${item.id}" data-siklus="Perlu Evaluasi">Tandai Evaluasi</button>
                           <button type="button" class="btn-set-siklus px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-700 text-slate-700 hover:text-white border border-slate-200 text-[11px] font-semibold cursor-pointer" data-id="${item.id}" data-siklus="Diarsipkan">Arsipkan</button>`
                        : ''
                    }
                    <button type="button" class="btn-open-detail px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer" data-id="${item.id}">Lihat Detail</button>
                  </div>
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      `
      )
      .join('');

    renderIcons();
  }

  function renderAuditMetadata(issues) {
    const panel = document.getElementById('audit-panel-meta');
    if (!issues.length) {
      panel.innerHTML = `<div class="p-8 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">Seluruh metadata PIC, URL, dan kesesuaian deskripsi aplikasi sudah bersih.</div>`;
      return;
    }

    panel.innerHTML = issues
      .map(
        (m) => `
        <div class="rounded-xl border ${m.severity === 'Tinggi' ? 'border-rose-200 bg-rose-50/40' : 'border-amber-200 bg-amber-50/40'} p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div class="space-y-1.5">
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-sm font-bold text-slate-900">${escapeHtml(m.nama_aplikasi)}</span>
              <span class="px-2 py-0.5 rounded-md text-[11px] font-semibold bg-white border border-slate-200 text-slate-700">${escapeHtml(m.opd_singkatan)}</span>
              ${renderPriorityBadge(m.severity)}
            </div>
            <ul class="list-disc pl-5 text-xs text-slate-700 space-y-0.5">
              ${m.issues.map((txt) => `<li>${escapeHtml(txt)}</li>`).join('')}
            </ul>
            <p class="text-[11px] text-slate-500 italic line-clamp-2">Cuplikan deskripsi: "${escapeHtml(m.deskripsi)}"</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            ${
              userCtx.can_manage_catalog
                ? `<button type="button" class="btn-edit-app px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer" data-id="${m.id}">
                     <i data-lucide="pencil" class="w-3.5 h-3.5"></i><span>Edit &amp; Perbaiki</span>
                   </button>`
                : ''
            }
            <button type="button" class="btn-audit-ticket px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              data-app-id="${m.id}"
              data-summary="Temuan kebersihan metadata pada ${escapeHtml(m.nama_aplikasi)} (${escapeHtml(m.opd_singkatan)}): ${escapeHtml(m.issues.join(' '))}">
              <i data-lucide="send" class="w-3.5 h-3.5"></i><span>Tiket Pemdigi</span>
            </button>
          </div>
        </div>
      `
      )
      .join('');

    renderIcons();
  }

  function renderAuditSimilarity(pairs) {
    const panel = document.getElementById('audit-panel-sim');
    if (!pairs.length) {
      panel.innerHTML = `<div class="p-8 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">Tidak terdeteksi pasangan aplikasi dengan kemiripan deskripsi melebihi ambang batas saat ini.</div>`;
      return;
    }

    panel.innerHTML = pairs
      .map(
        (p) => `
        <div class="rounded-2xl border border-purple-200 bg-purple-50/30 p-4 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="px-3 py-1 rounded-full text-xs font-extrabold bg-purple-700 text-white">${p.score_percent}% Kemiripan</span>
              <span class="text-xs text-slate-600">Cosine: <strong>${p.cosine}%</strong> &bull; Jaccard: <strong>${p.jaccard}%</strong></span>
            </div>
            <div class="flex flex-wrap items-center gap-1">
              ${(p.shared_terms || []).map((t) => `<span class="px-2 py-0.5 rounded-md bg-white border border-purple-200 text-[11px] font-medium text-purple-800">${escapeHtml(t)}</span>`).join('')}
            </div>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
            ${[p.app_a, p.app_b]
              .map(
                (app) => `
                <div class="bg-white rounded-xl border border-slate-200 p-3.5 flex flex-col justify-between gap-2.5">
                  <div>
                    <div class="flex items-center justify-between gap-2">
                      <span class="text-sm font-bold text-slate-900">${escapeHtml(app.nama_aplikasi)}</span>
                      ${renderSiklusBadge(app.status_siklus)}
                    </div>
                    <p class="text-[11px] text-slate-500 mt-0.5">${escapeHtml(app.opd_singkatan)} &bull; ${escapeHtml(app.url || 'Non-Web')}</p>
                    <p class="text-xs text-slate-600 mt-2 leading-relaxed">${escapeHtml(app.deskripsi)}</p>
                  </div>
                  ${
                    userCtx.can_manage_catalog
                      ? `<div class="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                           <button type="button" class="btn-set-siklus px-2.5 py-1 rounded-lg bg-purple-50 hover:bg-purple-700 text-purple-800 hover:text-white border border-purple-200 text-[11px] font-semibold cursor-pointer" data-id="${app.id}" data-siklus="Kaji Konsolidasi">Tandai Kaji Konsolidasi</button>
                           <button type="button" class="btn-set-siklus px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-600 text-emerald-700 hover:text-white border border-emerald-200 text-[11px] font-semibold cursor-pointer" data-id="${app.id}" data-siklus="Aktif">Pertahankan (Aktif)</button>
                         </div>`
                      : ''
                  }
                </div>
              `
              )
              .join('')}
          </div>
        </div>
      `
      )
      .join('');

    renderIcons();
  }

  async function updateAppSiklus(appId, statusSiklus) {
    try {
      const res = await apiFetch('api/save_aplikasi.php', {
        method: 'POST',
        body: JSON.stringify({ action: 'update_siklus', id: Number(appId), status_siklus: statusSiklus }),
      });
      showToast(res.message, 'success');
      await Promise.all([loadAuditKonsolidasi(), loadDashboard(), loadKatalog()]);
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  // --------------------------------------------------------------------------
  // 4. TIKET INSIDEN & ESKALASI CSIRT
  // --------------------------------------------------------------------------
  async function loadTickets() {
    const params = new URLSearchParams();
    const q = document.getElementById('filter-ticket-search').value.trim();
    const tujuan = document.getElementById('filter-ticket-tujuan').value;
    const status = document.getElementById('filter-ticket-status').value;
    const prio = document.getElementById('filter-ticket-prioritas').value;

    if (q) params.set('search', q);
    if (tujuan) params.set('tujuan_eskalasi', tujuan);
    if (status) params.set('status_tiket', status);
    if (prio) params.set('prioritas', prio);

    try {
      const res = await apiFetch(`api/insiden.php?${params.toString()}`, { method: 'GET' });
      state.tickets = res.data || [];
      const sum = res.summary || {};

      document.getElementById('ticket-stat-terbuka').textContent = sum.terbuka ?? 0;
      document.getElementById('ticket-stat-proses').textContent = sum.ditindaklanjuti ?? 0;
      document.getElementById('ticket-stat-selesai').textContent = sum.selesai ?? 0;
      document.getElementById('ticket-stat-csirt').textContent = sum.csirt_aktif ?? 0;

      renderTicketsList();
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  function renderTicketsList() {
    const wrap = document.getElementById('tickets-list');
    if (!state.tickets.length) {
      wrap.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-400 text-sm">Tidak ada tiket insiden sesuai filter saat ini.</div>`;
      return;
    }

    wrap.innerHTML = state.tickets
      .map(
        (tk) => `
        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div class="space-y-2 flex-1 min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-xs font-extrabold text-slate-900 bg-slate-100 px-2.5 py-0.5 rounded-md">${escapeHtml(tk.kode_tiket)}</span>
              ${renderTicketStatusBadge(tk.status_tiket)}
              ${renderPriorityBadge(tk.prioritas)}
              ${renderEscalationBadge(tk.tujuan_eskalasi)}
              <span class="text-xs font-semibold text-slate-500">&bull; ${escapeHtml(tk.jenis_insiden)}</span>
            </div>
            <div>
              <p class="text-sm font-bold text-slate-900">${escapeHtml(tk.nama_aplikasi)} <span class="text-xs font-normal text-slate-500">(${escapeHtml(tk.opd_singkatan)})</span></p>
              <p class="text-xs text-slate-700 mt-1 leading-relaxed">${escapeHtml(tk.ringkasan_temuan)}</p>
            </div>
            ${
              tk.catatan_tindak_lanjut
                ? `<div class="p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-emerald-950">
                     <strong>Tindak Lanjut:</strong> ${escapeHtml(tk.catatan_tindak_lanjut)}
                   </div>`
                : ''
            }
            <p class="text-[11px] text-slate-400">Dibuat oleh ${escapeHtml(tk.pembuat_nama)} pada ${escapeHtml(formatDateTime(tk.created_at))} &bull; Diperbarui ${escapeHtml(formatDateTime(tk.updated_at))}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" class="btn-open-detail px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer" data-id="${tk.aplikasi_id}">Detail Aplikasi</button>
            <button type="button" class="btn-update-ticket px-3.5 py-2 rounded-xl bg-[#0B192C] hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer" data-id="${tk.id}">
              <i data-lucide="edit-3" class="w-3.5 h-3.5"></i>
              <span>Tindak Lanjuti</span>
            </button>
          </div>
        </div>
      `
      )
      .join('');

    renderIcons();
  }

  // --------------------------------------------------------------------------
  // 5. LOG PEMANTAUAN & 6. AUDIT TRAIL
  // --------------------------------------------------------------------------
  async function loadGlobalLogs() {
    const params = new URLSearchParams({ limit: '100' });
    const status = document.getElementById('filter-log-status').value;
    const search = document.getElementById('filter-log-search').value.trim();
    if (status) params.set('status', status);
    if (search) params.set('search', search);

    const tbody = document.getElementById('table-logs-body');
    try {
      const res = await apiFetch(`api/get_logs.php?${params.toString()}`, { method: 'GET' });
      const logs = res.data || [];

      if (!logs.length) {
        tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-10 text-center text-slate-400">Belum ada riwayat pemantauan.</td></tr>`;
        return;
      }

      tbody.innerHTML = logs
        .map(
          (l) => `
          <tr class="hover:bg-slate-50/80">
            <td class="px-4 py-3 whitespace-nowrap text-slate-600">${escapeHtml(formatDateTime(l.waktu_cek))}</td>
            <td class="px-4 py-3">
              <div class="font-bold text-slate-900">${escapeHtml(l.nama_aplikasi)}</div>
              <div class="text-[11px] text-slate-500">${escapeHtml(l.opd_singkatan)}</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">${renderHealthBadge(l.status_hasil)}</td>
            <td class="px-4 py-3 whitespace-nowrap font-mono text-slate-700">${escapeHtml(l.http_code || '-')} / ${l.latensi_ms} ms</td>
            <td class="px-4 py-3 whitespace-nowrap text-slate-700">DNS: ${escapeHtml(l.dns_status)}<br>SSL: ${l.ssl_sisa_hari !== null ? l.ssl_sisa_hari + ' hr' : 'N/A'}</td>
            <td class="px-4 py-3 whitespace-nowrap">
              ${
                l.user_agent_diff
                  ? `<span class="px-2 py-0.5 rounded bg-purple-100 text-purple-900 font-bold">Cloaking!</span>`
                  : `<span class="text-emerald-700 font-medium">Identik</span>`
              }
            </td>
            <td class="px-4 py-3 max-w-md">
              <p class="text-slate-700 leading-relaxed">${escapeHtml(l.catatan_teknis)}</p>
              <p class="text-[11px] text-slate-400 mt-0.5">Dipicu oleh: ${escapeHtml(l.dipicu_oleh)}</p>
            </td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="7" class="px-4 py-10 text-center text-rose-500">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  async function loadAuditTrail() {
    const params = new URLSearchParams({ limit: '100' });
    const aksi = document.getElementById('filter-trail-aksi').value;
    const search = document.getElementById('filter-trail-search').value.trim();
    if (aksi) params.set('aksi', aksi);
    if (search) params.set('search', search);

    const tbody = document.getElementById('table-trail-body');
    try {
      const res = await apiFetch(`api/get_audit_trail.php?${params.toString()}`, { method: 'GET' });
      const rows = res.data || [];

      if (!rows.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-10 text-center text-slate-400">Belum ada catatan aktivitas.</td></tr>`;
        return;
      }

      tbody.innerHTML = rows
        .map(
          (r) => `
          <tr class="hover:bg-slate-50/80">
            <td class="px-4 py-3 whitespace-nowrap text-slate-600">${escapeHtml(formatDateTime(r.created_at))}</td>
            <td class="px-4 py-3 whitespace-nowrap">
              <div class="font-bold text-slate-900">${escapeHtml(r.nama_lengkap)}</div>
              <div class="text-[11px] text-slate-400">@${escapeHtml(r.username)}</div>
            </td>
            <td class="px-4 py-3 whitespace-nowrap">
              <span class="px-2 py-0.5 rounded-md font-mono text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200">${escapeHtml(r.aksi)}</span>
            </td>
            <td class="px-4 py-3 whitespace-nowrap text-slate-600">${escapeHtml(r.entitas)}</td>
            <td class="px-4 py-3 text-slate-700 leading-relaxed">${escapeHtml(r.keterangan)}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="5" class="px-4 py-10 text-center text-rose-500">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  // --------------------------------------------------------------------------
  // Modal Management (Semua Modal Bisa Ditutup: X, Backdrop, ESC)
  // --------------------------------------------------------------------------
  function openModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.remove('hidden');
    el.classList.add('flex');
    renderIcons();
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el) return;
    el.classList.add('hidden');
    el.classList.remove('flex');
    if (id === 'modal-detail') state.activeDetailId = null;
    if (id === 'modal-delete') state.pendingDeleteId = null;
  }

  function closeAllModals() {
    document.querySelectorAll('.app-modal').forEach((m) => closeModal(m.id));
  }

  function syncModeByKepemilikan() {
    const kep = document.getElementById('app-kepemilikan').value;
    const ling = document.getElementById('app-lingkup').value;
    const modeEl = document.getElementById('app-mode');
    if (kep !== 'Lokal Pemkab' || ling !== 'Publik') {
      modeEl.value = 'excluded';
    } else if (modeEl.value === 'excluded') {
      modeEl.value = 'normal';
    }
  }

  function openAddAppModal() {
    document.getElementById('modal-app-title').textContent = 'Tambah Aplikasi SPBE';
    document.getElementById('form-aplikasi').reset();
    document.getElementById('app-id').value = '';
    document.getElementById('app-tahun').value = new Date().getFullYear();
    document.getElementById('app-mode').value = 'normal';
    if (userCtx.role === 'operator_opd' && userCtx.opd_id) {
      document.getElementById('app-opd').value = String(userCtx.opd_id);
    }
    openModal('modal-app-form');
  }

  async function findAppById(id) {
    let app = state.apps.find((a) => Number(a.id) === Number(id));
    if (!app) {
      const res = await apiFetch('api/get_aplikasi.php', { method: 'GET' });
      state.apps = res.data || [];
      app = state.apps.find((a) => Number(a.id) === Number(id));
    }
    return app || null;
  }

  async function openEditAppModal(id) {
    const app = await findAppById(id);
    if (!app) {
      showToast('Data aplikasi tidak ditemukan.', 'error');
      return;
    }

    document.getElementById('modal-app-title').textContent = `Edit Aplikasi: ${app.nama_aplikasi}`;
    document.getElementById('app-id').value = app.id;
    document.getElementById('app-nama').value = app.nama_aplikasi;
    document.getElementById('app-opd').value = app.opd_id;
    document.getElementById('app-url').value = app.url || '';
    document.getElementById('app-kategori').value = app.kategori_spbe;
    document.getElementById('app-kepemilikan').value = app.kepemilikan;
    document.getElementById('app-lingkup').value = app.lingkup_akses;
    document.getElementById('app-siklus').value = app.status_siklus;
    document.getElementById('app-pic-nama').value = app.pic_nama || '';
    document.getElementById('app-pic-kontak').value = app.pic_kontak || '';
    document.getElementById('app-tahun').value = app.tahun_rilis;
    document.getElementById('app-sumber').value = app.sumber_katalog;
    document.getElementById('app-mode').value = app.mode_simulasi || 'normal';
    document.getElementById('app-deskripsi').value = app.deskripsi;

    openModal('modal-app-form');
  }

  async function handleSaveAplikasi(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-submit-app');
    btn.disabled = true;

    const payload = {
      id: document.getElementById('app-id').value,
      nama_aplikasi: document.getElementById('app-nama').value.trim(),
      opd_id: Number(document.getElementById('app-opd').value),
      url: document.getElementById('app-url').value.trim(),
      kategori_spbe: document.getElementById('app-kategori').value,
      kepemilikan: document.getElementById('app-kepemilikan').value,
      lingkup_akses: document.getElementById('app-lingkup').value,
      status_siklus: document.getElementById('app-siklus').value,
      pic_nama: document.getElementById('app-pic-nama').value.trim(),
      pic_kontak: document.getElementById('app-pic-kontak').value.trim(),
      tahun_rilis: Number(document.getElementById('app-tahun').value),
      sumber_katalog: document.getElementById('app-sumber').value,
      mode_simulasi: document.getElementById('app-mode').value,
      deskripsi: document.getElementById('app-deskripsi').value.trim(),
    };

    try {
      const res = await apiFetch('api/save_aplikasi.php', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      closeModal('modal-app-form');
      showToast(res.message, 'success');
      await Promise.all([loadDashboard(), loadKatalog()]);
      if (state.activeTab === 'audit') loadAuditKonsolidasi();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function populateDetailModal(app) {
    document.getElementById('detail-nama').textContent = app.nama_aplikasi;
    document.getElementById('detail-status-pill').innerHTML = renderHealthBadge(app.status_kesehatan);

    const urlEl = document.getElementById('detail-url');
    if (app.url) {
      urlEl.textContent = app.url;
      urlEl.href = safeUrl(app.url);
    } else {
      urlEl.textContent = 'Aplikasi Non-Web (Desktop/Mobile)';
      urlEl.removeAttribute('href');
    }

    const scanBtn = document.getElementById('btn-detail-scan');
    if (app.scannable) {
      scanBtn.disabled = false;
      scanBtn.classList.remove('opacity-50', 'cursor-not-allowed');
      scanBtn.title = 'Jalankan pemindaian simulasi sekarang';
    } else {
      scanBtn.disabled = true;
      scanBtn.classList.add('opacity-50', 'cursor-not-allowed');
      scanBtn.title = 'Dikecualikan dari HTTP scan eksternal';
    }

    document.getElementById('detail-http-latency').textContent = app.http_code
      ? `HTTP ${app.http_code} • ${app.latensi_ms} ms`
      : 'Dikecualikan';
    document.getElementById('detail-last-check').textContent = `Cek: ${formatDateTime(app.terakhir_dicek, state.justCheckedIds.has(app.id))}`;
    document.getElementById('detail-dns').textContent = app.dns_status || 'N/A';
    document.getElementById('detail-lingkup').textContent = `${app.kepemilikan} • ${app.lingkup_akses}`;

    // Indikator Visual Bar SSL
    const sslBar = document.getElementById('detail-ssl-bar');
    const sslTextEl = document.getElementById('detail-ssl-text');
    if (app.ssl_status === 'N/A' || app.ssl_sisa_hari === null) {
      sslTextEl.textContent = 'N/A';
      sslBar.className = 'h-full bg-slate-300';
      sslBar.style.width = '0%';
    } else if (app.ssl_sisa_hari < 0) {
      sslTextEl.textContent = `Kedaluwarsa (${Math.abs(app.ssl_sisa_hari)} hr lalu)`;
      sslBar.className = 'h-full bg-rose-600';
      sslBar.style.width = '100%';
    } else if (app.ssl_sisa_hari <= 14) {
      sslTextEl.textContent = `Hampir Habis (${app.ssl_sisa_hari} hari)`;
      sslBar.className = 'h-full bg-amber-500';
      sslBar.style.width = `${Math.max(12, Math.round((app.ssl_sisa_hari / 90) * 100))}%`;
    } else {
      sslTextEl.textContent = `Valid (${app.ssl_sisa_hari} hari)`;
      sslBar.className = 'h-full bg-emerald-500';
      sslBar.style.width = `${Math.min(100, Math.round((app.ssl_sisa_hari / 180) * 100))}%`;
    }

    const uaEl = document.getElementById('detail-ua-diff');
    if (app.user_agent_diff) {
      uaEl.innerHTML = `<span class="text-purple-700">TERDETEKSI BEDA!</span>`;
    } else if (app.scannable) {
      uaEl.innerHTML = `<span class="text-emerald-700">Identik (Bersih)</span>`;
    } else {
      uaEl.textContent = 'N/A';
    }

    document.getElementById('detail-opd').textContent = `${app.opd_singkatan} — ${app.nama_opd}`;
    document.getElementById('detail-opd-kontak').textContent = `Kontak OPD: ${app.opd_kontak}`;
    document.getElementById('detail-spbe').textContent = `${app.kategori_spbe} • ${app.status_siklus}`;
    document.getElementById('detail-sumber').textContent = `Sumber: ${app.sumber_katalog} • Rilis ${app.tahun_rilis}`;
    document.getElementById('detail-pic').textContent = app.pic_nama || 'Belum diisi (Perlu Audit Data)';
    document.getElementById('detail-pic-kontak').textContent = app.pic_kontak || 'Kontak PIC belum tersedia';
    document.getElementById('detail-deskripsi').textContent = app.deskripsi;

    // Alert box kondisional
    const alertBox = document.getElementById('detail-alert-box');
    if (app.status_kesehatan === 'Anomali') {
      alertBox.className = 'rounded-2xl p-4 border bg-purple-50 border-purple-300 text-purple-950 space-y-2.5';
      alertBox.innerHTML = `
        <div class="flex items-center gap-2 font-bold text-sm text-purple-900">
          <i data-lucide="shield-alert" class="w-4 h-4 text-purple-700 shrink-0"></i>
          <span>Deteksi Dini Anomali Keamanan (Mode Simulasi)</span>
        </div>
        <div class="p-3 rounded-xl bg-white border border-purple-200 font-mono text-xs text-purple-950 break-words">
          ${escapeHtml(app.catatan_terakhir || 'Terdeteksi indikasi anomali keamanan pada konten web.')}
        </div>
        <div class="text-xs text-purple-900 space-y-1">
          <p class="font-bold">Rekomendasi Tindak Lanjut BEKASIKAB-CSIRT:</p>
          <ul class="list-disc pl-5 space-y-0.5">
            <li>Klik tombol <strong>Eskalasi Tiket</strong> di kanan atas untuk meneruskan insiden ke Tim BEKASIKAB-CSIRT.</li>
            <li>Bandingkan respons User-Agent Googlebot vs Browser, periksa <code>.htaccess</code>, file index, dan direktori unggahan.</li>
            <li>Lakukan isolasi sementara, pembersihan payload, dan rotasi kredensial server/CMS.</li>
          </ul>
        </div>
      `;
      alertBox.classList.remove('hidden');
    } else if (app.status_kesehatan === 'Offline' || app.status_kesehatan === 'SSL Kritis') {
      const isSsl = app.status_kesehatan === 'SSL Kritis';
      alertBox.className = `rounded-2xl p-4 border ${isSsl ? 'bg-amber-50 border-amber-300 text-amber-950' : 'bg-rose-50 border-rose-200 text-rose-950'} space-y-1.5`;
      alertBox.innerHTML = `
        <div class="flex items-center gap-2 font-bold text-sm">
          <i data-lucide="${isSsl ? 'lock-keyhole-open' : 'wifi-off'}" class="w-4 h-4 shrink-0"></i>
          <span>${isSsl ? 'Peringatan Sertifikat SSL/TLS Kritis' : 'Gangguan Ketersediaan Layanan'}</span>
        </div>
        <p class="text-xs leading-relaxed">${escapeHtml(app.catatan_terakhir || 'Perlu pengecekan teknis oleh PIC OPD terkait.')}</p>
      `;
      alertBox.classList.remove('hidden');
    } else {
      alertBox.classList.add('hidden');
      alertBox.innerHTML = '';
    }

    renderIcons();
  }

  async function openDetailModal(id) {
    const app = await findAppById(id);
    if (!app) {
      showToast('Data aplikasi tidak ditemukan.', 'error');
      return;
    }
    state.activeDetailId = app.id;
    populateDetailModal(app);
    openModal('modal-detail');
    loadDetailLogs(app.id);
  }

  async function loadDetailLogs(appId) {
    const tbody = document.getElementById('detail-logs-body');
    tbody.innerHTML = `<tr><td colspan="5" class="px-3 py-6 text-center text-slate-400">Memuat riwayat...</td></tr>`;
    try {
      const res = await apiFetch(`api/get_logs.php?aplikasi_id=${encodeURIComponent(appId)}&limit=25`, { method: 'GET' });
      const logs = res.data || [];
      if (!logs.length) {
        tbody.innerHTML = `<tr><td colspan="5" class="px-3 py-6 text-center text-slate-400">Belum ada riwayat pemantauan untuk aplikasi ini.</td></tr>`;
        return;
      }
      tbody.innerHTML = logs
        .map(
          (l) => `
          <tr class="hover:bg-slate-50">
            <td class="px-3 py-2 whitespace-nowrap text-slate-600">${escapeHtml(formatDateTime(l.waktu_cek))}</td>
            <td class="px-3 py-2 whitespace-nowrap">${renderHealthBadge(l.status_hasil)}</td>
            <td class="px-3 py-2 whitespace-nowrap font-mono">${escapeHtml(l.http_code || '-')} / ${l.latensi_ms} ms</td>
            <td class="px-3 py-2 whitespace-nowrap">${l.ssl_sisa_hari !== null ? l.ssl_sisa_hari + ' hr' : 'N/A'} / ${l.user_agent_diff ? '<strong class="text-purple-700">Beda</strong>' : 'OK'}</td>
            <td class="px-3 py-2 text-slate-600 leading-relaxed">${escapeHtml(l.catatan_teknis)}</td>
          </tr>
        `
        )
        .join('');
    } catch (err) {
      tbody.innerHTML = `<tr><td colspan="5" class="px-3 py-6 text-center text-rose-500">${escapeHtml(err.message)}</td></tr>`;
    }
  }

  function populateTicketAppSelect() {
    const sel = document.getElementById('tk-app');
    if (!sel) return;
    const prev = sel.value;
    sel.innerHTML =
      `<option value="">-- Pilih Aplikasi --</option>` +
      state.apps
        .map((a) => `<option value="${a.id}">${escapeHtml(a.nama_aplikasi)} (${escapeHtml(a.opd_singkatan)})</option>`)
        .join('');
    sel.value = prev;
  }

  async function openCreateTicketModal(prefill = null) {
    if (!state.apps.length) {
      await loadKatalog();
    } else {
      populateTicketAppSelect();
    }

    document.getElementById('form-ticket-create').reset();

    if (prefill && prefill.aplikasi_id) {
      document.getElementById('tk-app').value = String(prefill.aplikasi_id);
      if (prefill.jenis_insiden) document.getElementById('tk-jenis').value = prefill.jenis_insiden;
      if (prefill.prioritas) document.getElementById('tk-prioritas').value = prefill.prioritas;
      if (prefill.tujuan_eskalasi) document.getElementById('tk-tujuan').value = prefill.tujuan_eskalasi;
      if (prefill.ringkasan_temuan) document.getElementById('tk-ringkasan').value = prefill.ringkasan_temuan;
    }

    openModal('modal-ticket-create');
  }

  async function openQuickEscalateForApp(appId) {
    const app = await findAppById(appId);
    if (!app) return;

    let jenis = 'Downtime';
    let tujuan = 'PIC OPD';
    let prio = 'Tinggi';

    if (app.status_kesehatan === 'Anomali') {
      jenis = 'Anomali Keamanan';
      tujuan = 'BEKASIKAB-CSIRT';
      prio = 'Tinggi';
    } else if (app.status_kesehatan === 'SSL Kritis') {
      jenis = 'SSL Kedaluwarsa';
      tujuan = 'PIC OPD';
      prio = 'Tinggi';
    } else if (app.http_code === '404') {
      jenis = 'Broken Link';
      tujuan = 'Admin Pemdigi';
      prio = 'Sedang';
    } else if (app.status_kesehatan === 'Online') {
      jenis = 'Audit Data';
      tujuan = 'Admin Pemdigi';
      prio = 'Sedang';
    }

    const ringkasan =
      app.catatan_terakhir ||
      `Eskalasi tindak lanjut untuk aplikasi ${app.nama_aplikasi} (${app.opd_singkatan}) dengan status ${app.status_kesehatan}.`;

    openCreateTicketModal({
      aplikasi_id: app.id,
      jenis_insiden: jenis,
      prioritas: prio,
      tujuan_eskalasi: tujuan,
      ringkasan_temuan: ringkasan,
    });
  }

  async function handleCreateTicket(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-submit-ticket');
    btn.disabled = true;

    const payload = {
      aplikasi_id: Number(document.getElementById('tk-app').value),
      jenis_insiden: document.getElementById('tk-jenis').value,
      prioritas: document.getElementById('tk-prioritas').value,
      tujuan_eskalasi: document.getElementById('tk-tujuan').value,
      ringkasan_temuan: document.getElementById('tk-ringkasan').value.trim(),
    };

    try {
      const res = await apiFetch('api/insiden.php', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      closeModal('modal-ticket-create');
      showToast(res.message, 'success');
      await Promise.all([loadDashboard(), loadTickets()]);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  function openUpdateTicketModal(ticketId) {
    const tk = state.tickets.find((t) => Number(t.id) === Number(ticketId));
    if (!tk) return;

    document.getElementById('upd-tk-id').value = tk.id;
    document.getElementById('upd-tk-title').textContent = `Tindak Lanjuti ${tk.kode_tiket}`;
    document.getElementById('upd-tk-sub').textContent = `${tk.nama_aplikasi} (${tk.opd_singkatan}) • ${tk.jenis_insiden}`;
    document.getElementById('upd-tk-ringkasan').textContent = tk.ringkasan_temuan;
    document.getElementById('upd-tk-status').value = tk.status_tiket;
    document.getElementById('upd-tk-prioritas').value = tk.prioritas;
    document.getElementById('upd-tk-tujuan').value = tk.tujuan_eskalasi;
    document.getElementById('upd-tk-catatan').value = tk.catatan_tindak_lanjut || '';

    openModal('modal-ticket-update');
  }

  async function handleUpdateTicket(e) {
    e.preventDefault();
    const btn = document.getElementById('btn-submit-ticket-upd');
    btn.disabled = true;

    const payload = {
      id: Number(document.getElementById('upd-tk-id').value),
      status_tiket: document.getElementById('upd-tk-status').value,
      prioritas: document.getElementById('upd-tk-prioritas').value,
      tujuan_eskalasi: document.getElementById('upd-tk-tujuan').value,
      catatan_tindak_lanjut: document.getElementById('upd-tk-catatan').value.trim(),
    };

    try {
      const res = await apiFetch('api/insiden.php', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      closeModal('modal-ticket-update');
      showToast(res.message, 'success');
      await Promise.all([loadDashboard(), loadTickets()]);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  async function openDeleteAppModal(id) {
    const app = await findAppById(id);
    if (!app) return;
    state.pendingDeleteId = app.id;
    document.getElementById('delete-confirm-text').textContent =
      `Aplikasi "${app.nama_aplikasi}" (${app.opd_singkatan}) beserta seluruh riwayat log dan tiket insiden terkait akan dihapus permanen.`;
    openModal('modal-delete');
  }

  async function confirmDeleteApp() {
    if (!state.pendingDeleteId) return;
    const btn = document.getElementById('btn-confirm-delete');
    btn.disabled = true;

    try {
      const res = await apiFetch('api/delete_aplikasi.php', {
        method: 'POST',
        body: JSON.stringify({ id: state.pendingDeleteId }),
      });
      closeModal('modal-delete');
      showToast(res.message, 'success');
      await Promise.all([loadDashboard(), loadKatalog()]);
      if (state.activeTab === 'audit') loadAuditKonsolidasi();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  // --------------------------------------------------------------------------
  // Event Binding
  // --------------------------------------------------------------------------
  function bindEvents() {
    // Sidebar & tab jumps
    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.querySelectorAll('.btn-jump-tab').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });
    document.getElementById('card-kpi-quality').addEventListener('click', () => switchTab('audit'));

    document.getElementById('btn-open-sidebar').addEventListener('click', openSidebarMobile);
    document.getElementById('btn-close-sidebar').addEventListener('click', closeSidebarMobile);
    document.getElementById('sidebar-backdrop').addEventListener('click', closeSidebarMobile);

    // Audit sub-tabs
    document.querySelectorAll('.audit-subtab').forEach((btn) => {
      btn.addEventListener('click', () => switchAuditSubTab(btn.dataset.auditTab));
    });
    document.getElementById('audit-threshold').addEventListener('change', loadAuditKonsolidasi);
    document.getElementById('btn-refresh-audit').addEventListener('click', loadAuditKonsolidasi);

    // Filter katalog
    document.getElementById('filter-search').addEventListener('input', () => {
      clearTimeout(state.searchDebounce);
      state.searchDebounce = setTimeout(loadKatalog, 220);
    });
    ['filter-opd', 'filter-kategori', 'filter-kepemilikan', 'filter-kesehatan', 'filter-siklus'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadKatalog);
    });
    document.getElementById('btn-reset-filters').addEventListener('click', () => {
      document.getElementById('filter-search').value = '';
      if (userCtx.role !== 'operator_opd') document.getElementById('filter-opd').value = '';
      document.getElementById('filter-kategori').value = '';
      document.getElementById('filter-kepemilikan').value = '';
      document.getElementById('filter-kesehatan').value = '';
      document.getElementById('filter-siklus').value = '';
      loadKatalog();
    });

    // Tombol utama Katalog
    document.getElementById('btn-scan-all').addEventListener('click', scanAllLocalWeb);
    const btnAddApp = document.getElementById('btn-add-app');
    if (btnAddApp) btnAddApp.addEventListener('click', openAddAppModal);

    // Auto-sync kepemilikan & lingkup di form aplikasi
    document.getElementById('app-kepemilikan').addEventListener('change', syncModeByKepemilikan);
    document.getElementById('app-lingkup').addEventListener('change', syncModeByKepemilikan);
    document.getElementById('form-aplikasi').addEventListener('submit', handleSaveAplikasi);

    // Detail modal actions
    document.getElementById('btn-detail-scan').addEventListener('click', (e) => {
      if (state.activeDetailId) scanSingleApp(state.activeDetailId, e.currentTarget, false);
    });
    document.getElementById('btn-detail-escalate').addEventListener('click', () => {
      if (state.activeDetailId) {
        const id = state.activeDetailId;
        closeModal('modal-detail');
        openQuickEscalateForApp(id);
      }
    });

    // Ticket filters & modals
    document.getElementById('btn-create-ticket').addEventListener('click', () => openCreateTicketModal(null));
    document.getElementById('filter-ticket-search').addEventListener('input', () => {
      clearTimeout(state.searchDebounce);
      state.searchDebounce = setTimeout(loadTickets, 220);
    });
    ['filter-ticket-tujuan', 'filter-ticket-status', 'filter-ticket-prioritas'].forEach((id) => {
      document.getElementById(id).addEventListener('change', loadTickets);
    });
    document.getElementById('form-ticket-create').addEventListener('submit', handleCreateTicket);
    document.getElementById('form-ticket-update').addEventListener('submit', handleUpdateTicket);

    // Logs & Trail filters
    document.getElementById('filter-log-status').addEventListener('change', loadGlobalLogs);
    document.getElementById('filter-log-search').addEventListener('input', () => {
      clearTimeout(state.searchDebounce);
      state.searchDebounce = setTimeout(loadGlobalLogs, 220);
    });
    document.getElementById('btn-refresh-logs').addEventListener('click', loadGlobalLogs);

    document.getElementById('filter-trail-aksi').addEventListener('change', loadAuditTrail);
    document.getElementById('filter-trail-search').addEventListener('input', () => {
      clearTimeout(state.searchDebounce);
      state.searchDebounce = setTimeout(loadAuditTrail, 220);
    });
    document.getElementById('btn-refresh-trail').addEventListener('click', loadAuditTrail);

    // Delete confirm
    document.getElementById('btn-confirm-delete').addEventListener('click', confirmDeleteApp);

    // Close modals via X, backdrop, or Escape
    document.querySelectorAll('.btn-close-modal').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.target));
    });
    document.querySelectorAll('.app-modal').forEach((modalEl) => {
      modalEl.addEventListener('click', (e) => {
        if (e.target === modalEl) closeModal(modalEl.id);
      });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeAllModals();
    });

    // Global event delegation untuk tombol dinamis
    document.addEventListener('click', (e) => {
      const checkBtn = e.target.closest('.btn-check-app');
      if (checkBtn) {
        scanSingleApp(checkBtn.dataset.id, checkBtn, false);
        return;
      }

      const detailBtn = e.target.closest('.btn-open-detail');
      if (detailBtn) {
        openDetailModal(detailBtn.dataset.id);
        return;
      }

      const escalateBtn = e.target.closest('.btn-quick-escalate');
      if (escalateBtn) {
        openQuickEscalateForApp(escalateBtn.dataset.id);
        return;
      }

      const editBtn = e.target.closest('.btn-edit-app');
      if (editBtn) {
        openEditAppModal(editBtn.dataset.id);
        return;
      }

      const delBtn = e.target.closest('.btn-delete-app');
      if (delBtn) {
        openDeleteAppModal(delBtn.dataset.id);
        return;
      }

      const siklusBtn = e.target.closest('.btn-set-siklus');
      if (siklusBtn) {
        updateAppSiklus(siklusBtn.dataset.id, siklusBtn.dataset.siklus);
        return;
      }

      const auditTicketBtn = e.target.closest('.btn-audit-ticket');
      if (auditTicketBtn) {
        openCreateTicketModal({
          aplikasi_id: Number(auditTicketBtn.dataset.appId),
          jenis_insiden: 'Audit Data',
          prioritas: 'Sedang',
          tujuan_eskalasi: 'Admin Pemdigi',
          ringkasan_temuan: auditTicketBtn.dataset.summary || 'Temuan audit data katalog Pemdigi.',
        });
        return;
      }

      const updTicketBtn = e.target.closest('.btn-update-ticket');
      if (updTicketBtn) {
        openUpdateTicketModal(updTicketBtn.dataset.id);
      }
    });
  }

  document.addEventListener('DOMContentLoaded', async () => {
    renderIcons();
    bindEvents();
    await Promise.all([loadDashboard(), loadKatalog()]);
  });
})();
