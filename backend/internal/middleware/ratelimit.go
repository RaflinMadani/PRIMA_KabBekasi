package middleware

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"math"
	"net"
	"net/http"
	"net/netip"
	"strconv"
	"strings"
	"sync"
	"time"

	chimw "github.com/go-chi/chi/v5/middleware"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

const (
	defaultRateLimitMaxEntries      = 10000
	defaultRateLimitCleanupInterval = time.Minute
	maxLoginPeekBytes               = 4096
)

// RateLimiterConfig mengatur perilaku in-memory sliding-window rate limiter.
type RateLimiterConfig struct {
	MaxRequests       int
	Window            time.Duration
	TrustProxy        bool
	TrustedProxyCount int
	TrustedProxyCIDRs []netip.Prefix
	KeyByUserOrIP     bool
	MessageFormat     string
	LogEvent          string
	MaxEntries        int
	CleanupInterval   time.Duration
	Logger            *slog.Logger
	Now               func() time.Time
}

// LoginRateLimiterConfig mengatur rate limiter ganda (per-IP dan per-username) untuk POST /auth/login.
type LoginRateLimiterConfig struct {
	IPMaxRequests       int
	IPWindow            time.Duration
	UsernameMaxRequests int
	UsernameWindow      time.Duration
	TrustProxy          bool
	TrustedProxyCount   int
	TrustedProxyCIDRs   []netip.Prefix
	MaxEntries          int
	CleanupInterval     time.Duration
	Logger              *slog.Logger
	Now                 func() time.Time
}

type rateLimitEntry struct {
	timestamps []time.Time
	lastSeen   time.Time
}

type rateLimiter struct {
	mu                sync.Mutex
	entries           map[string]*rateLimitEntry
	maxRequests       int
	window            time.Duration
	trustProxy        bool
	trustedProxyCount int
	trustedProxyCIDRs []netip.Prefix
	keyByUserOrIP     bool
	messageFormat     string
	logEvent          string
	maxEntries        int
	logger            *slog.Logger
	now               func() time.Time
}

func newSlidingWindowLimiter(ctx context.Context, cfg RateLimiterConfig) *rateLimiter {
	maxRequests := cfg.MaxRequests
	if maxRequests < 1 {
		maxRequests = 5
	}
	window := cfg.Window
	if window <= 0 {
		window = time.Minute
	}
	maxEntries := cfg.MaxEntries
	if maxEntries < 1 {
		maxEntries = defaultRateLimitMaxEntries
	}
	trustedCount := cfg.TrustedProxyCount
	if trustedCount < 1 {
		trustedCount = 1
	}
	cleanupInterval := cfg.CleanupInterval
	if cleanupInterval <= 0 {
		cleanupInterval = window
		if cleanupInterval < time.Second {
			cleanupInterval = time.Second
		}
		if cleanupInterval > defaultRateLimitCleanupInterval {
			cleanupInterval = defaultRateLimitCleanupInterval
		}
	}
	logger := cfg.Logger
	if logger == nil {
		logger = slog.Default()
	}
	nowFn := cfg.Now
	if nowFn == nil {
		nowFn = time.Now
	}
	msgFmt := strings.TrimSpace(cfg.MessageFormat)
	if msgFmt == "" {
		msgFmt = "Terlalu banyak permintaan. Silakan coba lagi dalam %d detik."
	}
	logEvent := strings.TrimSpace(cfg.LogEvent)
	if logEvent == "" {
		logEvent = "rate limit terlampaui"
	}

	rl := &rateLimiter{
		entries:           make(map[string]*rateLimitEntry),
		maxRequests:       maxRequests,
		window:            window,
		trustProxy:        cfg.TrustProxy,
		trustedProxyCount: trustedCount,
		trustedProxyCIDRs: cfg.TrustedProxyCIDRs,
		keyByUserOrIP:     cfg.KeyByUserOrIP,
		messageFormat:     msgFmt,
		logEvent:          logEvent,
		maxEntries:        maxEntries,
		logger:            logger,
		now:               nowFn,
	}

	if ctx != nil {
		go rl.cleanupLoop(ctx, cleanupInterval)
	}
	return rl
}

// NewRateLimiter membuat middleware in-memory sliding-window rate limiter per IP klien (atau per user bila KeyByUserOrIP=true).
// Goroutine pembersihan entri kedaluwarsa berhenti bersih saat ctx dibatalkan.
func NewRateLimiter(ctx context.Context, cfg RateLimiterConfig) func(http.Handler) http.Handler {
	if strings.TrimSpace(cfg.MessageFormat) == "" && !cfg.KeyByUserOrIP {
		cfg.MessageFormat = "Terlalu banyak percobaan login. Silakan coba lagi dalam %d detik."
	}
	if strings.TrimSpace(cfg.LogEvent) == "" && !cfg.KeyByUserOrIP {
		cfg.LogEvent = "login rate limit terlampaui"
	}
	rl := newSlidingWindowLimiter(ctx, cfg)
	return rl.middleware
}

// NewLoginRateLimiter membuat middleware rate limiter ganda untuk endpoint login:
// membatasi percobaan per IP klien sekaligus per username (case-insensitive) agar
// brute-force terdistribusi terhadap satu akun tetap terhambat tanpa memblokir seluruh NAT kantor.
func NewLoginRateLimiter(ctx context.Context, cfg LoginRateLimiterConfig) func(http.Handler) http.Handler {
	ipLimiter := newSlidingWindowLimiter(ctx, RateLimiterConfig{
		MaxRequests:       cfg.IPMaxRequests,
		Window:            cfg.IPWindow,
		TrustProxy:        cfg.TrustProxy,
		TrustedProxyCount: cfg.TrustedProxyCount,
		TrustedProxyCIDRs: cfg.TrustedProxyCIDRs,
		MaxEntries:        cfg.MaxEntries,
		CleanupInterval:   cfg.CleanupInterval,
		Logger:            cfg.Logger,
		Now:               cfg.Now,
		MessageFormat:     "Terlalu banyak percobaan login. Silakan coba lagi dalam %d detik.",
		LogEvent:          "login ip rate limit terlampaui",
	})

	userMax := cfg.UsernameMaxRequests
	if userMax < 1 {
		userMax = cfg.IPMaxRequests
	}
	userWindow := cfg.UsernameWindow
	if userWindow <= 0 {
		userWindow = cfg.IPWindow
	}

	userLimiter := newSlidingWindowLimiter(ctx, RateLimiterConfig{
		MaxRequests:     userMax,
		Window:          userWindow,
		MaxEntries:      cfg.MaxEntries,
		CleanupInterval: cfg.CleanupInterval,
		Logger:          cfg.Logger,
		Now:             cfg.Now,
		MessageFormat:   "Terlalu banyak percobaan login untuk akun ini. Silakan coba lagi dalam %d detik.",
		LogEvent:        "login username rate limit terlampaui",
	})

	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			clientIP := ExtractClientIP(r, ipLimiter.trustProxy, ipLimiter.trustedProxyCount, ipLimiter.trustedProxyCIDRs)
			if allowed, retryAfter := ipLimiter.allow("ip:" + clientIP); !allowed {
				writeRateLimitExceeded(w, r, ipLimiter, "ip", clientIP, retryAfter)
				return
			}

			username := peekLoginUsername(r)
			if username != "" {
				if allowed, retryAfter := userLimiter.allow("user:" + username); !allowed {
					writeRateLimitExceeded(w, r, userLimiter, "username", username, retryAfter)
					return
				}
			}

			next.ServeHTTP(w, r)
		})
	}
}

func peekLoginUsername(r *http.Request) string {
	if r.Body == nil {
		return ""
	}
	raw, err := io.ReadAll(io.LimitReader(r.Body, maxLoginPeekBytes+1))
	if err != nil {
		r.Body = io.NopCloser(bytes.NewReader(raw))
		return ""
	}
	// Restore body persis seperti semula agar AuthHandler.Login tetap dapat membaca & memvalidasi ukuran.
	r.Body = io.NopCloser(io.MultiReader(bytes.NewReader(raw), r.Body))
	if len(raw) == 0 || len(raw) > maxLoginPeekBytes {
		return ""
	}
	var payload struct {
		Username string `json:"username"`
	}
	if err := json.Unmarshal(raw, &payload); err != nil {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(payload.Username))
}

func writeRateLimitExceeded(w http.ResponseWriter, r *http.Request, rl *rateLimiter, scope, key string, retryAfter int) {
	w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
	rl.logger.Warn(rl.logEvent,
		"request_id", chimw.GetReqID(r.Context()),
		"scope", scope,
		"key", key,
		"retry_after_seconds", retryAfter,
	)
	httpx.ErrorWithDetails(
		w,
		http.StatusTooManyRequests,
		httpx.CodeTooManyRequests,
		fmt.Sprintf(rl.messageFormat, retryAfter),
		map[string]int{"retry_after_seconds": retryAfter},
	)
}

func (rl *rateLimiter) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		scope := "ip"
		key := ExtractClientIP(r, rl.trustProxy, rl.trustedProxyCount, rl.trustedProxyCIDRs)
		if rl.keyByUserOrIP {
			if id, ok := auth.FromContext(r.Context()); ok && id.UserID > 0 {
				scope = "user"
				key = strconv.FormatInt(id.UserID, 10)
			}
		}

		allowed, retryAfter := rl.allow(scope + ":" + key)
		if !allowed {
			writeRateLimitExceeded(w, r, rl, scope, key, retryAfter)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (rl *rateLimiter) allow(key string) (bool, int) {
	now := rl.now()
	cutoff := now.Add(-rl.window)

	rl.mu.Lock()
	defer rl.mu.Unlock()

	entry, exists := rl.entries[key]
	if exists {
		pruned := entry.timestamps[:0]
		for _, ts := range entry.timestamps {
			if ts.After(cutoff) {
				pruned = append(pruned, ts)
			}
		}
		entry.timestamps = pruned
		if len(entry.timestamps) >= rl.maxRequests {
			entry.lastSeen = now
			remaining := entry.timestamps[0].Add(rl.window).Sub(now)
			retryAfter := int(math.Ceil(remaining.Seconds()))
			if retryAfter < 1 {
				retryAfter = 1
			}
			return false, retryAfter
		}
		entry.timestamps = append(entry.timestamps, now)
		entry.lastSeen = now
		return true, 0
	}

	if len(rl.entries) >= rl.maxEntries {
		rl.evictLocked(cutoff)
	}

	rl.entries[key] = &rateLimitEntry{
		timestamps: []time.Time{now},
		lastSeen:   now,
	}
	return true, 0
}

func (rl *rateLimiter) evictLocked(cutoff time.Time) {
	for k, entry := range rl.entries {
		if !entry.lastSeen.After(cutoff) {
			delete(rl.entries, k)
		}
	}
	if len(rl.entries) < rl.maxEntries {
		return
	}

	var oldestKey string
	var oldestTime time.Time
	first := true
	for k, entry := range rl.entries {
		if first || entry.lastSeen.Before(oldestTime) {
			oldestKey = k
			oldestTime = entry.lastSeen
			first = false
		}
	}
	if !first {
		delete(rl.entries, oldestKey)
	}
}

func (rl *rateLimiter) cleanupLoop(ctx context.Context, interval time.Duration) {
	ticker := time.NewTicker(interval)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			cutoff := rl.now().Add(-rl.window)
			rl.mu.Lock()
			for k, entry := range rl.entries {
				if !entry.lastSeen.After(cutoff) {
					delete(rl.entries, k)
				}
			}
			rl.mu.Unlock()
		}
	}
}

// ExtractClientIP mengekstrak alamat IP klien secara aman.
// Saat trustProxy=true, header X-Forwarded-For diparse dari SISI KANAN berdasarkan trustedCIDRs
// atau trustedProxyCount agar IP palsu yang disisipkan klien di sisi kiri tidak dapat mem-bypass rate limiter.
func ExtractClientIP(r *http.Request, trustProxy bool, trustedProxyCount int, trustedCIDRs []netip.Prefix) string {
	remoteIP, hasRemoteIP := parseRemoteAddrIP(r.RemoteAddr)

	if trustProxy {
		// Bila trustedCIDRs dikonfigurasi, hanya percayai header proxy jika koneksi TCP datang dari proxy terpercaya.
		proxyTrusted := true
		if len(trustedCIDRs) > 0 {
			proxyTrusted = hasRemoteIP && isIPInPrefixes(remoteIP, trustedCIDRs)
		}

		if proxyTrusted {
			if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
				ips := parseXFFIPs(xff)
				if len(ips) > 0 {
					if len(trustedCIDRs) > 0 {
						// Telusuri dari kanan, lewati semua IP yang termasuk trusted proxy CIDR.
						for i := len(ips) - 1; i >= 0; i-- {
							if !isIPInPrefixes(ips[i], trustedCIDRs) {
								return ips[i].String()
							}
						}
					} else {
						hops := trustedProxyCount
						if hops < 1 {
							hops = 1
						}
						idx := len(ips) - hops
						if idx >= 0 {
							return ips[idx].String()
						}
					}
				}
			} else if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
				if ip, ok := parseNormalizedAddr(xri); ok {
					return ip.String()
				}
			}
		}
	}

	if hasRemoteIP {
		return remoteIP.String()
	}

	remote := strings.TrimSpace(r.RemoteAddr)
	if host, _, err := net.SplitHostPort(remote); err == nil && strings.TrimSpace(host) != "" {
		return strings.TrimSpace(host)
	}
	trimmed := strings.Trim(remote, "[]")
	if trimmed != "" {
		return trimmed
	}
	return "unknown"
}

func parseXFFIPs(xff string) []netip.Addr {
	parts := strings.Split(xff, ",")
	ips := make([]netip.Addr, 0, len(parts))
	for _, part := range parts {
		addr, ok := parseNormalizedAddr(part)
		if !ok {
			// Bila ada entri tidak valid di XFF, hentikan/abaikan seluruh header agar fail-safe ke RemoteAddr.
			return nil
		}
		ips = append(ips, addr)
	}
	return ips
}

func parseRemoteAddrIP(remoteAddr string) (netip.Addr, bool) {
	remote := strings.TrimSpace(remoteAddr)
	if host, _, err := net.SplitHostPort(remote); err == nil && strings.TrimSpace(host) != "" {
		return parseNormalizedAddr(host)
	}
	return parseNormalizedAddr(strings.Trim(remote, "[]"))
}

func parseNormalizedAddr(raw string) (netip.Addr, bool) {
	addr, err := netip.ParseAddr(strings.TrimSpace(raw))
	if err != nil || addr.Zone() != "" {
		return netip.Addr{}, false
	}
	return addr.Unmap(), true
}

func isIPInPrefixes(addr netip.Addr, prefixes []netip.Prefix) bool {
	for _, p := range prefixes {
		if p.Contains(addr) {
			return true
		}
	}
	return false
}
