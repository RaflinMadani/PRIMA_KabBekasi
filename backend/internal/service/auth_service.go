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
	// ErrAccountInactive dikembalikan bila akun dinonaktifkan.
	ErrAccountInactive = errors.New("akun tidak aktif")
	// ErrLocalLoginNotAllowed dikembalikan bila akun SSO mencoba login lewat password lokal.
	ErrLocalLoginNotAllowed = errors.New("akun ini menggunakan autentikasi SSO dan tidak dapat login dengan password lokal")
	// ErrValidation dikembalikan untuk kesalahan validasi input.
	ErrValidation = errors.New("validasi input gagal")
)

// UserStore adalah kontrak repository user yang dibutuhkan AuthService.
type UserStore interface {
	FindByUsername(ctx context.Context, username string) (repository.UserRecord, error)
	FindByID(ctx context.Context, id int64) (repository.UserRecord, error)
	UpdateLastLogin(ctx context.Context, userID int64) error
}

// AuthUser adalah representasi profil pengguna yang aman dikirim ke klien.
type AuthUser struct {
	ID           int64      `json:"id"`
	Username     string     `json:"username"`
	FullName     string     `json:"full_name"`
	Email        *string    `json:"email"`
	Role         string     `json:"role"`
	OPDName      *string    `json:"opd_name"`
	AuthProvider string     `json:"auth_provider"`
	LastLoginAt  *time.Time `json:"last_login_at"`
}

// LoginResult berisi profil pengguna, token JWT, dan waktu kedaluwarsanya.
type LoginResult struct {
	User      AuthUser
	Token     string
	ExpiresAt time.Time
}

// AuthService menangani proses autentikasi dan pengambilan profil pengguna aktif.
type AuthService struct {
	users  UserStore
	tokens *auth.TokenManager
}

// NewAuthService membuat AuthService.
func NewAuthService(users UserStore, tokens *auth.TokenManager) *AuthService {
	return &AuthService{users: users, tokens: tokens}
}

// Login memverifikasi kredensial bcrypt lalu menerbitkan token JWT.
func (s *AuthService) Login(ctx context.Context, username, password string) (LoginResult, error) {
	u := strings.ToLower(strings.TrimSpace(username))
	if u == "" || password == "" {
		return LoginResult{}, fmt.Errorf("%w: username dan password wajib diisi", ErrValidation)
	}

	user, err := s.users.FindByUsername(ctx, u)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return LoginResult{}, ErrInvalidCredentials
		}
		return LoginResult{}, fmt.Errorf("mencari pengguna: %w", err)
	}

	if !user.IsActive {
		return LoginResult{}, ErrAccountInactive
	}

	if user.AuthProvider != auth.AuthProviderLocal {
		return LoginResult{}, ErrLocalLoginNotAllowed
	}

	if user.PasswordHash == nil || strings.TrimSpace(*user.PasswordHash) == "" {
		return LoginResult{}, ErrInvalidCredentials
	}

	if err := bcrypt.CompareHashAndPassword([]byte(*user.PasswordHash), []byte(password)); err != nil {
		return LoginResult{}, ErrInvalidCredentials
	}

	token, expiresAt, err := s.tokens.Sign(auth.Identity{
		UserID:   user.ID,
		Username: user.Username,
		Role:     user.Role,
		OPDName:  user.OPDName,
	})
	if err != nil {
		return LoginResult{}, fmt.Errorf("membuat token sesi: %w", err)
	}

	// Kegagalan mencatat last_login_at tidak memblokir login; cukup diabaikan di sini.
	_ = s.users.UpdateLastLogin(ctx, user.ID)
	now := time.Now().UTC()

	return LoginResult{
		User: AuthUser{
			ID:           user.ID,
			Username:     user.Username,
			FullName:     user.FullName,
			Email:        user.Email,
			Role:         user.Role,
			OPDName:      user.OPDName,
			AuthProvider: user.AuthProvider,
			LastLoginAt:  &now,
		},
		Token:     token,
		ExpiresAt: expiresAt,
	}, nil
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
		ID:           user.ID,
		Username:     user.Username,
		FullName:     user.FullName,
		Email:        user.Email,
		Role:         user.Role,
		OPDName:      user.OPDName,
		AuthProvider: user.AuthProvider,
		LastLoginAt:  user.LastLoginAt,
	}, nil
}
