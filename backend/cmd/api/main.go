// Command api menjalankan HTTP server REST API PRIMA.
package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/config"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/database"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/handler"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/middleware"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/monitor"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/router"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

// appVersion adalah versi API. Dapat ditimpa saat build: -ldflags "-X main.appVersion=1.2.3".
var appVersion = "0.5.0"

func main() {
	if err := run(); err != nil {
		slog.Error("server berhenti dengan error", "error", err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return err
	}

	logger := newLogger(cfg)
	slog.SetDefault(logger)

	if cfg.IsProduction() && cfg.DatabaseUsesInsecureSSL() && cfg.DBAllowInsecureSSL {
		logger.Warn("PERINGATAN KEAMANAN: DATABASE_URL menggunakan sslmode=disable di production karena DB_ALLOW_INSECURE_SSL=true; segera aktifkan TLS PostgreSQL")
	}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	pool, err := database.NewPoolWithOptions(ctx, cfg.DatabaseURL, database.PoolOptions{
		MaxConns: int32(cfg.DBMaxConns),
		MinConns: int32(cfg.DBMinConns),
	})
	if err != nil {
		return err
	}
	defer pool.Close()

	// Server tetap jalan walau DB belum siap, agar /health bisa melaporkan kondisinya (503).
	pingCtx, cancelPing := context.WithTimeout(ctx, 5*time.Second)
	if err := pool.Ping(pingCtx); err != nil {
		logger.Warn("PostgreSQL belum dapat dihubungi saat startup", "error", err)
	} else {
		logger.Info("terhubung ke PostgreSQL")
	}
	cancelPing()

	tokenManager := auth.NewTokenManager(cfg.JWTSecret, cfg.JWTTTL)

	healthRepo := repository.NewHealthRepository(pool)
	healthSvc := service.NewHealthService(healthRepo, appVersion)

	userRepo := repository.NewUserRepository(pool)
	auditRepo := repository.NewAuditRepository(pool)
	authSvc := service.NewAuthService(userRepo, tokenManager)
	userSvc := service.NewUserService(userRepo)
	ssoProvider := auth.NewStubSSOProvider(cfg.SSOEnabled, cfg.SSOProviderName, cfg.SSOAuthorizeURL)

	serviceRepo := repository.NewServiceRepository(pool)
	serviceSvc := service.NewServiceCatalogService(serviceRepo)
	serviceSvc.SetCSVImportMaxRows(cfg.CSVImportMaxRows)

	healthCheckRepo := repository.NewHealthCheckRepository(pool)
	var devAllowlist []string
	if !cfg.IsProduction() {
		devAllowlist = cfg.MonitorDevAllowlistHosts
		if len(devAllowlist) > 0 {
			logger.Warn("anti-SSRF dev allowlist aktif (khusus development)", "hosts", devAllowlist)
		}
	}
	urlChecker := monitor.NewChecker(monitor.CheckerConfig{
		Timeout:           cfg.MonitorTimeout,
		SlowThresholdMs:   cfg.MonitorSlowMs,
		DevAllowlistHosts: devAllowlist,
	})
	var tgNotifier notifier.Notifier
	var closeNotifier func()
	if cfg.TelegramEnabled {
		tg := notifier.NewTelegramNotifier(notifier.TelegramConfig{
			BotToken:    cfg.TelegramBotToken,
			ChatID:      cfg.TelegramChatID,
			ThreadID:    cfg.TelegramThreadID,
			APIBaseURL:  cfg.TelegramAPIBaseURL,
			Timeout:     cfg.TelegramTimeout,
			Cooldown:    cfg.TelegramCooldown,
			SSLWarnDays: cfg.TelegramSSLWarnDays,
			AppBaseURL:  cfg.TelegramAppBaseURL,
			Logger:      logger,
		})
		tgNotifier = tg
		closeNotifier = tg.Close
		st := tg.Status()
		logger.Info("notifikasi Telegram aktif",
			"chat_id_masked", st.ChatIDMasked,
			"cooldown_minutes", st.CooldownMinutes,
			"ssl_warn_days", st.SSLWarnDays,
		)
	} else {
		tgNotifier = notifier.NewNoopNotifier(
			cfg.TelegramBotToken != "" && cfg.TelegramChatID != "",
			cfg.TelegramChatID,
			int(cfg.TelegramCooldown/time.Minute),
			cfg.TelegramSSLWarnDays,
		)
		logger.Info("notifikasi Telegram nonaktif (TELEGRAM_ENABLED=false)")
	}

	monitoringSvc := service.NewMonitoringService(healthCheckRepo, serviceRepo, urlChecker, cfg.MonitorWorkers, logger)
	monitoringSvc.SetNotifier(tgNotifier, cfg.TelegramSSLWarnDays)
	healthSvc.SetSchedulerProvider(monitoringSvc)
	if cfg.MonitorEnabled {
		monitoringSvc.StartScheduler(ctx, cfg.MonitorInterval)
	} else {
		logger.Info("scheduler monitoring otomatis nonaktif (MONITOR_ENABLED=false)")
	}
	monitoringSvc.StartRetentionPruner(ctx, cfg.HealthCheckRetentionDays, 24*time.Hour)

	hygieneRepo := repository.NewHygieneRepository(pool)
	hygieneSvc := service.NewHygieneService(hygieneRepo)
	hygieneSvc.SetCacheTTL(cfg.HygieneCacheTTL)
	serviceSvc.SetCacheInvalidator(hygieneSvc)
	monitoringSvc.SetCacheInvalidator(hygieneSvc)

	similarityRepo := repository.NewSimilarityRepository(pool)
	similaritySvc := service.NewSimilarityService(similarityRepo)

	ticketRepo := repository.NewTicketRepository(pool)
	ticketSvc := service.NewTicketService(ticketRepo, serviceRepo, userRepo)
	ticketSvc.SetNotifier(tgNotifier)

	reportSvc := service.NewReportService(serviceRepo, similarityRepo, ticketRepo)

	loginRateLimit := middleware.NewLoginRateLimiter(ctx, middleware.LoginRateLimiterConfig{
		IPMaxRequests:       cfg.AuthRateLimitMax,
		IPWindow:            cfg.AuthRateLimitWindow,
		UsernameMaxRequests: cfg.AuthRateLimitUsernameMax,
		UsernameWindow:      cfg.AuthRateLimitUsernameWindow,
		TrustProxy:          cfg.AuthRateLimitTrustProxy,
		TrustedProxyCount:   cfg.AuthRateLimitTrustedProxyCount,
		TrustedProxyCIDRs:   cfg.AuthRateLimitTrustedProxyCIDRs,
		Logger:              logger,
	})
	checkRateLimit := middleware.NewRateLimiter(ctx, middleware.RateLimiterConfig{
		MaxRequests:       cfg.RateLimitCheckMax,
		Window:            cfg.RateLimitCheckWindow,
		TrustProxy:        cfg.AuthRateLimitTrustProxy,
		TrustedProxyCount: cfg.AuthRateLimitTrustedProxyCount,
		TrustedProxyCIDRs: cfg.AuthRateLimitTrustedProxyCIDRs,
		KeyByUserOrIP:     true,
		MessageFormat:     "Terlalu banyak permintaan pengecekan layanan. Silakan coba lagi dalam %d detik.",
		LogEvent:          "service check rate limit terlampaui",
		Logger:            logger,
	})
	heavyRateLimit := middleware.NewRateLimiter(ctx, middleware.RateLimiterConfig{
		MaxRequests:       cfg.RateLimitHeavyMax,
		Window:            cfg.RateLimitHeavyWindow,
		TrustProxy:        cfg.AuthRateLimitTrustProxy,
		TrustedProxyCount: cfg.AuthRateLimitTrustedProxyCount,
		TrustedProxyCIDRs: cfg.AuthRateLimitTrustedProxyCIDRs,
		KeyByUserOrIP:     true,
		MessageFormat:     "Terlalu banyak permintaan proses berat. Silakan coba lagi dalam %d detik.",
		LogEvent:          "heavy operation rate limit terlampaui",
		Logger:            logger,
	})
	reportsRateLimit := middleware.NewRateLimiter(ctx, middleware.RateLimiterConfig{
		MaxRequests:       cfg.RateLimitReportsMax,
		Window:            cfg.RateLimitReportsWindow,
		TrustProxy:        cfg.AuthRateLimitTrustProxy,
		TrustedProxyCount: cfg.AuthRateLimitTrustedProxyCount,
		TrustedProxyCIDRs: cfg.AuthRateLimitTrustedProxyCIDRs,
		KeyByUserOrIP:     true,
		MessageFormat:     "Terlalu banyak permintaan ekspor laporan. Silakan coba lagi dalam %d detik.",
		LogEvent:          "reports rate limit terlampaui",
		Logger:            logger,
	})

	clientIPFn := func(r *http.Request) string {
		return middleware.ExtractClientIP(r, cfg.AuthRateLimitTrustProxy, cfg.AuthRateLimitTrustedProxyCount, cfg.AuthRateLimitTrustedProxyCIDRs)
	}

	healthHandler := handler.NewHealthHandler(healthSvc, logger)
	healthHandler.SetProduction(cfg.IsProduction())

	authHandler := handler.NewAuthHandler(authSvc, logger, cfg.IsProduction())
	authHandler.SetTokenManager(tokenManager)
	authHandler.SetSSOProvider(ssoProvider)
	authHandler.SetAudit(auditRepo, clientIPFn)

	serviceHandler := handler.NewServiceHandler(serviceSvc, logger)
	serviceHandler.SetAudit(auditRepo, clientIPFn)

	userHandler := handler.NewUserHandler(userSvc, logger)
	userHandler.SetAudit(auditRepo, clientIPFn)

	handlers := router.Handlers{
		Health:           healthHandler,
		Auth:             authHandler,
		Services:         serviceHandler,
		Monitoring:       handler.NewMonitoringHandler(monitoringSvc, ctx, logger),
		Hygiene:          handler.NewHygieneHandler(hygieneSvc, logger),
		Similarity:       handler.NewSimilarityHandler(similaritySvc, ctx, logger),
		Tickets:          handler.NewTicketHandler(ticketSvc, logger),
		Reports:          handler.NewReportHandler(reportSvc, logger),
		Notifications:    handler.NewNotificationHandler(tgNotifier, logger),
		Users:            userHandler,
		Audit:            handler.NewAuditHandler(auditRepo, logger),
		Tokens:           tokenManager,
		Sessions:         userRepo,
		IsProduction:     cfg.IsProduction(),
		LoginRateLimit:   loginRateLimit,
		CheckRateLimit:   checkRateLimit,
		HeavyRateLimit:   heavyRateLimit,
		ReportsRateLimit: reportsRateLimit,
	}

	srv := &http.Server{
		Addr:              cfg.HTTPAddr,
		Handler:           router.New(logger, cfg.CORSAllowedOrigins, handlers),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      60 * time.Second,
		IdleTimeout:       60 * time.Second,
		MaxHeaderBytes:    1 << 20,
	}

	serverErr := make(chan error, 1)
	go func() {
		logger.Info("HTTP server berjalan", "addr", cfg.HTTPAddr, "env", cfg.AppEnv, "version", appVersion)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serverErr <- err
		}
		close(serverErr)
	}()

	select {
	case err := <-serverErr:
		return err
	case <-ctx.Done():
		logger.Info("sinyal berhenti diterima, mematikan server...")
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return err
	}
	waitWithTimeout(logger, "batch monitoring", 20*time.Second, monitoringSvc.WaitActiveBatch)
	waitWithTimeout(logger, "analisis kemiripan", 20*time.Second, similaritySvc.WaitActiveRun)
	waitWithTimeout(logger, "notifikasi Telegram", 10*time.Second, func() {
		tgNotifier.Wait()
		if closeNotifier != nil {
			closeNotifier()
		}
	})
	logger.Info("server berhenti dengan bersih")
	return nil
}

func waitWithTimeout(logger *slog.Logger, label string, timeout time.Duration, fn func()) {
	done := make(chan struct{})
	go func() {
		defer close(done)
		fn()
	}()
	select {
	case <-done:
	case <-time.After(timeout):
		logger.Warn("batas waktu tunggu tercapai saat shutdown", "komponen", label, "timeout", timeout.String())
	}
}

func newLogger(cfg config.Config) *slog.Logger {
	opts := &slog.HandlerOptions{Level: slog.LevelInfo}
	if cfg.IsProduction() {
		return slog.New(slog.NewJSONHandler(os.Stdout, opts))
	}
	opts.Level = slog.LevelDebug
	return slog.New(slog.NewTextHandler(os.Stdout, opts))
}
