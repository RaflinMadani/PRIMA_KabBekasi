// Command mocksite menjalankan server Virtual Mock Website (Analytics Test Sandbox)
// secara terpisah dari biner produksi cmd/api pada 127.0.0.1:9090.
package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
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
		w.Header().Set("Cache-Control", "no-store")
		snap := state.Snapshot()
		dynText, dynTone := formatDynamicBadge(snap)
		data := controlPageData{
			Addr:             displayAddr,
			State:            snap,
			Scenarios:        buildScenarioRows(snap),
			Updated:          r.URL.Query().Get("updated") == "1",
			DynamicBadgeText: dynText,
			DynamicBadgeTone: dynTone,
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
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:       "Portal Pengaduan Warga Sandbox - Diskominfosantik Kab. Bekasi",
			Endpoint:    "/sites/normal",
			Tone:        "up",
			StatusLabel: "Layanan Normal",
			DelayLabel:  "Respons Cepat",
			Heading:     "Portal Pengaduan Warga Sandbox",
			OPD:         "Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi",
			Summary:     "Layanan simulasi pengaduan aspirasi warga dan pelacakan tindak lanjut perangkat daerah dalam kondisi normal untuk pengujian ketersediaan serta latensi Pilar 1 PRIMA.",
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "Diskominfosantik Kab. Bekasi"},
				{Label: "Endpoint Uji", Value: "/sites/normal", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Kondisi Simulasi", Value: "Aktif normal (latensi rendah)"},
			},
		})
	})

	// 2. /sites/lambat
	mux.HandleFunc("GET /sites/lambat", func(w http.ResponseWriter, r *http.Request) {
		delayMs := state.Snapshot().SlowDelayMs
		if !sleepWithContext(r.Context(), time.Duration(delayMs)*time.Millisecond) {
			return
		}
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:       "Antrian Perizinan Sandbox - DPMPTSP Kab. Bekasi",
			Endpoint:    "/sites/lambat",
			Tone:        "warn",
			StatusLabel: "Respons Lambat",
			DelayLabel:  fmt.Sprintf("Delay %d ms", delayMs),
			Heading:     "Antrian Perizinan Sandbox",
			OPD:         "Dinas Penanaman Modal dan Pelayanan Terpadu Satu Pintu Kabupaten Bekasi",
			Summary:     fmt.Sprintf("Layanan simulasi antrian perizinan usaha dengan waktu tanggap tertunda %d ms untuk menguji klasifikasi status degraded pada Pilar 1 PRIMA.", delayMs),
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "DPMPTSP Kab. Bekasi"},
				{Label: "Endpoint Uji", Value: "/sites/lambat", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Delay Terjadwal", Value: fmt.Sprintf("%d ms", delayMs), Mono: true},
			},
		})
	})

	// 3. /sites/down-500
	mux.HandleFunc("GET /sites/down-500", func(w http.ResponseWriter, _ *http.Request) {
		code := state.Snapshot().DownStatusCode
		renderSitePage(w, code, sitePageData{
			Title:       fmt.Sprintf("Gangguan Layanan %d - Portal Retribusi Daerah Sandbox", code),
			Endpoint:    "/sites/down-500",
			Tone:        "down",
			StatusLabel: fmt.Sprintf("Gangguan HTTP %d", code),
			Heading:     fmt.Sprintf("Layanan Tidak Tersedia (HTTP %d)", code),
			OPD:         "Badan Pendapatan Daerah Kabupaten Bekasi",
			Summary:     fmt.Sprintf("Simulasi gangguan layanan retribusi daerah (HTTP %d) untuk menguji deteksi status down, temuan dead_url pada Pilar 2, dan pembuatan tiket downtime Pilar 4.", code),
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "Badan Pendapatan Daerah"},
				{Label: "Endpoint Uji", Value: "/sites/down-500", Mono: true},
				{Label: "Kode Respons", Value: fmt.Sprintf("HTTP %d %s", code, http.StatusText(code)), Mono: true},
				{Label: "Kondisi Simulasi", Value: "Gangguan layanan aktif"},
			},
		})
	})

	// 4. /sites/anomali-judol
	mux.HandleFunc("GET /sites/anomali-judol", func(w http.ResponseWriter, _ *http.Request) {
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:          "Informasi Pariwisata Sandbox - Daftar Slot Gacor Judi Online",
			Endpoint:       "/sites/anomali-judol",
			Tone:           "anomaly",
			StatusLabel:    "Simulasi Anomali Judol",
			Heading:        "Simulasi Anomali Konten Judol",
			OPD:            "Dinas Pariwisata Kabupaten Bekasi",
			Summary:        "Simulasi sisipan konten ilegal pada portal informasi pariwisata untuk memverifikasi deteksi otomatis Pilar 1 dan rekomendasi eskalasi BEKASIKAB-CSIRT.",
			IsAnomaly:      true,
			AnomalyTitle:   "Peringatan Simulasi Insiden Konten (Kategori Judol)",
			AnomalyPayload: "Teks uji deteksi otomatis: slot gacor hari ini, situs judi online, dan maxwin untuk pengujian eskalasi BEKASIKAB-CSIRT.",
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "Dinas Pariwisata Kab. Bekasi"},
				{Label: "Endpoint Uji", Value: "/sites/anomali-judol", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Kategori Uji", Value: "Anomali konten (judol)"},
			},
		})
	})

	// 5. /sites/anomali-deface
	mux.HandleFunc("GET /sites/anomali-deface", func(w http.ResponseWriter, _ *http.Request) {
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:          "Hacked By Sandbox-Sec - Defaced By Tim Uji",
			Endpoint:       "/sites/anomali-deface",
			Tone:           "anomaly",
			StatusLabel:    "Simulasi Anomali Defacement",
			Heading:        "Hacked By Sandbox-Sec",
			OPD:            "Dinas Kesehatan Kabupaten Bekasi",
			Summary:        "Simulasi perubahan tampilan ilegal pada portal kesehatan masyarakat untuk menguji deteksi defacement Pilar 1 dan alur penanganan tim_csirt Pilar 4.",
			IsAnomaly:      true,
			AnomalyTitle:   "Peringatan Simulasi Insiden Defacement",
			AnomalyPayload: "Halaman ini sengaja meniru insiden defaced by pihak luar (greetz to tim penguji keamanan) untuk verifikasi alur tim_csirt.",
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "Dinas Kesehatan Kab. Bekasi"},
				{Label: "Endpoint Uji", Value: "/sites/anomali-deface", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Kategori Uji", Value: "Anomali konten (defacement)"},
			},
		})
	})

	// 6. /sites/salah-judul
	mux.HandleFunc("GET /sites/salah-judul", func(w http.ResponseWriter, _ *http.Request) {
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:       "Welcome to nginx!",
			Endpoint:    "/sites/salah-judul",
			Tone:        "neutral",
			StatusLabel: "Judul Server Default",
			Heading:     "Welcome to nginx!",
			OPD:         "Dinas Arsip dan Perpustakaan Kabupaten Bekasi",
			Summary:     "Halaman server bawaan dengan judul Welcome to nginx! untuk memicu aturan metadata_mismatch pada audit Data Hygiene Pilar 2.",
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "Dinas Arsip dan Perpustakaan"},
				{Label: "Endpoint Uji", Value: "/sites/salah-judul", Mono: true},
				{Label: "Tag Title Aktif", Value: "Welcome to nginx!", Mono: true},
				{Label: "Fokus Pengujian", Value: "Pilar 2: metadata_mismatch"},
			},
		})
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
			renderSitePage(w, http.StatusOK, sitePageData{
				Title:       "Layanan Dinamis Sandbox - Diskominfosantik Kab. Bekasi",
				Endpoint:    "/sites/dinamis",
				Tone:        "warn",
				StatusLabel: "Mode Lambat",
				DelayLabel:  fmt.Sprintf("Delay %d ms", snap.DynamicDelayMs),
				Heading:     "Layanan Dinamis Sandbox (Mode Lambat)",
				OPD:         "Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi",
				Summary:     fmt.Sprintf("Endpoint simulasi sedang berjalan dengan penundaan %d ms untuk menguji transisi ke status degraded secara langsung melalui Panel Sandbox.", snap.DynamicDelayMs),
				Meta: []siteMetaItem{
					{Label: "OPD Pengelola", Value: "Diskominfosantik Kab. Bekasi"},
					{Label: "Endpoint Uji", Value: "/sites/dinamis", Mono: true},
					{Label: "Mode Aktif", Value: "slow", Mono: true},
					{Label: "Delay Terjadwal", Value: fmt.Sprintf("%d ms", snap.DynamicDelayMs), Mono: true},
				},
			})
		case "down":
			renderSitePage(w, http.StatusInternalServerError, sitePageData{
				Title:       "Gangguan Layanan Dinamis Sandbox",
				Endpoint:    "/sites/dinamis",
				Tone:        "down",
				StatusLabel: "Mode Down",
				Heading:     "Layanan Dinamis Sandbox (Mode Down)",
				OPD:         "Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi",
				Summary:     "Endpoint simulasi sedang disetel pada mode gangguan HTTP 500 untuk menguji deteksi gangguan layanan dan pemulihan tiket secara langsung.",
				Meta: []siteMetaItem{
					{Label: "OPD Pengelola", Value: "Diskominfosantik Kab. Bekasi"},
					{Label: "Endpoint Uji", Value: "/sites/dinamis", Mono: true},
					{Label: "Mode Aktif", Value: "down (HTTP 500)", Mono: true},
					{Label: "Kondisi Simulasi", Value: "Gangguan layanan dinamis"},
				},
			})
		case "anomaly":
			if snap.DynamicAnomalyKind == "defacement" {
				renderSitePage(w, http.StatusOK, sitePageData{
					Title:          "Hacked By Sandbox-Dynamic - Defaced By Uji Live",
					Endpoint:       "/sites/dinamis",
					Tone:           "anomaly",
					StatusLabel:    "Mode Anomali (Defacement)",
					Heading:        "Hacked By Sandbox-Dynamic",
					OPD:            "Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi",
					Summary:        "Endpoint dinamis sedang menjalankan simulasi perubahan tampilan ilegal untuk menguji deteksi defacement real-time Pilar 1.",
					IsAnomaly:      true,
					AnomalyTitle:   "Peringatan Simulasi Dinamis (Defacement)",
					AnomalyPayload: "Simulasi anomali defaced by secara real-time pada /sites/dinamis.",
					Meta: []siteMetaItem{
						{Label: "OPD Pengelola", Value: "Diskominfosantik Kab. Bekasi"},
						{Label: "Endpoint Uji", Value: "/sites/dinamis", Mono: true},
						{Label: "Mode Aktif", Value: "anomaly (defacement)", Mono: true},
						{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
					},
				})
				return
			}
			renderSitePage(w, http.StatusOK, sitePageData{
				Title:          "Layanan Dinamis Sandbox - Slot Gacor Judi Online",
				Endpoint:       "/sites/dinamis",
				Tone:           "anomaly",
				StatusLabel:    "Mode Anomali (Judol)",
				Heading:        "Simulasi Anomali Dinamis",
				OPD:            "Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi",
				Summary:        "Endpoint dinamis sedang menjalankan simulasi sisipan konten ilegal untuk menguji deteksi real-time Pilar 1 dan eskalasi BEKASIKAB-CSIRT.",
				IsAnomaly:      true,
				AnomalyTitle:   "Peringatan Simulasi Dinamis (Judol)",
				AnomalyPayload: "Konten uji slot gacor dan judi online aktif pada /sites/dinamis.",
				Meta: []siteMetaItem{
					{Label: "OPD Pengelola", Value: "Diskominfosantik Kab. Bekasi"},
					{Label: "Endpoint Uji", Value: "/sites/dinamis", Mono: true},
					{Label: "Mode Aktif", Value: "anomaly (judol)", Mono: true},
					{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				},
			})
		default:
			renderSitePage(w, http.StatusOK, sitePageData{
				Title:       "Layanan Dinamis Sandbox - Diskominfosantik Kab. Bekasi",
				Endpoint:    "/sites/dinamis",
				Tone:        "up",
				StatusLabel: "Mode Normal",
				DelayLabel:  "Respons Cepat",
				Heading:     "Layanan Dinamis Sandbox (Mode Normal)",
				OPD:         "Dinas Komunikasi, Informatika, Persandian dan Statistik Kabupaten Bekasi",
				Summary:     "Endpoint simulasi aktif dalam kondisi normal (HTTP 200 OK) yang status responsnya dapat dialihkan secara langsung melalui Panel Sandbox.",
				Meta: []siteMetaItem{
					{Label: "OPD Pengelola", Value: "Diskominfosantik Kab. Bekasi"},
					{Label: "Endpoint Uji", Value: "/sites/dinamis", Mono: true},
					{Label: "Mode Aktif", Value: "up (HTTP 200 OK)", Mono: true},
					{Label: "Kondisi Simulasi", Value: "Aktif normal"},
				},
			})
		}
	})

	// Endpoint pendukung untuk pasangan duplikat & copy-paste pada sandbox_mock_services.csv.
	mux.HandleFunc("GET /sites/duplikat-katalog", func(w http.ResponseWriter, _ *http.Request) {
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:       "Bantuan Sosial Sandbox - Pemkab Bekasi",
			Endpoint:    "/sites/duplikat-katalog",
			Tone:        "up",
			StatusLabel: "Layanan Normal",
			Heading:     "Bantuan Sosial Sandbox",
			OPD:         "Dinas Sosial & Bagian Kesra Sekretariat Daerah Kabupaten Bekasi",
			Summary:     "Layanan simulasi penyaluran bantuan sosial keluarga prasejahtera yang dirujuk dua entri katalog untuk menguji deteksi duplikat pada Pilar 2 dan Pilar 3.",
			Meta: []siteMetaItem{
				{Label: "OPD Terkait", Value: "Dinas Sosial / Bagian Kesra"},
				{Label: "Endpoint Uji", Value: "/sites/duplikat-katalog", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Fokus Pengujian", Value: "Pilar 2 & 3: Entri duplikat"},
			},
		})
	})

	mux.HandleFunc("GET /sites/persuratan-a", func(w http.ResponseWriter, _ *http.Request) {
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:       "Elektronik Tata Naskah Sandbox - Sekretariat Daerah",
			Endpoint:    "/sites/persuratan-a",
			Tone:        "up",
			StatusLabel: "Layanan Normal",
			Heading:     "Elektronik Tata Naskah Sandbox",
			OPD:         "Sekretariat Daerah Kabupaten Bekasi",
			Summary:     "Modul simulasi registrasi surat masuk, disposisi pimpinan, dan arsip perkantoran (pasangan A) untuk menguji deteksi kemiripan deskripsi pada Pilar 3.",
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "Sekretariat Daerah Kab. Bekasi"},
				{Label: "Endpoint Uji", Value: "/sites/persuratan-a", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Fokus Pengujian", Value: "Pilar 3: Kemiripan deskripsi (A)"},
			},
		})
	})

	mux.HandleFunc("GET /sites/persuratan-b", func(w http.ResponseWriter, _ *http.Request) {
		renderSitePage(w, http.StatusOK, sitePageData{
			Title:       "Korespondensi Memo Internal Sandbox - BKPSDM",
			Endpoint:    "/sites/persuratan-b",
			Tone:        "up",
			StatusLabel: "Layanan Normal",
			Heading:     "Korespondensi Memo Internal Sandbox",
			OPD:         "Badan Kepegawaian dan Pengembangan Sumber Daya Manusia Kabupaten Bekasi",
			Summary:     "Modul simulasi korespondensi memo internal, disposisi antarbidang, dan arsip kepegawaian (pasangan B) untuk menguji deteksi kemiripan deskripsi pada Pilar 3.",
			Meta: []siteMetaItem{
				{Label: "OPD Pengelola", Value: "BKPSDM Kabupaten Bekasi"},
				{Label: "Endpoint Uji", Value: "/sites/persuratan-b", Mono: true},
				{Label: "Kode Respons", Value: "HTTP 200 OK", Mono: true},
				{Label: "Fokus Pengujian", Value: "Pilar 3: Kemiripan deskripsi (B)"},
			},
		})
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

func writeJSON(w http.ResponseWriter, statusCode int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(statusCode)
	_ = json.NewEncoder(w).Encode(payload)
}
