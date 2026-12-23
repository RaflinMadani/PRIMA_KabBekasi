// Package config memuat dan memvalidasi konfigurasi aplikasi dari environment / file .env.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"

	"github.com/joho/godotenv"
)

// Config berisi seluruh konfigurasi runtime backend.
type Config struct {
	AppEnv             string
	HTTPAddr           string
	DatabaseURL        string
	CORSAllowedOrigins []string
}

// IsProduction mengembalikan true bila aplikasi berjalan di mode production.
func (c Config) IsProduction() bool { return c.AppEnv == "production" }

// Load membaca file .env (opsional) lalu environment variable, dan memvalidasi hasilnya.
// Variabel yang sudah ada di environment OS tidak ditimpa oleh isi .env.
func Load() (Config, error) {
	if err := godotenv.Load(); err != nil && !errors.Is(err, os.ErrNotExist) {
		return Config{}, fmt.Errorf("membaca file .env: %w", err)
	}

	cfg := Config{
		AppEnv:      getEnv("APP_ENV", "development"),
		HTTPAddr:    getEnv("HTTP_ADDR", ":8080"),
		DatabaseURL: strings.TrimSpace(os.Getenv("DATABASE_URL")),
	}

	origins, err := parseOrigins(os.Getenv("CORS_ALLOWED_ORIGINS"))
	if err != nil {
		return Config{}, err
	}
	cfg.CORSAllowedOrigins = origins

	if err := cfg.validate(); err != nil {
		return Config{}, err
	}
	return cfg, nil
}

func (c Config) validate() error {
	if c.AppEnv != "development" && c.AppEnv != "production" {
		return fmt.Errorf("APP_ENV harus 'development' atau 'production', didapat %q", c.AppEnv)
	}
	if c.DatabaseURL == "" {
		return errors.New("DATABASE_URL wajib diisi")
	}
	if len(c.CORSAllowedOrigins) == 0 {
		return errors.New("CORS_ALLOWED_ORIGINS wajib berisi minimal satu origin")
	}
	return nil
}

// parseOrigins memecah daftar origin dipisah koma dan memastikan tiap origin valid & eksplisit.
func parseOrigins(raw string) ([]string, error) {
	var origins []string
	for _, part := range strings.Split(raw, ",") {
		origin := strings.TrimRight(strings.TrimSpace(part), "/")
		if origin == "" {
			continue
		}
		if origin == "*" {
			return nil, errors.New("CORS_ALLOWED_ORIGINS tidak boleh berisi wildcard '*'")
		}
		u, err := url.Parse(origin)
		if err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.Path != "" {
			return nil, fmt.Errorf("origin CORS tidak valid: %q (format: http(s)://host[:port])", origin)
		}
		origins = append(origins, origin)
	}
	return origins, nil
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
