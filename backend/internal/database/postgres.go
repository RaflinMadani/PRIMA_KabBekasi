// Package database menyediakan pembuatan connection pool PostgreSQL.
package database

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// NewPool membuat pgxpool dengan batas koneksi dan timeout yang aman untuk server lokal.
// Pool dibuat secara lazy: koneksi fisik baru dibuka saat pertama kali dipakai.
func NewPool(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(databaseURL)
	if err != nil {
		// Jangan sertakan databaseURL di pesan error karena berisi password.
		return nil, fmt.Errorf("DATABASE_URL tidak valid: %w", err)
	}

	cfg.MaxConns = 10
	cfg.MinConns = 0
	cfg.MaxConnLifetime = time.Hour
	cfg.MaxConnIdleTime = 5 * time.Minute
	cfg.HealthCheckPeriod = 30 * time.Second
	cfg.ConnConfig.ConnectTimeout = 5 * time.Second

	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, fmt.Errorf("membuat pool PostgreSQL: %w", err)
	}
	return pool, nil
}
