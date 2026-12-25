package main

import (
	"fmt"
	"html/template"
	"net/http"
)

type scenarioRow struct {
	ID          string
	Name        string
	Slug        string
	BadgeText   string
	BadgeTone   string
	Focus       string
	IsDynamic   bool
	IsSlow      bool
	IsDown      bool
}

type controlPageData struct {
	Addr             string
	State            StateSnapshot
	Scenarios        []scenarioRow
	Updated          bool
	DynamicBadgeText string
	DynamicBadgeTone string
}

type siteMetaItem struct {
	Label string
	Value string
	Mono  bool
}

type sitePageData struct {
	Title          string
	Endpoint       string
	StatusCode     int
	StatusText     string
	Tone           string // up | warn | down | anomaly | neutral
	StatusLabel    string
	DelayLabel     string
	Heading        string
	OPD            string
	Summary        string
	IsAnomaly      bool
	AnomalyTitle   string
	AnomalyPayload string
	Meta           []siteMetaItem
}

func formatDynamicBadge(snap StateSnapshot) (string, string) {
	switch snap.DynamicMode {
	case "slow":
		return fmt.Sprintf("Lambat %d ms", snap.DynamicDelayMs), "warn"
	case "down":
		return "DOWN 500", "down"
	case "anomaly":
		if snap.DynamicAnomalyKind == "defacement" {
			return "Anomali Deface", "anomaly"
		}
		return "Anomali Judol", "anomaly"
	default:
		return "UP 200", "up"
	}
}

func buildScenarioRows(snap StateSnapshot) []scenarioRow {
	dynText, dynTone := formatDynamicBadge(snap)
	return []scenarioRow{
		{
			ID:        "normal",
			Name:      "Portal Pengaduan Warga",
			Slug:      "/sites/normal",
			BadgeText: "UP 200",
			BadgeTone: "up",
			Focus:     "Pilar 1: Status UP dan pencatatan latensi normal",
		},
		{
			ID:        "lambat",
			Name:      "Antrian Perizinan",
			Slug:      "/sites/lambat",
			BadgeText: fmt.Sprintf("Lambat %d ms", snap.SlowDelayMs),
			BadgeTone: "warn",
			Focus:     "Pilar 1: Klasifikasi respons degraded (lambat)",
			IsSlow:    true,
		},
		{
			ID:        "down-500",
			Name:      "Portal Retribusi Daerah",
			Slug:      "/sites/down-500",
			BadgeText: fmt.Sprintf("DOWN %d", snap.DownStatusCode),
			BadgeTone: "down",
			Focus:     "Pilar 1, 2, 4: Status DOWN, dead_url, dan tiket downtime",
			IsDown:    true,
		},
		{
			ID:        "anomali-judol",
			Name:      "Informasi Pariwisata",
			Slug:      "/sites/anomali-judol",
			BadgeText: "Anomali Judol",
			BadgeTone: "anomaly",
			Focus:     "Pilar 1, 4: Deteksi konten judol dan eskalasi BEKASIKAB-CSIRT",
		},
		{
			ID:        "anomali-deface",
			Name:      "Portal Kesehatan Masyarakat",
			Slug:      "/sites/anomali-deface",
			BadgeText: "Anomali Deface",
			BadgeTone: "anomaly",
			Focus:     "Pilar 1, 4: Deteksi defacement dan alur tim_csirt",
		},
		{
			ID:        "salah-judul",
			Name:      "Perpustakaan Digital",
			Slug:      "/sites/salah-judul",
			BadgeText: "Salah Judul",
			BadgeTone: "neutral",
			Focus:     "Pilar 2: Aturan metadata_mismatch dan penurunan skor hygiene",
		},
		{
			ID:        "redirect-loop",
			Name:      "Portal Jadwal Pelatihan",
			Slug:      "/sites/redirect-loop",
			BadgeText: "Redirect >5x",
			BadgeTone: "down",
			Focus:     "Pilar 1: Proteksi batas maksimal 5 redirect (status DOWN)",
		},
		{
			ID:        "dinamis",
			Name:      "Layanan Dinamis Sandbox",
			Slug:      "/sites/dinamis",
			BadgeText: dynText,
			BadgeTone: dynTone,
			Focus:     "Demo live perubahan status, grafik latensi, dan resolusi tiket",
			IsDynamic: true,
		},
		{
			ID:        "duplikat-katalog",
			Name:      "Bantuan Sosial",
			Slug:      "/sites/duplikat-katalog",
			BadgeText: "UP 200",
			BadgeTone: "up",
			Focus:     "Pilar 2, 3: Deteksi duplicate_url, duplicate_name, dan duplikat_entri",
		},
		{
			ID:        "persuratan-a",
			Name:      "Elektronik Tata Naskah",
			Slug:      "/sites/persuratan-a",
			BadgeText: "UP 200",
			BadgeTone: "up",
			Focus:     "Pilar 3: Indikasi copy-paste deskripsi (pasangan A)",
		},
		{
			ID:        "persuratan-b",
			Name:      "Korespondensi Memo Internal",
			Slug:      "/sites/persuratan-b",
			BadgeText: "UP 200",
			BadgeTone: "up",
			Focus:     "Pilar 3: Indikasi copy-paste deskripsi (pasangan B)",
		},
	}
}

func renderSitePage(w http.ResponseWriter, statusCode int, page sitePageData) {
	page.StatusCode = statusCode
	if page.StatusText == "" {
		page.StatusText = http.StatusText(statusCode)
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(statusCode)
	_ = sitePageTmpl.Execute(w, page)
}

var controlPageTmpl = template.Must(template.New("control").Parse(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Panel Kontrol Sandbox - PRIMA Kabupaten Bekasi</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='1' y='1' width='30' height='30' rx='7' fill='%23F7F6F2' stroke='%23DAD5CA' stroke-width='1.5'/%3E%3Cpath d='M10 9.5h7.2c3.5 0 5.8 2 5.8 5.2 0 3.2-2.3 5.2-5.8 5.2H13.5v4.6H10V9.5z' fill='%23182320'/%3E%3Cpath d='M10 7.5h7.8c4.4 0 7.2 2.8 7.2 7.2s-2.8 7.2-7.2 7.2h-4.3v4.1h-3.5V19h7.6c2.5 0 4.1-1.6 4.1-4.3s-1.6-4.3-4.1-4.3H10V7.5z' fill='%230B7B5E'/%3E%3Cpath d='M13.5 18.2l3.1-3.1 2.2 2.1 4.1-4.2' fill='none' stroke='%23D4A72C' stroke-width='2.1' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap">
  <style>
    :root {
      color-scheme: light;
      --font-display: 'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
      --font-sans: 'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
      --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

      --canvas: #F7F6F2;
      --surface: #FFFDF9;
      --surface-elevated: #FFFFFF;
      --surface-subtle: #F1EFE9;
      --line: #E7E3DA;
      --line-control: #8A8579;

      --ink: #1F2421;
      --ink-muted: #5C635E;

      --topbar: #182320;
      --topbar-surface: #1F3730;
      --topbar-hover: #22312D;
      --topbar-border: #283834;
      --topbar-ink: #F7F6F2;
      --topbar-muted: #9AB0A6;
      --topbar-accent: #34D399;

      --brand: #0B7B5E;
      --brand-hover: #09654D;
      --brand-ink: #0A7257;
      --brand-soft: #ECF7F3;
      --brand-border: #C0E3D7;

      --up-fg: #15803D;
      --up-bg: #ECFDF3;
      --up-border: #B7E8C9;

      --warn-fg: #B45309;
      --warn-bg: #FFFBEB;
      --warn-border: #F3D598;

      --down-fg: #B91C1C;
      --down-bg: #FEF2F2;
      --down-border: #F5C2C2;

      --anom-fg: #9D174D;
      --anom-bg: #FDF2F8;
      --anom-border: #F3BED4;

      --neutral-fg: #475569;
      --neutral-bg: #F1EFE9;
      --neutral-border: #CBD5E1;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html {
      background-color: var(--canvas);
      color: var(--ink);
    }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: var(--font-sans);
      background-color: var(--canvas);
      color: var(--ink);
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }

    a[href], button, select, label[for], input[type="submit"], input[type="button"] {
      cursor: pointer;
    }

    :disabled, [aria-disabled="true"] {
      cursor: not-allowed;
      opacity: 0.6;
    }

    :focus-visible {
      outline: 2px solid var(--brand);
      outline-offset: 2px;
    }

    [data-surface="dark"] :focus-visible {
      outline-color: var(--topbar-accent);
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    .skip-link {
      position: absolute;
      left: 12px;
      top: -56px;
      z-index: 60;
      padding: 10px 16px;
      border-radius: 8px;
      background: var(--topbar);
      color: var(--topbar-ink);
      font-weight: 600;
      font-size: 0.875rem;
      text-decoration: none;
      transition: top 150ms ease;
    }

    .skip-link:focus {
      top: 12px;
    }

    /* Topbar */
    .topbar {
      background-color: var(--topbar);
      border-bottom: 1px solid var(--topbar-border);
      color: var(--topbar-ink);
    }

    .topbar-inner {
      max-width: 1180px;
      margin: 0 auto;
      padding: 12px 24px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }

    .brand-group {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
      min-width: 0;
    }

    .brand-mark {
      width: 34px;
      height: 34px;
      border-radius: 8px;
      background-color: var(--topbar-surface);
      border: 1px solid rgba(52, 211, 153, 0.35);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      color: var(--topbar-accent);
    }

    .brand-name {
      font-family: var(--font-display);
      font-size: 1rem;
      font-weight: 700;
      letter-spacing: -0.01em;
      color: var(--topbar-ink);
    }

    .sandbox-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 6px;
      background-color: var(--topbar-surface);
      border: 1px solid rgba(52, 211, 153, 0.4);
      color: var(--topbar-accent);
      font-family: var(--font-mono);
      font-size: 0.7rem;
      font-weight: 600;
      letter-spacing: 0.04em;
    }

    .addr-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 6px;
      background-color: #22312D;
      border: 1px solid var(--topbar-border);
      color: #D6DFDA;
      font-family: var(--font-mono);
      font-size: 0.76rem;
      font-weight: 500;
    }

    .topbar-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 38px;
      padding: 6px 13px;
      border-radius: 8px;
      border: 1px solid #354A44;
      background-color: #22312D;
      color: var(--topbar-ink);
      font-size: 0.84rem;
      font-weight: 600;
      text-decoration: none;
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    .topbar-link:hover {
      background-color: #2A3D38;
      border-color: var(--topbar-accent);
    }

    .topbar-link:active {
      background-color: var(--topbar-surface);
    }

    /* Main Container */
    .container {
      max-width: 1180px;
      margin: 0 auto;
      padding: 24px 24px 48px;
    }

    .page-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      margin-bottom: 18px;
    }

    .page-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: clamp(1.2rem, 1.05rem + 0.65vw, 1.45rem);
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--ink);
    }

    /* Non-JS fallback banner */
    .fallback-banner {
      margin-bottom: 16px;
      padding: 10px 14px;
      border-radius: 8px;
      background-color: var(--up-bg);
      border: 1px solid var(--up-border);
      color: var(--up-fg);
      font-size: 0.88rem;
      font-weight: 500;
    }

    /* Overlay Toast (zero layout shift) */
    .toast-region {
      position: fixed;
      top: 72px;
      right: 20px;
      z-index: 50;
      pointer-events: none;
      max-width: 360px;
    }

    .toast {
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 11px 14px;
      border-radius: 10px;
      background-color: #FFFFFF;
      color: var(--brand);
      border: 1px solid var(--brand-border);
      box-shadow: 0 2px 8px rgba(31, 36, 33, 0.08);
      font-size: 0.86rem;
      font-weight: 600;
      opacity: 0;
      transform: translateY(-6px);
      transition: opacity 150ms ease, transform 150ms ease;
    }

    .toast[data-visible="true"] {
      opacity: 1;
      transform: translateY(0);
    }

    .toast[data-tone="error"] {
      background-color: var(--down-bg);
      color: var(--down-fg);
      border-color: var(--down-border);
      box-shadow: 0 2px 8px rgba(185, 28, 28, 0.12);
    }

    .toast-close {
      background: transparent;
      border: 0;
      color: inherit;
      padding: 4px 6px;
      border-radius: 6px;
      font-size: 0.85rem;
      font-weight: 700;
      line-height: 1;
      flex-shrink: 0;
    }

    .toast-close:hover {
      background: var(--brand-soft);
    }

    .toast[data-tone="error"] .toast-close:hover {
      background: rgba(185, 28, 28, 0.1);
    }

    /* Control Grid (2 side-by-side cards) */
    .control-grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
      gap: 16px;
      margin-bottom: 20px;
      align-items: stretch;
    }

    .card {
      background-color: var(--surface);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 18px 20px;
    }

    .card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }

    .card-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 0.98rem;
      font-weight: 700;
      color: var(--ink);
    }

    /* Status Badges */
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 6px;
      border: 1px solid transparent;
      font-size: 0.78rem;
      font-weight: 600;
      line-height: 1.35;
      white-space: nowrap;
    }

    .badge-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: currentColor;
      flex-shrink: 0;
    }

    .badge-up {
      background-color: var(--up-bg);
      color: var(--up-fg);
      border-color: var(--up-border);
    }

    .badge-warn {
      background-color: var(--warn-bg);
      color: var(--warn-fg);
      border-color: var(--warn-border);
    }

    .badge-down {
      background-color: var(--down-bg);
      color: var(--down-fg);
      border-color: var(--down-border);
    }

    .badge-anomaly {
      background-color: var(--anom-bg);
      color: var(--anom-fg);
      border-color: var(--anom-border);
    }

    .badge-neutral {
      background-color: var(--neutral-bg);
      color: var(--neutral-fg);
      border-color: var(--neutral-border);
    }

    /* Segmented Quick Controls */
    .segment-group {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      padding: 5px;
      background-color: var(--surface-subtle);
      border: 1px solid var(--line);
      border-radius: 10px;
    }

    .seg-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      min-height: 44px;
      padding: 8px 10px;
      border-radius: 7px;
      border: 1px solid transparent;
      background-color: transparent;
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 0.85rem;
      font-weight: 600;
      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
    }

    .seg-btn:hover:not(:disabled) {
      background-color: var(--surface-elevated);
      border-color: var(--line);
    }

    .seg-btn:active:not(:disabled) {
      background-color: var(--canvas);
    }

    .seg-btn[aria-pressed="true"] {
      background-color: var(--brand);
      border-color: var(--brand-hover);
      color: #FFFFFF;
      box-shadow: 0 1px 2px rgba(24, 35, 32, 0.14);
    }

    .seg-btn[aria-pressed="true"]:hover:not(:disabled) {
      background-color: var(--brand-hover);
    }

    .seg-btn[data-mode="slow"][aria-pressed="true"] {
      background-color: var(--warn-fg);
      border-color: #92400E;
      color: #FFFFFF;
    }

    .seg-btn[data-mode="down"][aria-pressed="true"] {
      background-color: var(--down-fg);
      border-color: #991B1B;
      color: #FFFFFF;
    }

    .seg-btn[data-mode="anomaly"][aria-pressed="true"] {
      background-color: var(--anom-fg);
      border-color: #831843;
      color: #FFFFFF;
    }

    /* Scenario Parameter Form */
    .param-form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .param-row {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
      gap: 10px;
      align-items: end;
    }

    .field {
      display: flex;
      flex-direction: column;
      gap: 5px;
      min-width: 0;
    }

    .field label {
      font-size: 0.78rem;
      font-weight: 600;
      color: var(--ink);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .field input,
    .field select {
      width: 100%;
      min-height: 42px;
      padding: 8px 10px;
      border-radius: 8px;
      border: 1px solid var(--line-control);
      background-color: var(--surface-elevated);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 0.86rem;
      transition: border-color 150ms ease, background-color 150ms ease;
    }

    .field input[type="number"] {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .field input:hover,
    .field select:hover {
      border-color: var(--ink);
    }

    .btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 42px;
      padding: 8px 18px;
      border-radius: 8px;
      border: 1px solid var(--brand-hover);
      background-color: var(--brand);
      color: #FFFFFF;
      font-family: var(--font-sans);
      font-size: 0.87rem;
      font-weight: 600;
      white-space: nowrap;
      transition: background-color 150ms ease;
    }

    .btn-primary:hover:not(:disabled) {
      background-color: var(--brand-hover);
    }

    .btn-primary:active:not(:disabled) {
      background-color: #075440;
    }

    .field-error {
      margin: 0;
      font-size: 0.82rem;
      font-weight: 500;
      color: var(--down-fg);
      min-height: 1.2em;
    }

    /* Endpoints Table Card */
    .table-card {
      padding: 0;
      overflow: hidden;
    }

    .table-card-head {
      padding: 16px 20px;
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .count-chip {
      font-family: var(--font-mono);
      font-size: 0.78rem;
      font-weight: 500;
      color: var(--ink-muted);
      background-color: var(--surface-subtle);
      border: 1px solid var(--line);
      padding: 3px 9px;
      border-radius: 6px;
    }

    .table-wrap {
      width: 100%;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.88rem;
    }

    thead th {
      background-color: var(--surface-subtle);
      color: var(--ink-muted);
      font-size: 0.78rem;
      font-weight: 600;
      text-align: left;
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
    }

    tbody td {
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
      vertical-align: middle;
    }

    tbody tr:last-child td {
      border-bottom: 0;
    }

    tbody tr:hover {
      background-color: #FAF8F3;
    }

    .col-service {
      width: 26%;
    }

    .col-status {
      width: 18%;
    }

    .col-focus {
      width: 36%;
      color: var(--ink-muted);
    }

    .col-actions {
      width: 20%;
      white-space: nowrap;
    }

    .svc-name {
      display: block;
      font-weight: 600;
      color: var(--ink);
      line-height: 1.35;
    }

    .svc-path {
      display: block;
      margin-top: 2px;
      font-family: var(--font-mono);
      font-size: 0.79rem;
      color: var(--ink-muted);
      word-break: break-all;
    }

    .action-group {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .btn-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      min-height: 36px;
      padding: 6px 11px;
      border-radius: 7px;
      border: 1px solid var(--line-control);
      background-color: var(--surface-elevated);
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 0.8rem;
      font-weight: 600;
      text-decoration: none;
      transition: background-color 150ms ease, border-color 150ms ease, color 150ms ease;
    }

    .btn-action:hover:not(:disabled) {
      background-color: var(--surface-subtle);
      border-color: var(--ink);
    }

    .btn-action:active:not(:disabled) {
      background-color: var(--line);
    }

    .btn-action-open {
      border-color: var(--brand-border);
      background-color: var(--brand-soft);
      color: var(--brand-ink);
    }

    .btn-action-open:hover {
      background-color: #DCF2EA;
      border-color: var(--brand);
    }

    .btn-action[data-copied="true"] {
      border-color: var(--up-border);
      background-color: var(--up-bg);
      color: var(--up-fg);
    }

    /* Footer */
    .page-footer {
      margin-top: 20px;
      padding-top: 14px;
      border-top: 1px solid var(--line);
      display: flex;
      align-items: center;
      justify-content: flex-end;
      gap: 12px;
      flex-wrap: wrap;
      font-size: 0.8rem;
      color: var(--ink-muted);
    }

    .footer-links {
      display: inline-flex;
      align-items: center;
      gap: 14px;
    }

    .footer-links a {
      color: var(--brand-ink);
      font-family: var(--font-mono);
      font-size: 0.78rem;
      font-weight: 500;
      text-decoration: none;
    }

    .footer-links a:hover {
      text-decoration: underline;
    }

    /* Tablet breakpoint: stack 2-column controls, keep parameter fields horizontal */
    @media (max-width: 1020px) {
      .control-grid {
        grid-template-columns: 1fr;
      }

      .col-service { width: 28%; }
      .col-status { width: 18%; }
      .col-focus { width: 32%; }
      .col-actions { width: 22%; }
    }

    /* Narrow / Mobile breakpoint: reflow parameters and table rows cleanly */
    @media (max-width: 780px) {
      .topbar-inner {
        padding: 10px 16px;
      }

      .topbar-link {
        min-height: 44px;
        width: 100%;
        justify-content: center;
      }

      .container {
        padding: 18px 14px 36px;
      }

      .card {
        padding: 16px;
      }

      .segment-group {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }

      .param-row {
        grid-template-columns: 1fr;
      }

      .field input,
      .field select,
      .btn-primary {
        min-height: 44px;
        width: 100%;
      }

      .toast-region {
        left: 14px;
        right: 14px;
        top: 66px;
        max-width: none;
      }

      /* Reflow table into stacked rows with zero horizontal overflow */
      table, tbody, tr, td {
        display: block;
        width: 100%;
      }

      thead {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
      }

      tbody tr {
        padding: 14px 16px;
        border-bottom: 1px solid var(--line);
      }

      tbody tr:last-child {
        border-bottom: 0;
      }

      tbody td {
        padding: 4px 0;
        border-bottom: 0;
        width: auto !important;
        white-space: normal;
      }

      .col-status {
        margin-top: 6px;
      }

      .col-focus {
        margin-top: 6px;
        font-size: 0.84rem;
      }

      .col-actions {
        margin-top: 10px;
      }

      .action-group {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        width: 100%;
        gap: 8px;
      }

      .btn-action {
        min-height: 44px;
        width: 100%;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
  </style>
</head>
<body>
  <a class="skip-link" href="#main-content">Langsung ke konten utama</a>

  <header class="topbar" data-surface="dark">
    <div class="topbar-inner">
      <div class="brand-group">
        <span class="brand-mark" aria-hidden="true">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M19.07 4.93A10 10 0 0 0 6.99 3.34"/>
            <path d="M4 6h.01"/>
            <path d="M2.29 9.62A10 10 0 1 0 21.31 8.35"/>
            <path d="M16.24 7.76A6 6 0 1 0 8.23 16.67"/>
            <path d="M12 18h.01"/>
            <path d="M17.99 11.66A6 6 0 0 1 15.77 16.67"/>
            <circle cx="12" cy="12" r="2"/>
            <path d="m13.41 10.59 5.66-5.66"/>
          </svg>
        </span>
        <span class="brand-name">PRIMA Sandbox</span>
        <span class="sandbox-tag">SANDBOX</span>
        <span class="addr-tag">{{.Addr}}</span>
      </div>

      <nav aria-label="Tautan aplikasi utama">
        <a class="topbar-link" href="http://localhost:5173" target="_blank" rel="noopener">
          <span>Buka Aplikasi PRIMA</span>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M15 3h6v6"/>
            <path d="M10 14 21 3"/>
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
          </svg>
        </a>
      </nav>
    </div>
  </header>

  <div class="toast-region" aria-live="polite" aria-atomic="true">
    <div id="toast" class="toast" role="status" data-visible="false" data-tone="ok" hidden>
      <span id="toast-text"></span>
      <button type="button" id="toast-close" class="toast-close" aria-label="Tutup notifikasi">&times;</button>
    </div>
  </div>

  <main id="main-content" class="container">
    <div class="page-head">
      <h1 class="page-title">Panel Kontrol Virtual Mock Website</h1>
    </div>

    {{if .Updated}}
    <div class="fallback-banner" role="status">Konfigurasi sandbox berhasil diperbarui.</div>
    {{end}}

    <div class="control-grid">
      <section class="card" aria-labelledby="heading-dinamis">
        <div class="card-header">
          <h2 id="heading-dinamis" class="card-title">Kontrol Cepat</h2>
          <span id="dynamic-active-badge" class="badge badge-{{.DynamicBadgeTone}}">
            <span class="badge-dot" aria-hidden="true"></span>
            <span id="dynamic-active-text">{{.DynamicBadgeText}}</span>
          </span>
        </div>

        <form id="dynamic-mode-form" method="POST" action="/control/update">
          <div class="segment-group" role="group" aria-label="Pilih mode respons /sites/dinamis">
            <button type="submit" name="dynamic_mode" value="up" data-mode="up" class="seg-btn" aria-pressed="{{if eq .State.DynamicMode "up"}}true{{else}}false{{end}}">UP 200</button>
            <button type="submit" name="dynamic_mode" value="slow" data-mode="slow" class="seg-btn" aria-pressed="{{if eq .State.DynamicMode "slow"}}true{{else}}false{{end}}">Lambat</button>
            <button type="submit" name="dynamic_mode" value="down" data-mode="down" class="seg-btn" aria-pressed="{{if eq .State.DynamicMode "down"}}true{{else}}false{{end}}">DOWN</button>
            <button type="submit" name="dynamic_mode" value="anomaly" data-mode="anomaly" class="seg-btn" aria-pressed="{{if eq .State.DynamicMode "anomaly"}}true{{else}}false{{end}}">Anomali</button>
          </div>
        </form>
      </section>

      <section class="card" aria-labelledby="heading-param">
        <div class="card-header">
          <h2 id="heading-param" class="card-title">Parameter Skenario</h2>
        </div>

        <form id="param-form" class="param-form" method="POST" action="/control/update" novalidate>
          <div class="param-row">
            <div class="field">
              <label for="down_status_code">Kode HTTP /down-500</label>
              <select id="down_status_code" name="down_status_code">
                <option value="500" {{if eq .State.DownStatusCode 500}}selected{{end}}>500 Server Error</option>
                <option value="503" {{if eq .State.DownStatusCode 503}}selected{{end}}>503 Unavailable</option>
                <option value="404" {{if eq .State.DownStatusCode 404}}selected{{end}}>404 Not Found</option>
              </select>
            </div>

            <div class="field">
              <label for="dynamic_anomaly_kind">Anomali /dinamis</label>
              <select id="dynamic_anomaly_kind" name="dynamic_anomaly_kind">
                <option value="judol" {{if eq .State.DynamicAnomalyKind "judol"}}selected{{end}}>Judol</option>
                <option value="defacement" {{if eq .State.DynamicAnomalyKind "defacement"}}selected{{end}}>Defacement</option>
              </select>
            </div>

            <div class="field">
              <label for="slow_delay_ms">Delay lambat (ms)</label>
              <input id="slow_delay_ms" name="slow_delay_ms" type="number" min="100" max="30000" step="100" required value="{{.State.SlowDelayMs}}">
            </div>

            <button id="param-submit-btn" type="submit" class="btn-primary">Terapkan</button>
          </div>
          <p id="param-error" class="field-error" role="alert"></p>
        </form>
      </section>
    </div>

    <section class="card table-card" aria-labelledby="heading-endpoints">
      <div class="table-card-head">
        <h2 id="heading-endpoints" class="card-title">Daftar Endpoint Pengujian</h2>
        <span class="count-chip">{{len .Scenarios}} endpoint</span>
      </div>

      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col" class="col-service">Layanan &amp; Endpoint</th>
              <th scope="col" class="col-status">Perilaku Aktif</th>
              <th scope="col" class="col-focus">Fokus Uji PRIMA</th>
              <th scope="col" class="col-actions">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {{range .Scenarios}}
            <tr>
              <td class="col-service">
                <span class="svc-name">{{.Name}}</span>
                <code class="svc-path">{{.Slug}}</code>
              </td>
              <td class="col-status">
                <span
                  {{if .IsDynamic}}id="row-badge-dinamis"{{else if .IsSlow}}id="row-badge-lambat"{{else if .IsDown}}id="row-badge-down"{{end}}
                  class="badge badge-{{.BadgeTone}}"
                >
                  <span class="badge-dot" aria-hidden="true"></span>
                  <span class="badge-label">{{.BadgeText}}</span>
                </span>
              </td>
              <td class="col-focus">{{.Focus}}</td>
              <td class="col-actions">
                <div class="action-group">
                  <a class="btn-action btn-action-open" href="{{.Slug}}" target="_blank" rel="noopener">
                    <span>Buka</span>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M15 3h6v6"/>
                      <path d="M10 14 21 3"/>
                      <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
                    </svg>
                  </a>
                  <button
                    type="button"
                    class="btn-action btn-copy"
                    data-copy-url="http://{{$.Addr}}{{.Slug}}"
                    aria-label="Salin URL penuh untuk {{.Name}}"
                  >Salin URL</button>
                </div>
              </td>
            </tr>
            {{end}}
          </tbody>
        </table>
      </div>
    </section>

    <footer class="page-footer">
      <div class="footer-links">
        <a href="/health" target="_blank" rel="noopener">/health</a>
        <a href="/api/control" target="_blank" rel="noopener">/api/control</a>
      </div>
    </footer>
  </main>

  <script>
    (function () {
      const toastEl = document.getElementById('toast');
      const toastText = document.getElementById('toast-text');
      const toastClose = document.getElementById('toast-close');
      const dynamicForm = document.getElementById('dynamic-mode-form');
      const paramForm = document.getElementById('param-form');
      const paramError = document.getElementById('param-error');
      const paramSubmitBtn = document.getElementById('param-submit-btn');
      let toastTimer = null;

      function hideToast() {
        if (!toastEl) return;
        toastEl.dataset.visible = 'false';
        window.setTimeout(function () {
          if (toastEl.dataset.visible === 'false') {
            toastEl.hidden = true;
          }
        }, 160);
      }

      function showToast(message, tone) {
        if (!toastEl || !toastText) return;
        if (toastTimer) window.clearTimeout(toastTimer);
        toastText.textContent = message;
        toastEl.dataset.tone = tone === 'error' ? 'error' : 'ok';
        toastEl.hidden = false;
        window.requestAnimationFrame(function () {
          toastEl.dataset.visible = 'true';
        });
        toastTimer = window.setTimeout(hideToast, 3200);
      }

      if (toastClose) {
        toastClose.addEventListener('click', hideToast);
      }
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && toastEl && !toastEl.hidden) {
          hideToast();
        }
      });

      function setBadge(el, tone, text) {
        if (!el) return;
        el.className = 'badge badge-' + tone;
        const label = el.querySelector('.badge-label') || el.querySelector('#dynamic-active-text');
        if (label) {
          label.textContent = text;
        }
      }

      function computeDynamicBadge(state) {
        if (state.dynamic_mode === 'slow') {
          return { text: 'Lambat ' + state.dynamic_delay_ms + ' ms', tone: 'warn' };
        }
        if (state.dynamic_mode === 'down') {
          return { text: 'DOWN 500', tone: 'down' };
        }
        if (state.dynamic_mode === 'anomaly') {
          return {
            text: state.dynamic_anomaly_kind === 'defacement' ? 'Anomali Deface' : 'Anomali Judol',
            tone: 'anomaly'
          };
        }
        return { text: 'UP 200', tone: 'up' };
      }

      function applyStateToUI(state) {
        const dyn = computeDynamicBadge(state);
        setBadge(document.getElementById('dynamic-active-badge'), dyn.tone, dyn.text);
        setBadge(document.getElementById('row-badge-dinamis'), dyn.tone, dyn.text);
        setBadge(document.getElementById('row-badge-lambat'), 'warn', 'Lambat ' + state.slow_delay_ms + ' ms');
        setBadge(document.getElementById('row-badge-down'), 'down', 'DOWN ' + state.down_status_code);

        const segButtons = document.querySelectorAll('#dynamic-mode-form .seg-btn');
        segButtons.forEach(function (btn) {
          btn.setAttribute('aria-pressed', btn.dataset.mode === state.dynamic_mode ? 'true' : 'false');
        });

        const downSelect = document.getElementById('down_status_code');
        const anomSelect = document.getElementById('dynamic_anomaly_kind');
        const delayInput = document.getElementById('slow_delay_ms');
        if (downSelect) downSelect.value = String(state.down_status_code);
        if (anomSelect) anomSelect.value = state.dynamic_anomaly_kind;
        if (delayInput) delayInput.value = String(state.slow_delay_ms);
      }

      async function postControl(payload) {
        const res = await fetch('/api/control', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(function () { return {}; });
        if (!res.ok) {
          throw new Error(data.error || ('Gagal memperbarui konfigurasi (HTTP ' + res.status + ')'));
        }
        return data;
      }

      if (dynamicForm) {
        dynamicForm.addEventListener('submit', async function (ev) {
          const submitter = ev.submitter;
          if (!submitter || !submitter.dataset.mode) return;
          ev.preventDefault();

          const mode = submitter.dataset.mode;
          const buttons = dynamicForm.querySelectorAll('button');
          buttons.forEach(function (b) { b.disabled = true; });
          dynamicForm.setAttribute('aria-busy', 'true');

          try {
            const updated = await postControl({ dynamic_mode: mode });
            applyStateToUI(updated);
            const dyn = computeDynamicBadge(updated);
            showToast('Mode /sites/dinamis diubah ke ' + dyn.text + '.', 'ok');
          } catch (err) {
            showToast(err.message || 'Gagal mengubah mode /sites/dinamis.', 'error');
          } finally {
            buttons.forEach(function (b) { b.disabled = false; });
            dynamicForm.removeAttribute('aria-busy');
          }
        });
      }

      if (paramForm) {
        paramForm.addEventListener('submit', async function (ev) {
          ev.preventDefault();
          if (paramError) paramError.textContent = '';

          const downCode = Number(document.getElementById('down_status_code').value);
          const anomalyKind = document.getElementById('dynamic_anomaly_kind').value;
          const delayMs = Number(document.getElementById('slow_delay_ms').value);

          if (!Number.isInteger(delayMs) || delayMs < 100 || delayMs > 30000) {
            if (paramError) {
              paramError.textContent = 'Delay lambat harus bilangan bulat antara 100 sampai 30000 ms.';
            }
            document.getElementById('slow_delay_ms').focus();
            return;
          }

          if (paramSubmitBtn) {
            paramSubmitBtn.disabled = true;
            paramSubmitBtn.textContent = 'Menyimpan...';
          }
          paramForm.setAttribute('aria-busy', 'true');

          try {
            const updated = await postControl({
              down_status_code: downCode,
              dynamic_anomaly_kind: anomalyKind,
              slow_delay_ms: delayMs,
              dynamic_delay_ms: delayMs
            });
            applyStateToUI(updated);
            showToast('Parameter skenario berhasil diterapkan.', 'ok');
          } catch (err) {
            const msg = err.message || 'Gagal menyimpan parameter skenario.';
            if (paramError) paramError.textContent = msg;
            showToast(msg, 'error');
          } finally {
            if (paramSubmitBtn) {
              paramSubmitBtn.disabled = false;
              paramSubmitBtn.textContent = 'Terapkan';
            }
            paramForm.removeAttribute('aria-busy');
          }
        });
      }

      async function copyText(text) {
        if (navigator.clipboard && window.isSecureContext) {
          await navigator.clipboard.writeText(text);
          return;
        }
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (!ok) {
          throw new Error('Clipboard tidak tersedia');
        }
      }

      document.querySelectorAll('.btn-copy').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          const url = btn.dataset.copyUrl;
          if (!url) return;
          try {
            await copyText(url);
            btn.dataset.copied = 'true';
            btn.textContent = 'Tersalin';
            showToast('URL disalin: ' + url, 'ok');
            window.setTimeout(function () {
              btn.dataset.copied = 'false';
              btn.textContent = 'Salin URL';
            }, 1800);
          } catch (_err) {
            showToast('Gagal menyalin URL ke clipboard.', 'error');
          }
        });
      });
    })();
  </script>
</body>
</html>
`))

var sitePageTmpl = template.Must(template.New("site").Parse(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{{.Title}}</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='1' y='1' width='30' height='30' rx='7' fill='%23F7F6F2' stroke='%23DAD5CA' stroke-width='1.5'/%3E%3Cpath d='M10 9.5h7.2c3.5 0 5.8 2 5.8 5.2 0 3.2-2.3 5.2-5.8 5.2H13.5v4.6H10V9.5z' fill='%23182320'/%3E%3Cpath d='M10 7.5h7.8c4.4 0 7.2 2.8 7.2 7.2s-2.8 7.2-7.2 7.2h-4.3v4.1h-3.5V19h7.6c2.5 0 4.1-1.6 4.1-4.3s-1.6-4.3-4.1-4.3H10V7.5z' fill='%230B7B5E'/%3E%3Cpath d='M13.5 18.2l3.1-3.1 2.2 2.1 4.1-4.2' fill='none' stroke='%23D4A72C' stroke-width='2.1' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E" />
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@600;700;800&display=swap">
  <style>
    :root {
      color-scheme: light;
      --font-display: 'Plus Jakarta Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
      --font-sans: 'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
      --font-mono: 'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;

      --canvas: #F7F6F2;
      --surface: #FFFDF9;
      --surface-subtle: #F1EFE9;
      --line: #E7E3DA;
      --line-control: #8A8579;

      --ink: #1F2421;
      --ink-muted: #5C635E;

      --topbar: #182320;
      --topbar-surface: #1F3730;
      --topbar-border: #283834;
      --topbar-ink: #F7F6F2;
      --topbar-accent: #34D399;

      --brand: #0B7B5E;
      --brand-hover: #09654D;
      --brand-ink: #0A7257;
      --brand-soft: #ECF7F3;

      --up-fg: #15803D;
      --up-bg: #ECFDF3;
      --up-border: #B7E8C9;

      --warn-fg: #B45309;
      --warn-bg: #FFFBEB;
      --warn-border: #F3D598;

      --down-fg: #B91C1C;
      --down-bg: #FEF2F2;
      --down-border: #F5C2C2;

      --anom-fg: #9D174D;
      --anom-bg: #FDF2F8;
      --anom-border: #F3BED4;

      --neutral-fg: #475569;
      --neutral-bg: #F1EFE9;
      --neutral-border: #CBD5E1;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    html {
      background-color: var(--canvas);
      color: var(--ink);
    }

    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      font-family: var(--font-sans);
      background-color: var(--canvas);
      color: var(--ink);
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }

    a[href] {
      cursor: pointer;
    }

    :focus-visible {
      outline: 2px solid var(--brand);
      outline-offset: 2px;
    }

    [data-surface="dark"] :focus-visible {
      outline-color: var(--topbar-accent);
    }

    .topbar {
      background-color: var(--topbar);
      border-bottom: 1px solid var(--topbar-border);
      color: var(--topbar-ink);
    }

    .topbar-inner {
      max-width: 720px;
      margin: 0 auto;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
    }

    .brand-group {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }

    .brand-name {
      font-family: var(--font-display);
      font-size: 0.92rem;
      font-weight: 700;
      color: var(--topbar-ink);
      text-decoration: none;
    }

    .brand-name:hover {
      text-decoration: underline;
    }

    .sandbox-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 5px;
      background-color: var(--topbar-surface);
      border: 1px solid rgba(52, 211, 153, 0.4);
      color: var(--topbar-accent);
      font-family: var(--font-mono);
      font-size: 0.68rem;
      font-weight: 600;
      letter-spacing: 0.04em;
    }

    .endpoint-chip {
      font-family: var(--font-mono);
      font-size: 0.78rem;
      color: #D6DFDA;
      background-color: #22312D;
      border: 1px solid var(--topbar-border);
      padding: 2px 8px;
      border-radius: 5px;
    }

    .stage {
      flex: 1;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      padding: 36px 20px 56px;
    }

    .card {
      width: 100%;
      max-width: 680px;
      background-color: var(--surface);
      border: 1px solid var(--line);
      border-radius: 14px;
      overflow: hidden;
      box-shadow: 0 2px 10px rgba(31, 36, 33, 0.04);
    }

    .card-strip {
      height: 5px;
      width: 100%;
    }

    .strip-up { background-color: var(--up-fg); }
    .strip-warn { background-color: var(--warn-fg); }
    .strip-down { background-color: var(--down-fg); }
    .strip-anomaly { background-color: var(--anom-fg); }
    .strip-neutral { background-color: #64748B; }

    .card-body {
      padding: 24px 26px 22px;
    }

    .status-row {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 10px;
      border-radius: 6px;
      border: 1px solid transparent;
      font-size: 0.78rem;
      font-weight: 600;
    }

    .badge-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background-color: currentColor;
      flex-shrink: 0;
    }

    .badge-up { background-color: var(--up-bg); color: var(--up-fg); border-color: var(--up-border); }
    .badge-warn { background-color: var(--warn-bg); color: var(--warn-fg); border-color: var(--warn-border); }
    .badge-down { background-color: var(--down-bg); color: var(--down-fg); border-color: var(--down-border); }
    .badge-anomaly { background-color: var(--anom-bg); color: var(--anom-fg); border-color: var(--anom-border); }
    .badge-neutral { background-color: var(--neutral-bg); color: var(--neutral-fg); border-color: var(--neutral-border); }

    .code-pill {
      display: inline-flex;
      align-items: center;
      padding: 3px 9px;
      border-radius: 6px;
      background-color: var(--surface-subtle);
      border: 1px solid var(--line);
      font-family: var(--font-mono);
      font-size: 0.77rem;
      font-weight: 600;
      color: var(--ink);
    }

    h1 {
      margin: 0 0 4px;
      font-family: var(--font-display);
      font-size: clamp(1.25rem, 1.1rem + 0.65vw, 1.55rem);
      font-weight: 700;
      letter-spacing: -0.02em;
      color: var(--ink);
      line-height: 1.25;
    }

    .opd-line {
      margin: 0 0 14px;
      font-size: 0.88rem;
      font-weight: 500;
      color: var(--ink-muted);
    }

    .summary {
      margin: 0 0 20px;
      font-size: 0.94rem;
      color: var(--ink);
    }

    .meta-grid {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px 18px;
      padding: 14px 16px;
      border-radius: 10px;
      background-color: var(--surface-subtle);
      border: 1px solid var(--line);
    }

    .meta-item {
      min-width: 0;
    }

    .meta-label {
      margin: 0 0 2px;
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--ink-muted);
    }

    .meta-value {
      margin: 0;
      font-size: 0.86rem;
      font-weight: 600;
      color: var(--ink);
      word-break: break-word;
    }

    .meta-mono {
      font-family: var(--font-mono);
      font-size: 0.82rem;
    }

    .incident-banner {
      margin-top: 18px;
      margin-bottom: 12px;
      padding: 10px 14px;
      border-radius: 10px;
      background-color: var(--anom-bg);
      border: 1px solid var(--anom-border);
      color: var(--anom-fg);
    }

    .incident-title {
      margin: 0;
      font-size: 0.86rem;
      font-weight: 700;
    }

    .payload-box {
      padding: 14px 16px;
      border-radius: 10px;
      background-color: #FFFFFF;
      border: 1px dashed var(--anom-border);
    }

    .payload-label {
      margin: 0 0 6px;
      font-family: var(--font-mono);
      font-size: 0.74rem;
      font-weight: 600;
      color: var(--anom-fg);
    }

    .payload-text {
      margin: 0;
      font-size: 0.92rem;
      color: var(--ink);
    }

    .card-footer {
      padding: 14px 26px;
      border-top: 1px solid var(--line);
      background-color: #FAF8F3;
      display: flex;
      align-items: center;
      justify-content: flex-start;
    }

    .back-link {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 40px;
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid var(--line-control);
      background-color: #FFFFFF;
      color: var(--ink);
      font-size: 0.84rem;
      font-weight: 600;
      text-decoration: none;
      transition: background-color 150ms ease, border-color 150ms ease;
    }

    .back-link:hover {
      background-color: var(--surface-subtle);
      border-color: var(--ink);
    }

    @media (max-width: 600px) {
      .topbar-inner {
        padding: 10px 16px;
      }

      .stage {
        padding: 20px 14px 40px;
      }

      .card-body {
        padding: 20px 18px 18px;
      }

      .meta-grid {
        grid-template-columns: 1fr;
      }

      .card-footer {
        padding: 12px 18px;
      }

      .back-link {
        min-height: 44px;
        width: 100%;
        justify-content: center;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
  </style>
</head>
<body>
  <header class="topbar" data-surface="dark">
    <div class="topbar-inner">
      <div class="brand-group">
        <a class="brand-name" href="/control">PRIMA Sandbox</a>
        <span class="sandbox-tag">SANDBOX</span>
      </div>
      <code class="endpoint-chip">{{.Endpoint}}</code>
    </div>
  </header>

  <main class="stage">
    <article class="card">
      <div class="card-strip strip-{{.Tone}}" aria-hidden="true"></div>

      <div class="card-body">
        <div class="status-row">
          <span class="badge badge-{{.Tone}}">
            <span class="badge-dot" aria-hidden="true"></span>
            <span>{{.StatusLabel}}</span>
          </span>
          <span class="code-pill">HTTP {{.StatusCode}}</span>
          {{if .DelayLabel}}
          <span class="code-pill">{{.DelayLabel}}</span>
          {{end}}
        </div>

        <h1>{{.Heading}}</h1>
        <p class="opd-line">{{.OPD}}</p>
        <p class="summary">{{.Summary}}</p>

        <dl class="meta-grid">
          {{range .Meta}}
          <div class="meta-item">
            <dt class="meta-label">{{.Label}}</dt>
            <dd class="meta-value{{if .Mono}} meta-mono{{end}}">{{.Value}}</dd>
          </div>
          {{end}}
        </dl>

        {{if .IsAnomaly}}
        <div class="incident-banner" role="alert">
          <p class="incident-title">{{.AnomalyTitle}}</p>
        </div>
        <section class="payload-box" aria-label="Konten uji deteksi otomatis">
          <p class="payload-label">KONTEN UJI DETEKSI OTOMATIS</p>
          <p class="payload-text">{{.AnomalyPayload}}</p>
        </section>
        {{end}}
      </div>

      <footer class="card-footer">
        <a class="back-link" href="/control">&larr; Kembali ke Panel Sandbox</a>
      </footer>
    </article>
  </main>
</body>
</html>
`))
