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

type fakeUserManagementStore struct {
	users   map[int64]repository.UserRecord
	nextID  int64
	listErr error
}

func newFakeUserStore(initial ...repository.UserRecord) *fakeUserManagementStore {
	m := make(map[int64]repository.UserRecord, len(initial))
	var maxID int64
	for _, u := range initial {
		m[u.ID] = u
		if u.ID > maxID {
			maxID = u.ID
		}
	}
	return &fakeUserManagementStore{users: m, nextID: maxID + 1}
}

func (f *fakeUserManagementStore) List(_ context.Context, _ repository.UserFilter) ([]repository.UserRecord, int, repository.UserSummary, error) {
	if f.listErr != nil {
		return nil, 0, repository.UserSummary{}, f.listErr
	}
	out := make([]repository.UserRecord, 0, len(f.users))
	var summary repository.UserSummary
	for _, u := range f.users {
		out = append(out, u)
		summary.Total++
		if u.IsActive {
			summary.Active++
			switch u.Role {
			case auth.RoleAdminKominfo:
				summary.AdminCount++
			case auth.RoleTimCSIRT:
				summary.CSIRTCount++
			case auth.RoleOperatorOPD:
				summary.OperatorCount++
			}
		} else {
			summary.Inactive++
		}
		if u.AuthProvider == auth.AuthProviderSSO {
			summary.SSOCount++
		}
	}
	return out, len(out), summary, nil
}

func (f *fakeUserManagementStore) FindByID(_ context.Context, id int64) (repository.UserRecord, error) {
	u, ok := f.users[id]
	if !ok {
		return repository.UserRecord{}, repository.ErrUserNotFound
	}
	return u, nil
}

func (f *fakeUserManagementStore) CountActiveAdmins(_ context.Context) (int, error) {
	c := 0
	for _, u := range f.users {
		if u.Role == auth.RoleAdminKominfo && u.IsActive {
			c++
		}
	}
	return c, nil
}

func (f *fakeUserManagementStore) Create(_ context.Context, in repository.CreateUserInput) (repository.UserRecord, error) {
	for _, existing := range f.users {
		if strings.EqualFold(existing.Username, in.Username) {
			return repository.UserRecord{}, repository.ErrUsernameExists
		}
		if in.Email != nil && existing.Email != nil && strings.EqualFold(*existing.Email, *in.Email) {
			return repository.UserRecord{}, repository.ErrEmailExists
		}
		if in.ExternalSubjectID != nil && existing.ExternalSubjectID != nil &&
			existing.AuthProvider == in.AuthProvider && *existing.ExternalSubjectID == *in.ExternalSubjectID {
			return repository.UserRecord{}, repository.ErrExternalSubjectExists
		}
	}
	now := time.Now().UTC()
	rec := repository.UserRecord{
		ID:                f.nextID,
		Username:          in.Username,
		PasswordHash:      in.PasswordHash,
		FullName:          in.FullName,
		Email:             in.Email,
		Role:              in.Role,
		OPDName:           in.OPDName,
		AuthProvider:      in.AuthProvider,
		ExternalSubjectID: in.ExternalSubjectID,
		IsActive:          in.IsActive,
		CreatedAt:         now,
		UpdatedAt:         now,
	}
	f.nextID++
	f.users[rec.ID] = rec
	return rec, nil
}

func (f *fakeUserManagementStore) Update(_ context.Context, id int64, in repository.UpdateUserInput) (repository.UserRecord, error) {
	u, ok := f.users[id]
	if !ok {
		return repository.UserRecord{}, repository.ErrUserNotFound
	}
	for _, existing := range f.users {
		if existing.ID != id && in.Email != nil && existing.Email != nil && strings.EqualFold(*existing.Email, *in.Email) {
			return repository.UserRecord{}, repository.ErrEmailExists
		}
	}
	u.FullName = in.FullName
	u.Email = in.Email
	u.Role = in.Role
	u.OPDName = in.OPDName
	u.UpdatedAt = time.Now().UTC()
	f.users[id] = u
	return u, nil
}

func (f *fakeUserManagementStore) UpdateStatus(_ context.Context, id int64, isActive bool) (repository.UserRecord, error) {
	u, ok := f.users[id]
	if !ok {
		return repository.UserRecord{}, repository.ErrUserNotFound
	}
	u.IsActive = isActive
	u.UpdatedAt = time.Now().UTC()
	f.users[id] = u
	return u, nil
}

func (f *fakeUserManagementStore) UpdatePasswordHash(_ context.Context, id int64, passwordHash string, mustChangePassword bool) error {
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

func rawStrPtr(v string) *string { return &v }
func boolPtr(v bool) *bool       { return &v }

func TestUserService_CreateLocalAndSSO(t *testing.T) {
	store := newFakeUserStore()
	svc := NewUserService(store)
	svc.SetBcryptCost(bcrypt.MinCost)

	// 1. Akun lokal dengan email kosong ("   ") dinormalisasi ke nil.
	localUser, err := svc.Create(context.Background(), CreateUserPayload{
		Username: "opd_kesehatan",
		FullName: "Operator Dinkes",
		Email:    rawStrPtr("   "),
		Role:     auth.RoleOperatorOPD,
		OPDName:  rawStrPtr("Dinas Kesehatan"),
		Password: "PasswordAman2026!",
	})
	if err != nil {
		t.Fatalf("Create local gagal: %v", err)
	}
	if localUser.AuthProvider != auth.AuthProviderLocal {
		t.Fatalf("auth_provider = %q, ingin local", localUser.AuthProvider)
	}
	if localUser.Email != nil {
		t.Fatalf("email kosong harus dinormalisasi ke nil, didapat %q", *localUser.Email)
	}
	if localUser.PasswordHash == nil || bcrypt.CompareHashAndPassword([]byte(*localUser.PasswordHash), []byte("PasswordAman2026!")) != nil {
		t.Fatalf("hash bcrypt tidak valid")
	}

	// 2. Akun SSO wajib external_subject_id tanpa password lokal.
	if _, err := svc.Create(context.Background(), CreateUserPayload{
		Username:     "sso_tanpa_sub",
		FullName:     "SSO Tanpa Sub",
		Role:         auth.RoleTimCSIRT,
		AuthProvider: auth.AuthProviderSSO,
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("seharusnya ErrValidation saat external_subject_id kosong, didapat %v", err)
	}

	ssoUser, err := svc.Create(context.Background(), CreateUserPayload{
		Username:          "csirt_sso",
		FullName:          "Analis CSIRT SSO",
		Email:             rawStrPtr("CSIRT@bekasikab.go.id"),
		Role:              auth.RoleTimCSIRT,
		AuthProvider:      auth.AuthProviderSSO,
		ExternalSubjectID: rawStrPtr("oidc-sub-9988"),
	})
	if err != nil {
		t.Fatalf("Create SSO gagal: %v", err)
	}
	if ssoUser.PasswordHash != nil {
		t.Fatalf("akun SSO tidak boleh punya password_hash")
	}
	if ssoUser.Email == nil || *ssoUser.Email != "csirt@bekasikab.go.id" {
		t.Fatalf("email SSO tidak dinormalisasi ke lowercase: %v", ssoUser.Email)
	}

	// 3. Operator OPD tanpa nama OPD ditolak.
	if _, err := svc.Create(context.Background(), CreateUserPayload{
		Username: "opd_kosong",
		FullName: "Tanpa OPD",
		Role:     auth.RoleOperatorOPD,
		Password: "PasswordAman2026!",
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("operator_opd tanpa opd_name harus ErrValidation, didapat %v", err)
	}

	// 4. Duplikat username menghasilkan ErrUserConflict.
	if _, err := svc.Create(context.Background(), CreateUserPayload{
		Username: "opd_kesehatan",
		FullName: "Duplikat",
		Role:     auth.RoleTimCSIRT,
		Password: "PasswordAman2026!",
	}); !errors.Is(err, ErrUserConflict) {
		t.Fatalf("duplikat username harus ErrUserConflict, didapat %v", err)
	}
}

func TestUserService_AntiLockoutGuards(t *testing.T) {
	hash := "$2a$10$dummyhash"
	admin1 := repository.UserRecord{
		ID: 1, Username: "admin1", FullName: "Admin Satu", Role: auth.RoleAdminKominfo,
		AuthProvider: auth.AuthProviderLocal, PasswordHash: &hash, IsActive: true,
	}
	admin2 := repository.UserRecord{
		ID: 2, Username: "admin2", FullName: "Admin Dua", Role: auth.RoleAdminKominfo,
		AuthProvider: auth.AuthProviderLocal, PasswordHash: &hash, IsActive: true,
	}
	store := newFakeUserStore(admin1)
	svc := NewUserService(store)
	actor1 := auth.Identity{UserID: 1, Username: "admin1", Role: auth.RoleAdminKominfo}

	// Admin tidak boleh menonaktifkan dirinya sendiri.
	if _, err := svc.UpdateStatus(context.Background(), actor1, 1, UpdateUserStatusPayload{IsActive: boolPtr(false)}); !errors.Is(err, ErrValidation) {
		t.Fatalf("disable diri sendiri harus ErrValidation, didapat %v", err)
	}

	// Admin tidak boleh menurunkan peran dirinya sendiri.
	if _, err := svc.Update(context.Background(), actor1, 1, UpdateUserPayload{
		FullName: "Admin Satu",
		Role:     auth.RoleTimCSIRT,
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("demote diri sendiri harus ErrValidation, didapat %v", err)
	}

	// Tambah admin2; admin1 boleh menonaktifkan admin2 karena admin1 masih aktif.
	store.users[2] = admin2
	disabled, err := svc.UpdateStatus(context.Background(), actor1, 2, UpdateUserStatusPayload{IsActive: boolPtr(false)})
	if err != nil || disabled.IsActive {
		t.Fatalf("admin1 seharusnya boleh menonaktifkan admin2: err=%v active=%v", err, disabled.IsActive)
	}

	// Jika actor2 mencoba menonaktifkan admin1 (kini admin aktif terakhir), harus ditolak.
	actor2 := auth.Identity{UserID: 2, Username: "admin2", Role: auth.RoleAdminKominfo}
	if _, err := svc.UpdateStatus(context.Background(), actor2, 1, UpdateUserStatusPayload{IsActive: boolPtr(false)}); !errors.Is(err, ErrValidation) {
		t.Fatalf("disable admin aktif terakhir harus ErrValidation, didapat %v", err)
	}
	if _, err := svc.Update(context.Background(), actor2, 1, UpdateUserPayload{
		FullName: "Admin Satu",
		Role:     auth.RoleTimCSIRT,
	}); !errors.Is(err, ErrValidation) {
		t.Fatalf("demote admin aktif terakhir harus ErrValidation, didapat %v", err)
	}
}

func TestUserService_ResetPasswordLocalVsSSO(t *testing.T) {
	hash := "$2a$10$dummyhash"
	store := newFakeUserStore(
		repository.UserRecord{ID: 1, Username: "lokal", FullName: "Lokal", Role: auth.RoleTimCSIRT, AuthProvider: auth.AuthProviderLocal, PasswordHash: &hash, IsActive: true, TokenVersion: 1},
		repository.UserRecord{ID: 2, Username: "sso_user", FullName: "SSO", Role: auth.RoleTimCSIRT, AuthProvider: auth.AuthProviderSSO, ExternalSubjectID: rawStrPtr("sub-1"), IsActive: true, TokenVersion: 1},
	)
	svc := NewUserService(store)
	svc.SetBcryptCost(bcrypt.MinCost)

	if err := svc.ResetPassword(context.Background(), 2, ResetPasswordPayload{NewPassword: "BaruAman2026!"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("reset password akun SSO harus ErrValidation, didapat %v", err)
	}

	if err := svc.ResetPassword(context.Background(), 1, ResetPasswordPayload{NewPassword: "short1234"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("password < 10 char harus ErrValidation, didapat %v", err)
	}

	if err := svc.ResetPassword(context.Background(), 1, ResetPasswordPayload{NewPassword: "SandiLokal2026!"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("password mengandung username harus ErrValidation, didapat %v", err)
	}

	if err := svc.ResetPassword(context.Background(), 1, ResetPasswordPayload{NewPassword: "password123"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("password umum harus ErrValidation, didapat %v", err)
	}

	if err := svc.ResetPassword(context.Background(), 1, ResetPasswordPayload{NewPassword: "BaruAman2026!"}); err != nil {
		t.Fatalf("reset password lokal gagal: %v", err)
	}
	updated := store.users[1]
	if updated.PasswordHash == nil || bcrypt.CompareHashAndPassword([]byte(*updated.PasswordHash), []byte("BaruAman2026!")) != nil {
		t.Fatalf("password baru tidak tersimpan sebagai hash bcrypt")
	}
	if !updated.MustChangePassword {
		t.Fatalf("reset password oleh admin wajib menyetel must_change_password=true")
	}
	if updated.TokenVersion != 2 {
		t.Fatalf("reset password wajib menaikkan token_version menjadi 2, didapat %d", updated.TokenVersion)
	}
}
