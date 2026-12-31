package service

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

var (
	// ErrInvalidCredentials dikembalikan bila username atau password tidak cocok.
	ErrInvalidCredentials = errors.New("username atau password salah")
	// ErrAccountInactive dikembalikan bila akun dinonaktifkan (untuk /auth/me & /change-password).
	ErrAccountInactive = errors.New("akun tidak aktif")
	// ErrLocalLoginNotAllowed dikembalikan bila akun SSO mencoba tindakan password lokal.
	ErrLocalLoginNotAllowed = errors.New("akun ini menggunakan autentikasi SSO dan tidak dapat login dengan password lokal")
	// ErrValidation dikembalikan untuk kesalahan validasi input.
	ErrValidation = errors.New("validasi input gagal")
)

// LoginFailureError membungkus error publik ErrInvalidCredentials bersama alasan internal
// untuk pencatatan audit_logs tanpa membocorkan status akun ke response HTTP.
type LoginFailureError struct {
	Reason string
	UserID *int64
}

func (e *LoginFailureError) Error() string { return ErrInvalidCredentials.Error() }
func (e *LoginFailureError) Unwrap() error { return ErrInvalidCredentials }

// LoginFailureReason mengekstrak alasan internal kegagalan login untuk audit log.
func LoginFailureReason(err error) (string, *int64) {
	var lf *LoginFailureError
	if errors.As(err, &lf) {
		return lf.Reason, lf.UserID
	}
	if errors.Is(err, ErrValidation) {
		return "validation_error", nil
	}
	return "internal_error", nil
}

// UserStore adalah kontrak repository user yang dibutuhkan AuthService.
type UserStore interface {
	FindByUsername(ctx context.Context, username string) (repository.UserRecord, error)
	FindByID(ctx context.Context, id int64) (repository.UserRecord, error)
	UpdateLastLogin(ctx context.Context, userID int64) error
	IncrementTokenVersion(ctx context.Context, id int64) error
	UpdatePasswordHash(ctx context.Context, id int64, passwordHash string, mustChangePassword bool) error
}

// AuthUser adalah representasi profil pengguna yang aman dikirim ke klien.
type AuthUser struct {
	ID                 int64      `json:"id"`
	Username           string     `json:"username"`
	FullName           string     `json:"full_name"`
	Email              *string    `json:"email"`
	Role               string     `json:"role"`
	OPDName            *string    `json:"opd_name"`
	AuthProvider       string     `json:"auth_provider"`
	MustChangePassword bool       `json:"must_change_password"`
	LastLoginAt        *time.Time `json:"last_login_at"`
}

// LoginResult berisi profil pengguna, token JWT, dan waktu kedaluwarsanya.
type LoginResult struct {
	User      AuthUser
	Token     string
	ExpiresAt time.Time
}

// AuthService menangani proses autentikasi, ganti password mandiri, dan pengambilan profil pengguna aktif.
type AuthService struct {
	users      UserStore
	tokens     *auth.TokenManager
	bcryptCost int
	dummyHash  []byte
}

// NewAuthService membuat AuthService dengan precomputed dummy bcrypt hash untuk mencegah timing side-channel.
func NewAuthService(users UserStore, tokens *auth.TokenManager) *AuthService {
	svc := &AuthService{
		users:      users,
		tokens:     tokens,
		bcryptCost: DefaultBcryptCost,
	}
	svc.dummyHash = mustGenerateDummyHash(svc.bcryptCost)
	return svc
}

// SetBcryptCost mengatur cost bcrypt (berguna untuk mempercepat unit test).
func (s *AuthService) SetBcryptCost(cost int) {
	if cost < bcrypt.MinCost || cost > bcrypt.MaxCost {
		return
	}
	s.bcryptCost = cost
	s.dummyHash = mustGenerateDummyHash(cost)
}

func mustGenerateDummyHash(cost int) []byte {
	h, err := bcrypt.GenerateFromPassword([]byte("prima-dummy-constant-time-secret"), cost)
	if err != nil {
		// Fallback statis valid cost 10 bila terjadi kegagalan tak terduga.
		return []byte("$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy")
	}
	return h
}

// Login memverifikasi kredensial bcrypt secara tahan username-enumeration & timing side-channel,
// lalu menerbitkan token JWT dengan klaim token_version.
func (s *AuthService) Login(ctx context.Context, username, password string) (LoginResult, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	if u == "" || password == "" {
		return LoginResult{}, fmt.Errorf("%w: username dan password wajib diisi", ErrValidation)
	}

	user, err := s.users.FindByUsername(ctx, u)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			// Jalankan dummy bcrypt compare agar waktu respons setara dengan akun valid.
			_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
			return LoginResult{}, &LoginFailureError{Reason: "user_not_found"}
		}
		return LoginResult{}, fmt.Errorf("mencari pengguna: %w", err)
	}

	uid := user.ID

	if user.AuthProvider != auth.AuthProviderLocal {
		_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
		return LoginResult{}, &LoginFailureError{Reason: "sso_only_account", UserID: &uid}
	}

	if user.PasswordHash == nil || strings.TrimSpace(*user.PasswordHash) == "" {
		_ = bcrypt.CompareHashAndPassword(s.dummyHash, []byte(password))
		return LoginResult{}, &LoginFailureError{Reason: "missing_password_hash", UserID: &uid}
	}

	// Selalu bandingkan password terlebih dahulu sebelum memeriksa is_active agar status akun
	// tidak bocor ke pihak tanpa password.
	if err := bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(password)); err != nil {
		return LoginResult{}, &LoginFailureError{Reason: "invalid_password", UserID: &uid}
	}

	if !user.IsActive {
		return LoginResult{}, &LoginFailureError{Reason: "account_inactive", UserID: &uid}
	}

	tokenVersion := user.TokenVersion
	if tokenVersion <= 0 {
		tokenVersion = 1
	}

	token, expiresAt, err := s.tokens.Sign(auth.Identity{
		UserID:             user.ID,
		Username:           user.Username,
		Role:               user.Role,
		OPDName:            user.OPDName,
		TokenVersion:       tokenVersion,
		MustChangePassword: user.MustChangePassword,
	})
	if err != nil {
		return LoginResult{}, fmt.Errorf("membuat token sesi: %w", err)
	}

	// Kegagalan mencatat last_login_at tidak memblokir login; cukup diabaikan di sini.
	_ = s.users.UpdateLastLogin(ctx, user.ID)
	now := time.Now().UTC()

	return LoginResult{
		User: AuthUser{
			ID:                 user.ID,
			Username:           user.Username,
			FullName:           user.FullName,
			Email:              user.Email,
			Role:               user.Role,
			OPDName:            user.OPDName,
			AuthProvider:       user.AuthProvider,
			MustChangePassword: user.MustChangePassword,
			LastLoginAt:        &now,
		},
		Token:     token,
		ExpiresAt: expiresAt,
	}, nil
}

// ChangePassword memverifikasi kata sandi lama, menerapkan kebijakan kata sandi,
// menyetel must_change_password = false, menaikkan token_version secara atomik,
// dan menerbitkan JWT baru agar sesi pemanggil tetap aktif sementara sesi lama dicabut.
func (s *AuthService) ChangePassword(ctx context.Context, userID int64, currentPassword, newPassword string) (LoginResult, error) {
	if currentPassword == "" || newPassword == "" {
		return LoginResult{}, fmt.Errorf("%w: kata sandi lama dan kata sandi baru wajib diisi", ErrValidation)
	}

	user, err := s.users.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return LoginResult{}, ErrInvalidCredentials
		}
		return LoginResult{}, fmt.Errorf("mengambil data pengguna: %w", err)
	}

	if !user.IsActive {
		return LoginResult{}, ErrAccountInactive
	}
	if user.AuthProvider != auth.AuthProviderLocal {
		return LoginResult{}, fmt.Errorf("%w: ganti kata sandi lokal tidak tersedia untuk akun SSO", ErrValidation)
	}
	if user.PasswordHash == nil || strings.TrimSpace(*user.PasswordHash) == "" {
		return LoginResult{}, ErrInvalidCredentials
	}

	if err := bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(currentPassword)); err != nil {
		return LoginResult{}, fmt.Errorf("%w: kata sandi lama tidak sesuai", ErrInvalidCredentials)
	}

	if newPassword == currentPassword {
		return LoginResult{}, fmt.Errorf("%w: kata sandi baru harus berbeda dengan kata sandi lama", ErrValidation)
	}

	if err := ValidatePassword(newPassword, user.Username); err != nil {
		return LoginResult{}, err
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(newPassword), s.bcryptCost)
	if err != nil {
		return LoginResult{}, fmt.Errorf("membuat hash password baru: %w", err)
	}

	if err := s.users.UpdatePasswordHash(ctx, user.ID, string(hashed), false); err != nil {
		return LoginResult{}, fmt.Errorf("memperbarui kata sandi pengguna: %w", err)
	}

	nextVersion := user.TokenVersion + 1
	if nextVersion < 2 {
		nextVersion = 2
	}
	if refreshed, err := s.users.FindByID(ctx, user.ID); err == nil && refreshed.TokenVersion > 0 {
		nextVersion = refreshed.TokenVersion
	}

	token, expiresAt, err := s.tokens.Sign(auth.Identity{
		UserID:             user.ID,
		Username:           user.Username,
		Role:               user.Role,
		OPDName:            user.OPDName,
		TokenVersion:       nextVersion,
		MustChangePassword: false,
	})
	if err != nil {
		return LoginResult{}, fmt.Errorf("membuat token sesi baru: %w", err)
	}

	return LoginResult{
		User: AuthUser{
			ID:                 user.ID,
			Username:           user.Username,
			FullName:           user.FullName,
			Email:              user.Email,
			Role:               user.Role,
			OPDName:            user.OPDName,
			AuthProvider:       user.AuthProvider,
			MustChangePassword: false,
			LastLoginAt:        user.LastLoginAt,
		},
		Token:     token,
		ExpiresAt: expiresAt,
	}, nil
}

// Logout mencabut seluruh sesi aktif pengguna dengan menaikkan token_version secara atomik.
func (s *AuthService) Logout(ctx context.Context, userID int64) error {
	if userID <= 0 {
		return nil
	}
	err := s.users.IncrementTokenVersion(ctx, userID)
	if err != nil && !errors.Is(err, repository.ErrUserNotFound) {
		return fmt.Errorf("mencabut sesi pengguna: %w", err)
	}
	return nil
}

// Me mengambil profil terbaru user berdasarkan ID dari token.
func (s *AuthService) Me(ctx context.Context, userID int64) (AuthUser, error) {
	user, err := s.users.FindByID(ctx, userID)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return AuthUser{}, ErrInvalidCredentials
		}
		return AuthUser{}, fmt.Errorf("mengambil profil pengguna: %w", err)
	}
	if !user.IsActive {
		return AuthUser{}, ErrAccountInactive
	}
	return AuthUser{
		ID:                 user.ID,
		Username:           user.Username,
		FullName:           user.FullName,
		Email:              user.Email,
		Role:               user.Role,
		OPDName:            user.OPDName,
		AuthProvider:       user.AuthProvider,
		MustChangePassword: user.MustChangePassword,
		LastLoginAt:        user.LastLoginAt,
	}, nil
}
