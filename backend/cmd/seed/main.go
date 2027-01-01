// Command seed membuat akun awal admin_kominfo dan opsi seed katalog layanan dari file CSV.
package main

import (
	"bufio"
	"context"
	"flag"
	"fmt"
	"io"
	"log"
	"os"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/joho/godotenv"
	"golang.org/x/crypto/bcrypt"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/database"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/service"
)

type seedUserSpec struct {
	role            string
	username        string
	password        string
	fullName        string
	opdName         string
	usedDevFallback bool
}

type seedCredentials struct {
	admin    seedUserSpec
	e2eUsers []seedUserSpec
}

type seedOptions struct {
	csvPath            string
	forceCSV           bool
	e2eUsers           bool
	resetAdminPassword bool
}

func main() {
	csvPath := flag.String("csv", "", "Path opsional ke file CSV katalog layanan Pemdigi untuk diimpor")
	forceCSV := flag.Bool("force-csv", false, "Paksa impor CSV meskipun tabel services sudah berisi data")
	e2eUsers := flag.Bool("e2e-users", false, "Opt-in: buat akun uji multi-role E2E (tim_csirt & operator_opd) bila belum ada")
	resetAdminPassword := flag.Bool("reset-admin-password", false, "Darurat: reset kata sandi akun admin_kominfo (baca password baru dari RESET_ADMIN_PASSWORD atau stdin)")
	flag.Parse()

	opts := seedOptions{
		csvPath:            *csvPath,
		forceCSV:           *forceCSV,
		e2eUsers:           *e2eUsers,
		resetAdminPassword: *resetAdminPassword,
	}
	if err := run(opts); err != nil {
		log.Fatalf("seed gagal: %v", err)
	}
}

func shouldSkipCSVImport(existingServices int, forceCSV bool) bool {
	return existingServices > 0 && !forceCSV
}

func resolveResetAdminPassword(username string, getenv func(string) string, stdin io.Reader) (string, error) {
	pw := strings.TrimSpace(getenv("RESET_ADMIN_PASSWORD"))
	if pw == "" && stdin != nil {
		reader := bufio.NewReader(stdin)
		line, err := reader.ReadString('\n')
		if err != nil && err != io.EOF {
			return "", fmt.Errorf("gagal membaca password baru dari stdin: %w", err)
		}
		pw = strings.TrimSpace(line)
	}
	if pw == "" {
		return "", fmt.Errorf("password baru wajib diberikan melalui environment RESET_ADMIN_PASSWORD atau stdin")
	}
	if err := service.ValidatePassword(pw, username); err != nil {
		return "", fmt.Errorf("password admin baru tidak memenuhi kebijakan keamanan: %w", err)
	}
	return pw, nil
}

func resetAdminPasswordEmergency(ctx context.Context, pool *pgxpool.Pool, username, passwordHash string) (int64, error) {
	const q = `
		UPDATE users
		SET password_hash = $1,
		    is_active = TRUE,
		    token_version = token_version + 1,
		    must_change_password = TRUE,
		    updated_at = now()
		WHERE lower(username) = lower($2)
		  AND role = 'admin_kominfo'
		RETURNING id
	`
	var id int64
	if err := pool.QueryRow(ctx, q, passwordHash, username).Scan(&id); err != nil {
		return 0, fmt.Errorf("akun admin_kominfo %q tidak ditemukan atau gagal diperbarui: %w", username, err)
	}
	return id, nil
}

func isDevLikeEnv(appEnv string) bool {
	switch strings.ToLower(strings.TrimSpace(appEnv)) {
	case "", "development", "local", "test":
		return true
	default:
		return false
	}
}

func resolveSeedCredentials(appEnv string, seedE2E bool, getenv func(string) string) (seedCredentials, error) {
	devMode := isDevLikeEnv(appEnv)
	get := func(key, fallback string) string {
		if v := strings.TrimSpace(getenv(key)); v != "" {
			return v
		}
		return fallback
	}

	adminUsername := strings.ToLower(get("SEED_ADMIN_USERNAME", "admin"))
	adminFullName := get("SEED_ADMIN_FULL_NAME", "Administrator Diskominfosantik")
	rawAdminPassword := strings.TrimSpace(getenv("SEED_ADMIN_PASSWORD"))

	var adminPassword string
	var adminFallback bool
	if rawAdminPassword != "" {
		adminPassword = rawAdminPassword
		if !devMode {
			if err := service.ValidatePassword(adminPassword, adminUsername); err != nil {
				return seedCredentials{}, fmt.Errorf("SEED_ADMIN_PASSWORD tidak memenuhi kebijakan keamanan production: %w", err)
			}
		} else if len(adminPassword) < service.MinPasswordLength {
			return seedCredentials{}, fmt.Errorf("SEED_ADMIN_PASSWORD minimal %d karakter", service.MinPasswordLength)
		}
	} else {
		if !devMode {
			return seedCredentials{}, fmt.Errorf("SEED_ADMIN_PASSWORD wajib diset secara eksplisit saat APP_ENV=%s (fallback password hardcoded ditolak)", appEnv)
		}
		adminPassword = "AdminPRIMA2026!"
		adminFallback = true
	}

	creds := seedCredentials{
		admin: seedUserSpec{
			role:            auth.RoleAdminKominfo,
			username:        adminUsername,
			password:        adminPassword,
			fullName:        adminFullName,
			opdName:         "Diskominfosantik Kabupaten Bekasi",
			usedDevFallback: adminFallback,
		},
	}

	if seedE2E {
		if !devMode {
			return seedCredentials{}, fmt.Errorf("flag --e2e-users tidak diizinkan saat APP_ENV=%s", appEnv)
		}
		e2eDefs := []struct {
			role        string
			userKey     string
			defaultUser string
			pwKey       string
			defaultPw   string
			nameKey     string
			defaultName string
			opdKey      string
			defaultOPD  string
		}{
			{
				role:        auth.RoleTimCSIRT,
				userKey:     "SEED_CSIRT_USERNAME",
				defaultUser: "csirt_e2e",
				pwKey:       "SEED_CSIRT_PASSWORD",
				defaultPw:   "CsirtPRIMA2026!",
				nameKey:     "SEED_CSIRT_FULL_NAME",
				defaultName: "Analis BEKASIKAB-CSIRT (E2E)",
				opdKey:      "SEED_CSIRT_OPD_NAME",
				defaultOPD:  "BEKASIKAB-CSIRT",
			},
			{
				role:        auth.RoleOperatorOPD,
				userKey:     "SEED_OPERATOR_USERNAME",
				defaultUser: "operator_e2e",
				pwKey:       "SEED_OPERATOR_PASSWORD",
				defaultPw:   "OperatorPRIMA2026!",
				nameKey:     "SEED_OPERATOR_FULL_NAME",
				defaultName: "Operator Diskominfosantik (E2E)",
				opdKey:      "SEED_OPERATOR_OPD_NAME",
				defaultOPD:  "Dinas Komunikasi, Informatika, Persandian dan Statistik",
			},
		}

		for _, def := range e2eDefs {
			rawPw := strings.TrimSpace(getenv(def.pwKey))
			pw := rawPw
			usedFallback := false
			if pw == "" {
				pw = def.defaultPw
				usedFallback = true
			}
			if len(pw) < service.MinPasswordLength {
				return seedCredentials{}, fmt.Errorf("%s minimal %d karakter", def.pwKey, service.MinPasswordLength)
			}
			creds.e2eUsers = append(creds.e2eUsers, seedUserSpec{
				role:            def.role,
				username:        strings.ToLower(get(def.userKey, def.defaultUser)),
				password:        pw,
				fullName:        get(def.nameKey, def.defaultName),
				opdName:         get(def.opdKey, def.defaultOPD),
				usedDevFallback: usedFallback,
			})
		}
	}

	return creds, nil
}

func run(opts seedOptions) error {
	_ = godotenv.Load()

	databaseURL := strings.TrimSpace(os.Getenv("DATABASE_URL"))
	if databaseURL == "" {
		return fmt.Errorf("DATABASE_URL wajib diisi (cek backend/.env)")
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

	if opts.resetAdminPassword {
		adminUsername := strings.ToLower(getEnv("SEED_ADMIN_USERNAME", "admin"))
		newPassword, err := resolveResetAdminPassword(adminUsername, os.Getenv, os.Stdin)
		if err != nil {
			return err
		}
		hashBytes, err := bcrypt.GenerateFromPassword([]byte(newPassword), service.DefaultBcryptCost)
		if err != nil {
			return fmt.Errorf("gagal hash password admin baru: %w", err)
		}
		adminID, err := resetAdminPasswordEmergency(ctx, pool, adminUsername, string(hashBytes))
		if err != nil {
			return err
		}
		fmt.Printf("[OK] Password darurat akun admin_kominfo '%s' (id=%d) berhasil direset: is_active=true, token_version dinaikkan, must_change_password=true.\n", adminUsername, adminID)
		return nil
	}

	appEnv := getEnv("APP_ENV", "development")
	creds, err := resolveSeedCredentials(appEnv, opts.e2eUsers, os.Getenv)
	if err != nil {
		return err
	}

	hashBytes, err := bcrypt.GenerateFromPassword([]byte(creds.admin.password), service.DefaultBcryptCost)
	if err != nil {
		return fmt.Errorf("gagal hash password admin: %w", err)
	}

	userRepo := repository.NewUserRepository(pool)
	adminID, created, err := userRepo.EnsureAdmin(ctx, creds.admin.username, string(hashBytes), creds.admin.fullName)
	if err != nil {
		return fmt.Errorf("gagal membuat akun admin awal: %w", err)
	}

	if created {
		fmt.Printf("[OK] Akun admin_kominfo '%s' berhasil dibuat (id=%d)\n", creds.admin.username, adminID)
		if creds.admin.usedDevFallback {
			fmt.Printf("[WARN] Menggunakan password default development untuk '%s' (APP_ENV=%s). JANGAN gunakan di production!\n", creds.admin.username, appEnv)
		}
	} else {
		fmt.Printf("[SKIP] Akun admin_kominfo '%s' sudah ada (id=%d)\n", creds.admin.username, adminID)
	}

	for _, spec := range creds.e2eUsers {
		pwHash, err := bcrypt.GenerateFromPassword([]byte(spec.password), service.DefaultBcryptCost)
		if err != nil {
			return fmt.Errorf("gagal hash password %s: %w", spec.username, err)
		}
		uid, userCreated, err := userRepo.EnsureUser(ctx, spec.username, string(pwHash), spec.fullName, spec.role, spec.opdName)
		if err != nil {
			return fmt.Errorf("gagal membuat akun %s '%s': %w", spec.role, spec.username, err)
		}
		if userCreated {
			fmt.Printf("[OK] Akun %s '%s' berhasil dibuat (id=%d, opd=%s)\n", spec.role, spec.username, uid, spec.opdName)
			if spec.usedDevFallback {
				fmt.Printf("[WARN] Akun uji '%s' menggunakan password default development.\n", spec.username)
			}
		} else {
			fmt.Printf("[SKIP] Akun %s '%s' sudah ada (id=%d)\n", spec.role, spec.username, uid)
		}
	}

	if strings.TrimSpace(opts.csvPath) == "" {
		return nil
	}

	var existingCount int
	if err := pool.QueryRow(ctx, `SELECT COUNT(*) FROM services`).Scan(&existingCount); err != nil {
		return fmt.Errorf("gagal memeriksa jumlah layanan eksisting: %w", err)
	}
	if shouldSkipCSVImport(existingCount, opts.forceCSV) {
		fmt.Printf("[SKIP] Tabel services sudah berisi %d layanan; melewati impor CSV '%s' (gunakan -force-csv untuk memaksa impor ulang)\n", existingCount, opts.csvPath)
		return nil
	}

	f, err := os.Open(opts.csvPath)
	if err != nil {
		return fmt.Errorf("gagal membuka file CSV %q: %w", opts.csvPath, err)
	}
	defer f.Close()

	serviceRepo := repository.NewServiceRepository(pool)
	serviceSvc := service.NewServiceCatalogService(serviceRepo)

	opd := "Diskominfosantik Kabupaten Bekasi"
	actor := auth.Identity{
		UserID:   adminID,
		Username: creds.admin.username,
		Role:     auth.RoleAdminKominfo,
		OPDName:  &opd,
	}

	result, err := serviceSvc.ImportCSV(ctx, actor, f)
	if err != nil {
		return fmt.Errorf("impor CSV gagal: %w", err)
	}

	fmt.Printf("[OK] Impor CSV '%s' selesai: total=%d, berhasil=%d, gagal=%d\n",
		opts.csvPath, result.TotalRows, result.ImportedCount, result.FailedCount)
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
