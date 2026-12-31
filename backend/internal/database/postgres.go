// Package database menyediakan pembuatan connection pool PostgreSQL.
package database

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	// DefaultMaxConns adalah batas maksimum koneksi pool PostgreSQL default (lebih besar dari default MONITOR_WORKERS=8).
	DefaultMaxConns int32 = 25
	// DefaultMinConns adalah jumlah koneksi hangat minimum agar tidak terjadi cold-start setelah idle.
	DefaultMinConns int32 = 2
)

// PoolOptions mengatur ukuran connection pool PostgreSQL.
type PoolOptions struct {
	MaxConns int32
	MinConns int32
}

// NewPool membuat pgxpool dengan konfigurasi ukuran pool default.
// Pool dibuat secara lazy: koneksi fisik baru dibuka saat pertama kali dipakai.
func NewPool(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	return NewPoolWithOptions(ctx, databaseURL, PoolOptions{
		MaxConns: DefaultMaxConns,
		MinConns: DefaultMinConns,
	})
}

// NewPoolWithOptions membuat pgxpool dengan batas koneksi MaxConns dan MinConns yang dapat dikonfigurasi.
func NewPoolWithOptions(ctx context.Context, databaseURL string, opts PoolOptions) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		// Jangan sertakan databaseURL di pesan error karena berisi password.
		return nil, fmt.Errorf("DATABASE_URL tidak valid: %w", err)
	}

	maxConns := opts.MaxConns
	if maxConns <= 0 {
		maxConns = DefaultMaxConns
	}
	minConns := opts.MinConns
	if minConns < 0 {
		minConns = 0
	}
	if minConns > maxConns {
		return nil, fmt.Errorf("DB_MIN_CONNS (%d) tidak boleh lebih besar dari DB_MAX_CONNS (%d)", minConns, maxConns)
	}

	cfg.MaxConns = maxConns
	cfg.MinConns = minConns
	cfg.MaxConnLifetime = time.Hour
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	if cfg.ConnConfig.RuntimeParams == nil {
		cfg.ConnConfig.RuntimeParams = make(map[string]string)
	}
	cfg.ConnConfig.RuntimeParams["TimeZone"] = "Asia/Jakarta"

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("membuat pool PostgreSQL: %w", err)
	}
	return pool, nil
}
