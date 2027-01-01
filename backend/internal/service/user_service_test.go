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
	}
	now := time.Now().UTC()
	rec := repository.UserRecord{
		ID:           f.nextID,
		Username:     in.Username,
		PasswordHash: in.PasswordHash,
		FullName:     in.FullName,
		Email:        in.Email,
		Role:         in.Role,
		OPDName:      in.OPDName,
		IsActive:     in.IsActive,
		CreatedAt:    now,
		UpdatedAt:    now,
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

func TestUserService_CreateLocal(t *testing.T) {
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
	if localUser.Email != nil {
		t.Fatalf("email kosong harus dinormalisasi ke nil, didapat %q", *localUser.Email)
	}
	if localUser.PasswordHash == nil || bcrypt.CompareHashAndPassword([]byte(*localUser.PasswordHash), []byte("PasswordAman2026!")) != nil {
		t.Fatalf("hash bcrypt tidak valid")
	}

	// 2. Email dinormalisasi ke lowercase.
	csirtUser, err := svc.Create(context.Background(), CreateUserPayload{
		Username: "csirt_analis",
		FullName: "Analis CSIRT",
		Email:    rawStrPtr("CSIRT@bekasikab.go.id"),
		Role:     auth.RoleTimCSIRT,
		Password: "PasswordAman2026!",
	})
	if err != nil {
		t.Fatalf("Create CSIRT gagal: %v", err)
	}
	if csirtUser.Email == nil || *csirtUser.Email != "csirt@bekasikab.go.id" {
		t.Fatalf("email tidak dinormalisasi ke lowercase: %v", csirtUser.Email)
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
		PasswordHash: &hash, IsActive: true,
	}
	admin2 := repository.UserRecord{
		ID: 2, Username: "admin2", FullName: "Admin Dua", Role: auth.RoleAdminKominfo,
		PasswordHash: &hash, IsActive: true,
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

func TestUserService_ResetPasswordLocal(t *testing.T) {
	hash := "$2a$10$dummyhash"
	store := newFakeUserStore(
		repository.UserRecord{ID: 1, Username: "lokal", FullName: "Lokal", Role: auth.RoleTimCSIRT, PasswordHash: &hash, IsActive: true, TokenVersion: 1},
	)
	svc := NewUserService(store)
	svc.SetBcryptCost(bcrypt.MinCost)

	if err := svc.ResetPassword(context.Background(), 1, ResetPasswordPayload{NewPassword: "Short123!aA"}); !errors.Is(err, ErrValidation) {
		t.Fatalf("password < 12 char harus ErrValidation, didapat %v", err)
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

func TestUserService_EmailDomainValidation(t *testing.T) {
	store := newFakeUserStore()
	svc := NewUserService(store)
	svc.SetBcryptCost(bcrypt.MinCost)

	validCases := []struct {
		name      string
		username  string
		email     string
		wantEmail string
	}{
		{
			name:      "domain bekasikab.go.id",
			username:  "user_bekasi",
			email:     "pegawai@bekasikab.go.id",
			wantEmail: "pegawai@bekasikab.go.id",
		},
		{
			name:      "domain gmail.com",
			username:  "user_gmail",
			email:     "pegawai@gmail.com",
			wantEmail: "pegawai@gmail.com",
		},
		{
			name:      "domain huruf kapital bekasikab",
			username:  "user_upper",
			email:     "  Admin.Dinas@BEKASIKAB.GO.ID  ",
			wantEmail: "admin.dinas@bekasikab.go.id",
		},
	}

	for _, tc := range validCases {
		t.Run("create_"+tc.name, func(t *testing.T) {
			rec, err := svc.Create(context.Background(), CreateUserPayload{
				Username: tc.username,
				FullName: "Pengguna Valid",
				Email:    rawStrPtr(tc.email),
				Role:     auth.RoleTimCSIRT,
				Password: "PasswordAman2026!",
			})
			if err != nil {
				t.Fatalf("Create dengan email %q seharusnya berhasil, didapat: %v", tc.email, err)
			}
			if rec.Email == nil || *rec.Email != tc.wantEmail {
				t.Fatalf("email = %v, ingin %q", rec.Email, tc.wantEmail)
			}
		})
	}

	invalidEmails := []string{
		"user@yahoo.com",
		"user@example.com",
		"user@fakegmail.com",
		"user@sub.bekasikab.go.id",
		"user@bekasikab.go.id.evil.com",
	}

	actor := auth.Identity{UserID: 99, Username: "admin", Role: auth.RoleAdminKominfo}
	targetID := int64(1)

	for _, email := range invalidEmails {
		t.Run("create_reject_"+email, func(t *testing.T) {
			_, err := svc.Create(context.Background(), CreateUserPayload{
				Username: "user_tolak",
				FullName: "Pengguna Ditolak",
				Email:    rawStrPtr(email),
				Role:     auth.RoleTimCSIRT,
				Password: "PasswordAman2026!",
			})
			if !errors.Is(err, ErrValidation) {
				t.Fatalf("Create dengan email %q harus ErrValidation, didapat: %v", email, err)
			}
			if !strings.Contains(err.Error(), "@bekasikab.go.id atau @gmail.com") {
				t.Fatalf("pesan error email tidak jelas: %v", err)
			}
		})

		t.Run("update_reject_"+email, func(t *testing.T) {
			_, err := svc.Update(context.Background(), actor, targetID, UpdateUserPayload{
				FullName: "Pengguna Valid",
				Email:    rawStrPtr(email),
				Role:     auth.RoleTimCSIRT,
			})
			if !errors.Is(err, ErrValidation) {
				t.Fatalf("Update dengan email %q harus ErrValidation, didapat: %v", email, err)
			}
		})
	}
}

func TestUserService_UpdateNoOp(t *testing.T) {
	hash := "$2a$10$dummyhash"
	email := "admin@bekasikab.go.id"
	opd := "Diskominfosantik Kabupaten Bekasi"
	admin := repository.UserRecord{
		ID:           1,
		Username:     "admin",
		FullName:     "Administrator Diskominfosantik",
		Email:        &email,
		Role:         auth.RoleAdminKominfo,
		OPDName:      &opd,
		PasswordHash: &hash,
		IsActive:     true,
		TokenVersion: 1,
	}
	store := newFakeUserStore(admin)
	svc := NewUserService(store)
	actor := auth.Identity{UserID: 1, Username: "admin", Role: auth.RoleAdminKominfo}

	updated, err := svc.Update(context.Background(), actor, 1, UpdateUserPayload{
		FullName: admin.FullName,
		Email:    rawStrPtr(email),
		Role:     admin.Role,
		OPDName:  rawStrPtr(opd),
	})
	if err != nil {
		t.Fatalf("no-op update profil admin gagal: %v", err)
	}
	if updated.FullName != admin.FullName || updated.Role != admin.Role {
		t.Fatalf("data profil berubah tidak terduga: %+v", updated)
	}
	if updated.Email == nil || *updated.Email != email {
		t.Fatalf("email profil berubah tidak terduga: %v", updated.Email)
	}
	if updated.OPDName == nil || *updated.OPDName != opd {
		t.Fatalf("opd_name profil berubah tidak terduga: %v", updated.OPDName)
	}
	if updated.TokenVersion != 1 {
		t.Fatalf("no-op update tidak boleh menaikkan token_version, didapat %d", updated.TokenVersion)
	}
}
