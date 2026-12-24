// Command seed membuat akun awal admin_kominfo dan opsi seed katalog layanan dari file CSV.
package main

import (
	"context"
	"flag"
	"fmt"
	"log"
	"os"
	"strings"
	"time"

	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/database"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

func main() {
	csvPath := flag.String("csv", "", "Path opsional ke file CSV katalog layanan Pemdigi untuk diimpor")
	flag.Parse()

	if err := run(*csvPath); err != nil {
		log.Fatalf("seed gagal: %v", err)
	}
}

func run(csvPath string) error {
	_ = godotenv.Load()

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		return fmt.Errorf("DATABASE_URL wajib diisi (cek backend/.env)")
	}

	adminUsername := strings.ToLower(getEnv("SEED_ADMIN_USERNAME", "admin"))
	adminPassword := getEnv("SEED_ADMIN_PASSWORD", "AdminPRIMA2026!")
	adminFullName := getEnv("SEED_ADMIN_FULL_NAME", "Administrator Diskominfosantik")

	if len(adminPassword) < 8 {
		return fmt.Errorf("SEED_ADMIN_PASSWORD minimal 8 karakter")
	}

	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	pool, err := database.NewPool(ctx, databaseURL)
	if err != nil {
		return err
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		return fmt.Errorf("gagal terhubung ke PostgreSQL: %w", err)
	}

	hashBytes, err := bcrypt.GenerateFromPassword([]byte(adminPassword), bcrypt.DefaultCost)
	if err != nil {
		return fmt.Errorf("gagal hash password admin: %w", err)
	}

	userRepo := repository.NewUserRepository(pool)
	adminID, created, err := userRepo.EnsureAdmin(ctx, adminUsername, string(hashBytes), adminFullName)
	if err != nil {
		return fmt.Errorf("gagal membuat akun admin awal: %w", err)
	}

	if created {
		fmt.Printf("[OK] Akun admin_kominfo '%s' berhasil dibuat (id=%d)\n", adminUsername, adminID)
		if os.Getenv("SEED_ADMIN_PASSWORD") == "" {
			fmt.Printf("     Password default dev: %s (segera ubah di production!)\n", adminPassword)
		}
	} else {
		fmt.Printf("[SKIP] Akun admin_kominfo '%s' sudah ada (id=%d)\n", adminUsername, adminID)
	}

	if strings.TrimSpace(csvPath) == "" {
		return nil
	}

	f, err := os.Open(csvPath)
	if err != nil {
		return fmt.Errorf("gagal membuka file CSV %q: %w", csvPath, err)
	}
	defer f.Close()

	serviceRepo := repository.NewServiceRepository(pool)
	serviceSvc := service.NewServiceCatalogService(serviceRepo)

	opd := "Diskominfosantik Kabupaten Bekasi"
	actor := auth.Identity{
		UserID:   adminID,
		Username: adminUsername,
		Role:     auth.RoleAdminKominfo,
		OPDName:  &opd,
	}

	result, err := serviceSvc.ImportCSV(ctx, actor, f)
	if err != nil {
		return fmt.Errorf("impor CSV gagal: %w", err)
	}

	fmt.Printf("[OK] Impor CSV '%s' selesai: total=%d, berhasil=%d, gagal=%d\n",
		csvPath, result.TotalRows, result.ImportedCount, result.FailedCount)
	for _, rowErr := range result.Errors {
		fmt.Printf("     Baris %d: %s\n", rowErr.Row, rowErr.Message)
	}
	return nil
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}
