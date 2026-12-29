package middleware

import (
	"context"
	"fmt"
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

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/httpx"
)

const (
	defaultRateLimitMaxEntries      = 10000
	defaultRateLimitCleanupInterval = time.Minute
)

// RateLimiterConfig mengatur perilaku in-memory sliding-window rate limiter.
type RateLimiterConfig struct {
	MaxRequests     int
	Window          time.Duration
	TrustProxy      bool
	MaxEntries      int
	CleanupInterval time.Duration
	Logger          *slog.Logger
	Now             func() time.Time
}

type rateLimitEntry struct {
	timestamps []time.Time
	lastSeen   time.Time
}

type rateLimiter struct {
	mu          sync.Mutex
	entries     map[string]*rateLimitEntry
	maxRequests int
	window      time.Duration
	trustProxy  bool
	maxEntries  int
	logger      *slog.Logger
	now         func() time.Time
}

// NewRateLimiter membuat middleware in-memory sliding-window rate limiter per IP klien.
// Goroutine pembersihan entri kedaluwarsa berhenti bersih saat ctx dibatalkan.
func NewRateLimiter(ctx context.Context, cfg RateLimiterConfig) func(http.Handler) http.Handler {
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

	rl := &rateLimiter{
		entries:     make(map[string]*rateLimitEntry),
		maxRequests: maxRequests,
		window:      window,
		trustProxy:  cfg.TrustProxy,
		maxEntries:  maxEntries,
		logger:      logger,
		now:         nowFn,
	}

	if ctx != nil {
		go rl.cleanupLoop(ctx, cleanupInterval)
	}

	return rl.middleware
}

func (rl *rateLimiter) middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		clientIP := extractClientIP(r, rl.trustProxy)
		allowed, retryAfter := rl.allow(clientIP)
		if !allowed {
			w.Header().Set("Retry-After", strconv.Itoa(retryAfter))
			rl.logger.Warn("login rate limit terlampaui",
				"request_id", chimw.GetReqID(r.Context()),
				"client_ip", clientIP,
				"retry_after_seconds", retryAfter,
			)
			httpx.ErrorWithDetails(
				w,
				http.StatusTooManyRequests,
				httpx.CodeTooManyRequests,
				fmt.Sprintf("Terlalu banyak percobaan login. Silakan coba lagi dalam %d detik.", retryAfter),
				map[string]int{"retry_after_seconds": retryAfter},
			)
			return
		}

		next.ServeHTTP(w, r)
	})
}

func (rl *rateLimiter) allow(clientIP string) (bool, int) {
	now := rl.now()
	cutoff := now.Add(-rl.window)

	rl.mu.Lock()
	defer rl.mu.Unlock()

	entry, exists := rl.entries[clientIP]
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

	rl.entries[clientIP] = &rateLimitEntry{
		timestamps: []time.Time{now},
		lastSeen:   now,
	}
	return true, 0
}

func (rl *rateLimiter) evictLocked(cutoff time.Time) {
	for ip, entry := range rl.entries {
		if !entry.lastSeen.After(cutoff) {
			delete(rl.entries, ip)
		}
	}
	if len(rl.entries) < rl.maxEntries {
		return
	}

	var oldestIP string
	var oldestTime time.Time
	first := true
	for ip, entry := range rl.entries {
		if first || entry.lastSeen.Before(oldestTime) {
			oldestIP = ip
			oldestTime = entry.lastSeen
			first = false
		}
	}
	if !first {
		delete(rl.entries, oldestIP)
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
			for ip, entry := range rl.entries {
				if !entry.lastSeen.After(cutoff) {
					delete(rl.entries, ip)
				}
			}
			rl.mu.Unlock()
		}
	}
}

func extractClientIP(r *http.Request, trustProxy bool) string {
	if trustProxy {
		if xff := strings.TrimSpace(r.Header.Get("X-Forwarded-For")); xff != "" {
			for _, part := range strings.Split(xff, ",") {
				candidate := strings.TrimSpace(part)
				if ip, ok := parseNormalizedIP(candidate); ok {
					return ip
				}
			}
		}
		if xri := strings.TrimSpace(r.Header.Get("X-Real-IP")); xri != "" {
			if ip, ok := parseNormalizedIP(xri); ok {
				return ip
			}
		}
	}

	remote := strings.TrimSpace(r.RemoteAddr)
	if host, _, err := net.SplitHostPort(remote); err == nil && strings.TrimSpace(host) != "" {
		if ip, ok := parseNormalizedIP(host); ok {
			return ip
		}
		return strings.TrimSpace(host)
	}

	trimmed := strings.Trim(remote, "[]")
	if ip, ok := parseNormalizedIP(trimmed); ok {
		return ip
	}
	if trimmed != "" {
		return trimmed
	}
	return "unknown"
}

func parseNormalizedIP(raw string) (string, bool) {
	addr, err := netip.ParseAddr(strings.TrimSpace(raw))
	if err != nil {
		return "", false
	}
	return addr.Unmap().String(), true
}
