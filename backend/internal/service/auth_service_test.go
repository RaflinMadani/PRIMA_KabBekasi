package service

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"golang.org/x/crypto/bcrypt"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

type fakeAuthUserStore struct {
	users map[int64]repository.UserRecord
}

func (f *fakeAuthUserStore) FindByUsername(_ context.Context, username string) (repository.UserRecord, error) {
	for _, u := range f.users {
		if strings.EqualFold(u.Username, username) {
			return u, nil
		}
	}
	return repository.UserRecord{}, repository.ErrUserNotFound
}

func (f *fakeAuthUserStore) FindByID(_ context.Context, id int64) (repository.UserRecord, error) {
	u, ok := f.users[id]
	if !ok {
		return repository.UserRecord{}, repository.ErrUserNotFound
	}
	return u, nil
}

func (f *fakeAuthUserStore) UpdateLastLogin(_ context.Context, _ int64) error { return nil }

func (f *fakeAuthUserStore) IncrementTokenVersion(_ context.Context, id int64) error {
	u, ok := f.users[id]
	if !ok {
		return repository.ErrUserNotFound
	}
	u.TokenVersion++
	f.users[id] = u
	return nil
}

func (f *fakeAuthUserStore) UpdatePasswordHash(_ context.Context, id int64, passwordHash string, mustChangePassword bool) error {
	u, ok := f.users[id]
	if !ok {
		return repository.ErrUserNotFound
	}
	h := passwordHash
	u.PasswordHash = &h
	u.MustChangePassword = mustChangePassword
	u.TokenVersion++
	f.users[id] = u
	return nil
}

func TestAuthService_LoginGenericErrorsNoEnumeration(t *testing.T) {
	hashBytes, err := bcrypt.GenerateFromPassword([]byte("SandiKuat#2026"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("hash gagal: %v", err)
	}
	validHash := string(hashBytes)

	store := &fakeAuthUserStore{
		users: map[int64]repository.UserRecord{
			1: {ID: 1, Username: "aktif_user", PasswordHash: &validHash, Role: auth.RoleTimCSIRT, IsActive: true, TokenVersion: 1},
			2: {ID: 2, Username: "nonaktif_user", PasswordHash: &validHash, Role: auth.RoleTimCSIRT, IsActive: false, TokenVersion: 1},
		},
	}

	tokens := auth.NewTokenManager("test-secret-key-minimum-32-characters-long", time.Hour)
	svc := NewAuthService(store, tokens)
	svc.SetBcryptCost(bcrypt.MinCost)

	cases := []struct {
		name           string
		username       string
		password       string
		expectedReason string
	}{
		{"unknown username", "tidak_ada", "SandiKuat#2026", "user_not_found"},
		{"wrong password on active user", "aktif_user", "SalahPassword123!", "invalid_password"},
		{"inactive account with right password", "nonaktif_user", "SandiKuat#2026", "account_inactive"},
		{"inactive account with wrong password", "nonaktif_user", "SalahPassword123!", "invalid_password"},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, err := svc.Login(context.Background(), tc.username, tc.password)
			if !errors.Is(err, ErrInvalidCredentials) {
				t.Fatalf("expected ErrInvalidCredentials (generic 401), got %v", err)
			}
			reason, _ := LoginFailureReason(err)
			if reason != tc.expectedReason {
				t.Fatalf("audit failure reason = %q, want %q", reason, tc.expectedReason)
			}
		})
	}

	// Sukses login dengan akun lama yang hash password-nya lebih pendek dari kebijakan baru
	legacyHashBytes, err := bcrypt.GenerateFromPassword([]byte("legacy88"), bcrypt.MinCost)
	if err != nil {
		t.Fatalf("hash legacy gagal: %v", err)
	}
	legacyHash := string(legacyHashBytes)
	store.users[3] = repository.UserRecord{
		ID: 3, Username: "legacy_user", PasswordHash: &legacyHash, Role: auth.RoleTimCSIRT, IsActive: true, TokenVersion: 1,
	}
	if _, err := svc.Login(context.Background(), "legacy_user", "legacy88"); err != nil {
		t.Fatalf("login akun lama dengan password pendek tidak boleh diblokir: %v", err)
	}
}

func TestAuthService_ChangePasswordClearsFlagAndRotatesTokenVersion(t *testing.T) {
	hashBytes, _ := bcrypt.GenerateFromPassword([]byte("SandiLama#2026"), bcrypt.MinCost)
	oldHash := string(hashBytes)

	store := &fakeAuthUserStore{
		users: map[int64]repository.UserRecord{
			1: {
				ID:                 1,
				Username:           "operator_dinkes",
				FullName:           "Operator Dinkes",
				PasswordHash:       &oldHash,
				Role:               auth.RoleOperatorOPD,
				IsActive:           true,
				TokenVersion:       2,
				MustChangePassword: true,
			},
		},
	}

	tokens := auth.NewTokenManager("test-secret-key-minimum-32-characters-long", time.Hour)
	svc := NewAuthService(store, tokens)
	svc.SetBcryptCost(bcrypt.MinCost)

	// Tolak password baru yang mengandung username
	if _, err := svc.ChangePassword(context.Background(), 1, "SandiLama#2026", "My_operator_dinkes_2026!"); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for password containing username, got %v", err)
	}

	// Tolak password baru yang lemah/umum
	if _, err := svc.ChangePassword(context.Background(), 1, "SandiLama#2026", "password123"); !errors.Is(err, ErrValidation) {
		t.Fatalf("expected ErrValidation for common weak password, got %v", err)
	}

	// Sukses ganti password
	res, err := svc.ChangePassword(context.Background(), 1, "SandiLama#2026", "KunciBaruUnik#99")
	if err != nil {
		t.Fatalf("ChangePassword gagal: %v", err)
	}
	if res.User.MustChangePassword {
		t.Fatal("expected MustChangePassword=false after ChangePassword")
	}
	if store.users[1].TokenVersion != 3 {
		t.Fatalf("expected TokenVersion=3 in store, got %d", store.users[1].TokenVersion)
	}
	verified, err := tokens.Verify(res.Token)
	if err != nil || verified.TokenVersion != 3 {
		t.Fatalf("expected fresh token with TokenVersion=3, got %+v err=%v", verified, err)
	}
}
