// Command mocksite menjalankan server Virtual Mock Website (Analytics Test Sandbox)
// secara terpisah dari biner produksi cmd/api pada 127.0.0.1:9090.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html/template"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const (
	defaultListenAddr    = "127.0.0.1:9090"
	defaultSlowDelayMs   = 3500
	defaultDownCode      = http.StatusInternalServerError
	minConfigurableDelay = 100
	maxConfigurableDelay = 30000
)

// SandboxState menyimpan konfigurasi runtime skenario virtual yang dapat diubah real-time.
type SandboxState struct {
	mu                 sync.RWMutex
	DynamicMode        string    `json:"dynamic_mode"`
	DynamicAnomalyKind string    `json:"dynamic_anomaly_kind"`
	DynamicDelayMs     int       `json:"dynamic_delay_ms"`
	SlowDelayMs        int       `json:"slow_delay_ms"`
	DownStatusCode     int       `json:"down_status_code"`
	UpdatedAt          time.Time `json:"updated_at"`
}

// StateSnapshot adalah salinan immutable dari SandboxState untuk dibaca tanpa lock.
type StateSnapshot struct {
	DynamicMode        string    `json:"dynamic_mode"`
	DynamicAnomalyKind string    `json:"dynamic_anomaly_kind"`
	DynamicDelayMs     int       `json:"dynamic_delay_ms"`
	SlowDelayMs        int       `json:"slow_delay_ms"`
	DownStatusCode     int       `json:"down_status_code"`
	UpdatedAt          time.Time `json:"updated_at"`
}

// StateUpdateRequest menampung permintaan pembaruan konfigurasi sandbox.
type StateUpdateRequest struct {
	DynamicMode        *string `json:"dynamic_mode,omitempty"`
	DynamicAnomalyKind *string `json:"dynamic_anomaly_kind,omitempty"`
	DynamicDelayMs     *int    `json:"dynamic_delay_ms,omitempty"`
	SlowDelayMs        *int    `json:"slow_delay_ms,omitempty"`
	DownStatusCode     *int    `json:"down_status_code,omitempty"`
}

func newDefaultState() *SandboxState {
	return &SandboxState{
		DynamicMode:        "up",
		DynamicAnomalyKind: "judol",
		DynamicDelayMs:     defaultSlowDelayMs,
		SlowDelayMs:        defaultSlowDelayMs,
		DownStatusCode:     defaultDownCode,
		UpdatedAt:          time.Now().UTC(),
	}
}

func (s *SandboxState) Snapshot() StateSnapshot {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return StateSnapshot{
		DynamicMode:        s.DynamicMode,
		DynamicAnomalyKind: s.DynamicAnomalyKind,
		DynamicDelayMs:     s.DynamicDelayMs,
		SlowDelayMs:        s.SlowDelayMs,
		DownStatusCode:     s.DownStatusCode,
		UpdatedAt:          s.UpdatedAt,
	}
}

func (s *SandboxState) Update(req StateUpdateRequest) (StateSnapshot, error) {
	s.mu.Lock()
	defer s.mu.Unlock()

	nextMode := s.DynamicMode
	nextAnomaly := s.DynamicAnomalyKind
	nextDynDelay := s.DynamicDelayMs
	nextSlowDelay := s.SlowDelayMs
	nextDownCode := s.DownStatusCode

	if req.DynamicMode != nil {
		mode := strings.ToLower(strings.TrimSpace(*req.DynamicMode))
		switch mode {
		case "up", "slow", "down", "anomaly":
			nextMode = mode
		default:
			return StateSnapshot{}, fmt.Errorf("dynamic_mode harus salah satu dari: up, slow, down, anomaly (didapat %q)", *req.DynamicMode)
		}
	}

	if req.DynamicAnomalyKind != nil {
		kind := strings.ToLower(strings.TrimSpace(*req.DynamicAnomalyKind))
		switch kind {
		case "judol", "defacement":
			nextAnomaly = kind
		default:
			return StateSnapshot{}, fmt.Errorf("dynamic_anomaly_kind harus 'judol' atau 'defacement' (didapat %q)", *req.DynamicAnomalyKind)
		}
	}

	if req.DynamicDelayMs != nil {
		if *req.DynamicDelayMs < minConfigurableDelay || *req.DynamicDelayMs > maxConfigurableDelay {
			return StateSnapshot{}, fmt.Errorf("dynamic_delay_ms harus antara %d sampai %d", minConfigurableDelay, maxConfigurableDelay)
		}
		nextDynDelay = *req.DynamicDelayMs
	}

	if req.SlowDelayMs != nil {
		if *req.SlowDelayMs < minConfigurableDelay || *req.SlowDelayMs > maxConfigurableDelay {
			return StateSnapshot{}, fmt.Errorf("slow_delay_ms harus antara %d sampai %d", minConfigurableDelay, maxConfigurableDelay)
		}
		nextSlowDelay = *req.SlowDelayMs
	}

	if req.DownStatusCode != nil {
		switch *req.DownStatusCode {
		case http.StatusInternalServerError, http.StatusServiceUnavailable, http.StatusNotFound:
			nextDownCode = *req.DownStatusCode
		default:
			return StateSnapshot{}, fmt.Errorf("down_status_code harus 500, 503, atau 404 (didapat %d)", *req.DownStatusCode)
		}
	}

	s.DynamicMode = nextMode
	s.DynamicAnomalyKind = nextAnomaly
	s.DynamicDelayMs = nextDynDelay
	s.SlowDelayMs = nextSlowDelay
	s.DownStatusCode = nextDownCode
	s.UpdatedAt = time.Now().UTC()

	return StateSnapshot{
		DynamicMode:        s.DynamicMode,
		DynamicAnomalyKind: s.DynamicAnomalyKind,
		DynamicDelayMs:     s.DynamicDelayMs,
		SlowDelayMs:        s.SlowDelayMs,
		DownStatusCode:     s.DownStatusCode,
		UpdatedAt:          s.UpdatedAt,
	}, nil
}

type scenarioInfo struct {
	Slug     string
	Behavior string
	Target   string
}

var catalogScenarios = []scenarioInfo{
	{Slug: "/sites/normal", Behavior: "HTTP 200 OK cepat (<100 ms), judul sesuai katalog", Target: "Pilar 1: Status up & latensi normal"},
	{Slug: "/sites/lambat", Behavior: "HTTP 200 OK dengan delay terkendali (default 3500 ms)", Target: "Pilar 1: Klasifikasi degraded (lambat)"},
	{Slug: "/sites/down-500", Behavior: "HTTP 500/503/404 sesuai pengaturan", Target: "Pilar 1: Status down; Pilar 2: dead_url; Pilar 4: Tiket downtime"},
	{Slug: "/sites/anomali-judol", Behavior: "HTTP 200 OK berisi frasa uji judol terdaftar", Target: "Pilar 1: Status anomaly (judol:*); Pilar 4: Eskalasi CSIRT"},
	{Slug: "/sites/anomali-deface", Behavior: "HTTP 200 OK berisi judul & teks uji defacement", Target: "Pilar 1: Status anomaly (defacement:*); Pilar 4: Alur tim_csirt"},
	{Slug: "/sites/salah-judul", Behavior: "HTTP 200 OK dengan <title>Welcome to nginx!</title>", Target: "Pilar 2: Aturan metadata_mismatch & penurunan skor hygiene"},
	{Slug: "/sites/redirect-loop", Behavior: "Redirect berantai melampaui batas 5 hop", Target: "Pilar 1: Status down (terlalu banyak redirect maksimal 5)"},
	{Slug: "/sites/dinamis", Behavior: "Mode berubah real-time: up / slow / down / anomaly", Target: "Demo live perubahan status, grafik latensi, dan resolusi tiket"},
	{Slug: "/sites/duplikat-katalog", Behavior: "HTTP 200 OK (dipakai dua entri katalog sandbox)", Target: "Pilar 2: duplicate_url/duplicate_name; Pilar 3: duplikat_entri"},
	{Slug: "/sites/persuratan-a", Behavior: "HTTP 200 OK (pasangan deskripsi salinan A)", Target: "Pilar 3: indikasi_copy_paste (bersama persuratan-b)"},
	{Slug: "/sites/persuratan-b", Behavior: "HTTP 200 OK (pasangan deskripsi salinan B)", Target: "Pilar 3: indikasi_copy_paste (bersama persuratan-a)"},
}

var controlPageTmpl = template.Must(template.New("control").Parse(`<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Panel Kontrol Virtual Mock Website - PRIMA Sandbox</title>
  <style>
    :root {
      color-scheme: light;
      --bg: #f7f6f2;
      --card: #ffffff;
      --border: #e2ddd2;
      --ink: #1f2421;
      --muted: #5c635e;
      --accent: #0d8a6a;
      --accent-hover: #0a7257;
      --up-bg: #ecfdf3;
      --up-fg: #15803d;
      --warn-bg: #fffbeb;
      --warn-fg: #b45309;
      --down-bg: #fef2f2;
      --down-fg: #b91c1c;
      --anom-bg: #fdf2f8;
      --anom-fg: #9d174d;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", system-ui, -apple-system, sans-serif;
      background: var(--bg);
      color: var(--ink);
      line-height: 1.5;
    }
    main {
      max-width: 980px;
      margin: 0 auto;
      padding: 28px 20px 48px;
    }
    header {
      margin-bottom: 24px;
    }
    h1 {
      margin: 0 0 6px;
      font-size: 1.5rem;
    }
    h2 {
      margin: 0 0 12px;
      font-size: 1.1rem;
    }
    p {
      margin: 0;
      color: var(--muted);
    }
    .banner {
      margin-bottom: 18px;
      padding: 10px 14px;
      border-radius: 8px;
      background: var(--up-bg);
      color: var(--up-fg);
      border: 1px solid #bbf7d0;
      font-size: 0.92rem;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 18px;
    }
    .status-pill {
      display: inline-block;
      padding: 3px 10px;
      border-radius: 999px;
      font-weight: 600;
      font-size: 0.85rem;
      text-transform: uppercase;
    }
    .mode-up { background: var(--up-bg); color: var(--up-fg); }
    .mode-slow { background: var(--warn-bg); color: var(--warn-fg); }
    .mode-down { background: var(--down-bg); color: var(--down-fg); }
    .mode-anomaly { background: var(--anom-bg); color: var(--anom-fg); }
    .btn-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-top: 14px;
    }
    button {
      cursor: pointer;
      border: 1px solid var(--border);
      background: #ffffff;
      color: var(--ink);
      padding: 9px 14px;
      border-radius: 7px;
      font-size: 0.9rem;
      font-weight: 600;
    }
    button:hover {
      background: #f1efe9;
    }
    button:focus-visible, input:focus-visible, select:focus-visible, a:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    button.primary {
      background: var(--accent);
      border-color: var(--accent);
      color: #ffffff;
    }
    button.primary:hover {
      background: var(--accent-hover);
    }
    .field {
      margin-top: 12px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    label {
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--ink);
    }
    input, select {
      padding: 8px 10px;
      border: 1px solid var(--border);
      border-radius: 6px;
      font-size: 0.92rem;
      background: #ffffff;
      color: var(--ink);
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9rem;
    }
    th, td {
      text-align: left;
      padding: 10px 12px;
      border-bottom: 1px solid var(--border);
      vertical-align: top;
    }
    th {
      background: #f1efe9;
      font-weight: 600;
    }
    code {
      font-family: Consolas, "Courier New", monospace;
      font-size: 0.85rem;
    }
    a {
      color: var(--accent);
      text-decoration: none;
      font-weight: 600;
    }
    a:hover {
      text-decoration: underline;
    }
    .table-wrap {
      overflow-x: auto;
    }
  </style>
</head>
<body>
  <main>
    <header>
      <h1>PRIMA Virtual Mock Website (Analytics Test Sandbox)</h1>
      <p>Server uji lokal terpisah pada <code>http://{{.Addr}}</code> untuk menguji Pilar 1 sampai Pilar 4 secara deterministik.</p>
    </header>

    {{if .Updated}}
    <div class="banner" role="status">Konfigurasi sandbox berhasil diperbarui.</div>
    {{end}}

    <div class="grid">
      <section class="card" aria-labelledby="heading-dinamis">
        <h2 id="heading-dinamis">Kontrol Cepat: /sites/dinamis</h2>
        <p>Mode aktif saat ini:
          <span class="status-pill mode-{{.State.DynamicMode}}">{{.State.DynamicMode}}</span>
        </p>
        <p style="margin-top:6px;font-size:0.85rem;">
          Jenis anomali: <code>{{.State.DynamicAnomalyKind}}</code> | Delay lambat: <code>{{.State.DynamicDelayMs}} ms</code>
        </p>

        <form method="POST" action="/control/update" class="btn-row">
          <button type="submit" name="dynamic_mode" value="up" class="{{if eq .State.DynamicMode "up"}}primary{{end}}">Set UP (200)</button>
          <button type="submit" name="dynamic_mode" value="slow" class="{{if eq .State.DynamicMode "slow"}}primary{{end}}">Set SLOW ({{.State.DynamicDelayMs}} ms)</button>
          <button type="submit" name="dynamic_mode" value="down" class="{{if eq .State.DynamicMode "down"}}primary{{end}}">Set DOWN (500)</button>
          <button type="submit" name="dynamic_mode" value="anomaly" class="{{if eq .State.DynamicMode "anomaly"}}primary{{end}}">Set ANOMALY ({{.State.DynamicAnomalyKind}})</button>
        </form>
      </section>

      <section class="card" aria-labelledby="heading-param">
        <h2 id="heading-param">Parameter Skenario</h2>
        <form method="POST" action="/control/update">
          <div class="field">
            <label for="down_status_code">Kode HTTP untuk /sites/down-500</label>
            <select id="down_status_code" name="down_status_code">
              <option value="500" {{if eq .State.DownStatusCode 500}}selected{{end}}>500 Internal Server Error</option>
              <option value="503" {{if eq .State.DownStatusCode 503}}selected{{end}}>503 Service Unavailable</option>
              <option value="404" {{if eq .State.DownStatusCode 404}}selected{{end}}>404 Not Found</option>
            </select>
          </div>
          <div class="field">
            <label for="dynamic_anomaly_kind">Jenis Anomali pada /sites/dinamis</label>
            <select id="dynamic_anomaly_kind" name="dynamic_anomaly_kind">
              <option value="judol" {{if eq .State.DynamicAnomalyKind "judol"}}selected{{end}}>Sisipan Judi Online (judol)</option>
              <option value="defacement" {{if eq .State.DynamicAnomalyKind "defacement"}}selected{{end}}>Perubahan Halaman (defacement)</option>
            </select>
          </div>
          <div class="field">
            <label for="slow_delay_ms">Delay /sites/lambat dan /sites/dinamis mode slow (ms)</label>
            <input id="slow_delay_ms" name="slow_delay_ms" type="number" min="100" max="30000" value="{{.State.SlowDelayMs}}">
          </div>
          <div class="btn-row">
            <button type="submit" class="primary">Simpan Parameter</button>
          </div>
        </form>
      </section>
    </div>

    <section class="card" aria-labelledby="heading-endpoints">
      <h2 id="heading-endpoints">Daftar Endpoint Virtual Sandbox</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Endpoint</th>
              <th>Perilaku Server Mock</th>
              <th>Fitur Analitik PRIMA yang Diuji</th>
            </tr>
          </thead>
          <tbody>
            {{range .Scenarios}}
            <tr>
              <td><a href="{{.Slug}}" target="_blank" rel="noopener"><code>{{.Slug}}</code></a></td>
              <td>{{.Behavior}}</td>
              <td>{{.Target}}</td>
            </tr>
            {{end}}
          </tbody>
        </table>
      </div>
    </section>
  </main>
</body>
</html>
`))

func main() {
	defaultAddr := strings.TrimSpace(os.Getenv("MOCKSITE_ADDR"))
	if defaultAddr == "" {
		defaultAddr = defaultListenAddr
	}
	addr := flag.String("addr", defaultAddr, "Alamat listen HTTP sandbox (disarankan 127.0.0.1:9090)")
	flag.Parse()

	logger := slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	state := newDefaultState()

	srv := &http.Server{
		Addr:              *addr,
		Handler:           newHandler(state, *addr),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      45 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	errCh := make(chan error, 1)
	go func() {
		logger.Info("PRIMA Virtual Mock Website berjalan",
			"addr", *addr,
			"control_url", "http://"+*addr+"/control",
		)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	select {
	case err := <-errCh:
		if err != nil {
			logger.Error("server mocksite berhenti dengan error", "error", err)
			os.Exit(1)
		}
	case <-ctx.Done():
		logger.Info("sinyal berhenti diterima, mematikan server mocksite...")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		logger.Error("gagal mematikan server mocksite dengan bersih", "error", err)
		os.Exit(1)
	}
	logger.Info("server mocksite berhenti dengan bersih")
}

func newHandler(state *SandboxState, displayAddr string) http.Handler {
	mux := http.NewServeMux()

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		http.Redirect(w, r, "/control", http.StatusFound)
	})

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"status":  "ok",
			"service": "prima-mocksite",
		})
	})

	mux.HandleFunc("GET /control", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		data := struct {
			Addr      string
			State     StateSnapshot
			Scenarios []scenarioInfo
			Updated   bool
		}{
			Addr:      displayAddr,
			State:     state.Snapshot(),
			Scenarios: catalogScenarios,
			Updated:   r.URL.Query().Get("updated") == "1",
		}
		_ = controlPageTmpl.Execute(w, data)
	})

	mux.HandleFunc("POST /control/update", func(w http.ResponseWriter, r *http.Request) {
		if err := r.ParseForm(); err != nil {
			http.Error(w, "Permintaan form tidak valid", http.StatusBadRequest)
			return
		}
		var req StateUpdateRequest
		if v := strings.TrimSpace(r.FormValue("dynamic_mode")); v != "" {
			req.DynamicMode = &v
		}
		if v := strings.TrimSpace(r.FormValue("dynamic_anomaly_kind")); v != "" {
			req.DynamicAnomalyKind = &v
		}
		if v := strings.TrimSpace(r.FormValue("slow_delay_ms")); v != "" {
			parsed, err := strconv.Atoi(v)
			if err != nil {
				http.Error(w, "slow_delay_ms harus berupa angka", http.StatusBadRequest)
				return
			}
			req.SlowDelayMs = &parsed
			req.DynamicDelayMs = &parsed
		}
		if v := strings.TrimSpace(r.FormValue("dynamic_delay_ms")); v != "" {
			parsed, err := strconv.Atoi(v)
			if err != nil {
				http.Error(w, "dynamic_delay_ms harus berupa angka", http.StatusBadRequest)
				return
			}
			req.DynamicDelayMs = &parsed
		}
		if v := strings.TrimSpace(r.FormValue("down_status_code")); v != "" {
			parsed, err := strconv.Atoi(v)
			if err != nil {
				http.Error(w, "down_status_code harus berupa angka", http.StatusBadRequest)
				return
			}
			req.DownStatusCode = &parsed
		}

		if _, err := state.Update(req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		http.Redirect(w, r, "/control?updated=1", http.StatusSeeOther)
	})

	mux.HandleFunc("GET /api/control", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, state.Snapshot())
	})

	mux.HandleFunc("POST /api/control", func(w http.ResponseWriter, r *http.Request) {
		r.Body = http.MaxBytesReader(w, r.Body, 4096)
		var req StateUpdateRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload JSON tidak valid"})
			return
		}
		snap, err := state.Update(req)
		if err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, snap)
	})

	// 1. /sites/normal
	mux.HandleFunc("GET /sites/normal", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Portal Pengaduan Warga Sandbox - Diskominfosantik Kab. Bekasi",
			"<h1>Portal Pengaduan Warga Sandbox</h1><p>Layanan publik simulasi dalam kondisi normal untuk pengujian pemantauan ketersediaan dan latensi PRIMA Kabupaten Bekasi.</p>",
		)
	})

	// 2. /sites/lambat
	mux.HandleFunc("GET /sites/lambat", func(w http.ResponseWriter, r *http.Request) {
		delayMs := state.Snapshot().SlowDelayMs
		if !sleepWithContext(r.Context(), time.Duration(delayMs)*time.Millisecond) {
			return
		}
		writeHTML(w, http.StatusOK,
			"Antrian Perizinan Sandbox - DPMPTSP Kab. Bekasi",
			fmt.Sprintf("<h1>Antrian Perizinan Sandbox</h1><p>Halaman simulasi respons lambat (%d ms) untuk menguji klasifikasi status degraded pada Pilar 1 PRIMA.</p>", delayMs),
		)
	})

	// 3. /sites/down-500
	mux.HandleFunc("GET /sites/down-500", func(w http.ResponseWriter, _ *http.Request) {
		code := state.Snapshot().DownStatusCode
		writeHTML(w, code,
			fmt.Sprintf("Gangguan Layanan %d - Portal Retribusi Daerah Sandbox", code),
			fmt.Sprintf("<h1>Layanan Tidak Tersedia (HTTP %d)</h1><p>Halaman simulasi gangguan layanan untuk menguji deteksi status down, dead_url, dan pembuatan tiket downtime.</p>", code),
		)
	})

	// 4. /sites/anomali-judol
	mux.HandleFunc("GET /sites/anomali-judol", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Informasi Pariwisata Sandbox - Daftar Slot Gacor Judi Online",
			"<h1>Simulasi Anomali Konten Judol</h1><p>Teks uji deteksi otomatis: slot gacor hari ini, situs judi online, dan maxwin untuk pengujian eskalasi BEKASIKAB-CSIRT.</p>",
		)
	})

	// 5. /sites/anomali-deface
	mux.HandleFunc("GET /sites/anomali-deface", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Hacked By Sandbox-Sec - Defaced By Tim Uji",
			"<h1>Hacked By Sandbox-Sec</h1><p>Halaman ini sengaja meniru insiden defaced by pihak luar (greetz to tim penguji keamanan) untuk verifikasi alur tim_csirt.</p>",
		)
	})

	// 6. /sites/salah-judul
	mux.HandleFunc("GET /sites/salah-judul", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Welcome to nginx!",
			"<h1>Welcome to nginx!</h1><p>Halaman server default untuk memicu aturan metadata_mismatch pada Pilar 2 Data Hygiene Audit.</p>",
		)
	})

	// 7. /sites/redirect-loop
	mux.HandleFunc("GET /sites/redirect-loop", func(w http.ResponseWriter, r *http.Request) {
		hop, _ := strconv.Atoi(r.URL.Query().Get("hop"))
		nextURL := fmt.Sprintf("/sites/redirect-loop?hop=%d", hop+1)
		http.Redirect(w, r, nextURL, http.StatusFound)
	})

	// 8. /sites/dinamis
	mux.HandleFunc("GET /sites/dinamis", func(w http.ResponseWriter, r *http.Request) {
		snap := state.Snapshot()
		switch snap.DynamicMode {
		case "slow":
			if !sleepWithContext(r.Context(), time.Duration(snap.DynamicDelayMs)*time.Millisecond) {
				return
			}
			writeHTML(w, http.StatusOK,
				"Layanan Dinamis Sandbox - Diskominfosantik Kab. Bekasi",
				fmt.Sprintf("<h1>Layanan Dinamis Sandbox (Mode Lambat)</h1><p>Respons sengaja ditunda %d ms melalui panel kontrol sandbox.</p>", snap.DynamicDelayMs),
			)
		case "down":
			writeHTML(w, http.StatusInternalServerError,
				"Gangguan Layanan Dinamis Sandbox",
				"<h1>Layanan Dinamis Sandbox (Mode Down)</h1><p>Endpoint sedang disetel pada mode gangguan HTTP 500 melalui panel kontrol sandbox.</p>",
			)
		case "anomaly":
			if snap.DynamicAnomalyKind == "defacement" {
				writeHTML(w, http.StatusOK,
					"Hacked By Sandbox-Dynamic - Defaced By Uji Live",
					"<h1>Hacked By Sandbox-Dynamic</h1><p>Simulasi anomali defaced by secara real-time pada /sites/dinamis.</p>",
				)
				return
			}
			writeHTML(w, http.StatusOK,
				"Layanan Dinamis Sandbox - Slot Gacor Judi Online",
				"<h1>Simulasi Anomali Dinamis</h1><p>Konten uji slot gacor dan judi online aktif pada /sites/dinamis.</p>",
			)
		default:
			writeHTML(w, http.StatusOK,
				"Layanan Dinamis Sandbox - Diskominfosantik Kab. Bekasi",
				"<h1>Layanan Dinamis Sandbox (Mode Normal)</h1><p>Layanan simulasi aktif dalam kondisi normal (HTTP 200 OK).</p>",
			)
		}
	})

	// Endpoint pendukung untuk pasangan duplikat & copy-paste pada sandbox_mock_services.csv.
	mux.HandleFunc("GET /sites/duplikat-katalog", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Bantuan Sosial Sandbox - Pemkab Bekasi",
			"<h1>Bantuan Sosial Sandbox</h1><p>Endpoint simulasi aktif yang dirujuk dua entri katalog untuk menguji deteksi duplikat URL dan duplikat entri.</p>",
		)
	})

	mux.HandleFunc("GET /sites/persuratan-a", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Elektronik Tata Naskah Sandbox - Sekretariat Daerah",
			"<h1>Elektronik Tata Naskah Sandbox</h1><p>Endpoint simulasi layanan persuratan A untuk menguji deteksi indikasi copy-paste deskripsi pada Pilar 3.</p>",
		)
	})

	mux.HandleFunc("GET /sites/persuratan-b", func(w http.ResponseWriter, _ *http.Request) {
		writeHTML(w, http.StatusOK,
			"Korespondensi Memo Internal Sandbox - BKPSDM",
			"<h1>Korespondensi Memo Internal Sandbox</h1><p>Endpoint simulasi layanan persuratan B untuk menguji deteksi indikasi copy-paste deskripsi pada Pilar 3.</p>",
		)
	})

	return mux
}

func sleepWithContext(ctx context.Context, d time.Duration) bool {
	timer := time.NewTimer(d)
	defer timer.Stop()
	select {
	case <-timer.C:
		return true
	case <-ctx.Done():
		return false
	}
}

func writeHTML(w http.ResponseWriter, statusCode int, title, bodyHTML string) {
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(statusCode)
	_, _ = fmt.Fprintf(w, "<!doctype html><html lang=\"id\"><head><meta charset=\"utf-8\"><title>%s</title></head><body>%s</body></html>",
		template.HTMLEscapeString(title), bodyHTML)
}

func writeJSON(w http.ResponseWriter, statusCode int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(payload)
}
