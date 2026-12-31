package service

import (
	"context"
	"errors"
	"fmt"
	"math"
	"net/mail"
	"regexp"
	"strings"
	"unicode/utf8"

	"golang.org/x/crypto/bcrypt"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/repository"
)

var (
	// ErrUserConflict dikembalikan bila username, email, atau external_subject_id sudah terdaftar.
	ErrUserConflict = errors.New("konflik data pengguna")

	validUsernameRegex = regexp.MustCompile(`^[a-z0-9_.]{3,50}$`)
)

// UserManagementStore adalah kontrak repository yang dibutuhkan UserService.
type UserManagementStore interface {
	List(ctx context.Context, filter repository.UserFilter) ([]repository.UserRecord, int, repository.UserSummary, error)
	FindByID(ctx context.Context, id int64) (repository.UserRecord, error)
	CountActiveAdmins(ctx context.Context) (int, error)
	Create(ctx context.Context, in repository.CreateUserInput) (repository.UserRecord, error)
	Update(ctx context.Context, id int64, in repository.UpdateUserInput) (repository.UserRecord, error)
	UpdateStatus(ctx context.Context, id int64, isActive bool) (repository.UserRecord, error)
	UpdatePasswordHash(ctx context.Context, id int64, passwordHash string, mustChangePassword bool) error
}

// UserListMeta menggabungkan metadata pagination dengan ringkasan akun pengguna.
type UserListMeta struct {
	PaginationMeta
	Summary repository.UserSummary `json:"summary"`
}

// UserListResult adalah hasil daftar user terpaginasi.
type UserListResult struct {
	Items []repository.UserRecord
	Meta  UserListMeta
}

// CreateUserPayload adalah payload POST /api/v1/users.
type CreateUserPayload struct {
	Username          string  `json:"username"`
	FullName          string  `json:"full_name"`
	Email             *string `json:"email"`
	Role              string  `json:"role"`
	OPDName           *string `json:"opd_name"`
	AuthProvider      string  `json:"auth_provider"`
	Password          string  `json:"password"`
	ExternalSubjectID *string `json:"external_subject_id"`
}

// UpdateUserPayload adalah payload PUT /api/v1/users/{id}.
// Status aktif (is_active) sengaja dipisahkan ke PATCH /api/v1/users/{id}/status.
type UpdateUserPayload struct {
	FullName string  `json:"full_name"`
	Email    *string `json:"email"`
	Role     string  `json:"role"`
	OPDName  *string `json:"opd_name"`
}

// UpdateUserStatusPayload adalah payload PATCH /api/v1/users/{id}/status.
type UpdateUserStatusPayload struct {
	IsActive *bool `json:"is_active"`
}

// ResetPasswordPayload adalah payload POST /api/v1/users/{id}/reset-password.
type ResetPasswordPayload struct {
	NewPassword string `json:"new_password"`
}

// UserService mengelola operasi CRUD, soft-disable, anti-lockout, dan reset password akun pengguna.
type UserService struct {
	store      UserManagementStore
	bcryptCost int
}

// NewUserService membuat UserService dengan bcrypt cost standar produksi (DefaultBcryptCost=12).
func NewUserService(store UserManagementStore) *UserService {
	return &UserService{
		store:      store,
		bcryptCost: DefaultBcryptCost,
	}
}

// SetBcryptCost mengatur cost bcrypt (berguna untuk mempercepat unit test).
func (s *UserService) SetBcryptCost(cost int) {
	if cost >= bcrypt.MinCost && cost <= bcrypt.MaxCost {
		s.bcryptCost = cost
	}
}

// List mengembalikan daftar pengguna terpaginasi beserta ringkasan global.
func (s *UserService) List(ctx context.Context, filter repository.UserFilter) (UserListResult, error) {
	role := strings.TrimSpace(filter.Role)
	if role != "" && !isValidUserRole(role) {
		return UserListResult{}, fmt.Errorf("%w: filter role tidak valid", ErrValidation)
	}
	provider := strings.ToLower(strings.TrimSpace(filter.AuthProvider))
	if provider != "" && provider != auth.AuthProviderLocal && provider != auth.AuthProviderSSO {
		return UserListResult{}, fmt.Errorf("%w: filter auth_provider harus 'local' atau 'sso'", ErrValidation)
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	perPage := filter.PerPage
	if perPage < 1 {
		perPage = 20
	}
	if perPage > 100 {
		perPage = 100
	}

	normalized := repository.UserFilter{
		Search:       strings.TrimSpace(filter.Search),
		Role:         role,
		OPDName:      strings.TrimSpace(filter.OPDName),
		IsActive:     filter.IsActive,
		AuthProvider: provider,
		Page:         page,
		PerPage:      perPage,
	}

	items, total, summary, err := s.store.List(ctx, normalized)
	if err != nil {
		return UserListResult{}, fmt.Errorf("mengambil daftar pengguna: %w", err)
	}

	totalPages := 1
	if total > 0 {
		totalPages = int(math.Ceil(float64(total) / float64(perPage)))
	}

	return UserListResult{
		Items: items,
		Meta: UserListMeta{
			PaginationMeta: PaginationMeta{
				Page:       page,
				PerPage:    perPage,
				Total:      total,
				TotalPages: totalPages,
			},
			Summary: summary,
		},
	}, nil
}

// Create menambahkan akun pengguna baru (lokal maupun SSO).
func (s *UserService) Create(ctx context.Context, payload CreateUserPayload) (repository.UserRecord, error) {
	username := strings.ToLower(strings.TrimSpace(payload.Username))
	if !validUsernameRegex.MatchString(username) {
		return repository.UserRecord{}, fmt.Errorf("%w: username wajib 3-50 karakter (huruf kecil, angka, titik, atau garis bawah)", ErrValidation)
	}

	fullName, err := validateFullName(payload.FullName)
	if err != nil {
		return repository.UserRecord{}, err
	}

	emailPtr, err := normalizeAndValidateEmail(payload.Email)
	if err != nil {
		return repository.UserRecord{}, err
	}

	role := strings.TrimSpace(payload.Role)
	if !isValidUserRole(role) {
		return repository.UserRecord{}, fmt.Errorf("%w: peran pengguna tidak valid", ErrValidation)
	}

	opdPtr, err := normalizeAndValidateOPD(role, payload.OPDName)
	if err != nil {
		return repository.UserRecord{}, err
	}

	provider := strings.ToLower(strings.TrimSpace(payload.AuthProvider))
	if provider == "" {
		provider = auth.AuthProviderLocal
	}
	if provider != auth.AuthProviderLocal && provider != auth.AuthProviderSSO {
		return repository.UserRecord{}, fmt.Errorf("%w: auth_provider harus 'local' atau 'sso'", ErrValidation)
	}

	var passwordHashPtr *string
	var extSubPtr *string

	if provider == auth.AuthProviderLocal {
		if err := ValidatePassword(payload.Password, username); err != nil {
			return repository.UserRecord{}, err
		}
		hashed, hashErr := bcrypt.GenerateFromPassword([]byte(payload.Password), s.bcryptCost)
		if hashErr != nil {
			return repository.UserRecord{}, fmt.Errorf("membuat hash password: %w", hashErr)
		}
		hashStr := string(hashed)
		passwordHashPtr = &hashStr
	} else {
		extSub := ""
		if payload.ExternalSubjectID != nil {
			extSub = strings.TrimSpace(*payload.ExternalSubjectID)
		}
		if extSub == "" {
			return repository.UserRecord{}, fmt.Errorf("%w: external_subject_id wajib diisi untuk akun SSO", ErrValidation)
		}
		if utf8.RuneCountInString(extSub) > 255 {
			return repository.UserRecord{}, fmt.Errorf("%w: external_subject_id maksimal 255 karakter", ErrValidation)
		}
		extSubPtr = &extSub
	}

	rec, err := s.store.Create(ctx, repository.CreateUserInput{
		Username:          username,
		PasswordHash:      passwordHashPtr,
		FullName:          fullName,
		Email:             emailPtr,
		Role:              role,
		OPDName:           opdPtr,
		AuthProvider:      provider,
		ExternalSubjectID: extSubPtr,
		IsActive:          true,
	})
	if err != nil {
		return repository.UserRecord{}, mapUserWriteError(err)
	}
	return rec, nil
}

// Update memperbarui profil, email, role, dan OPD user dengan guard anti-lockout.
func (s *UserService) Update(ctx context.Context, actor auth.Identity, targetID int64, payload UpdateUserPayload) (repository.UserRecord, error) {
	target, err := s.store.FindByID(ctx, targetID)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return repository.UserRecord{}, repository.ErrUserNotFound
		}
		return repository.UserRecord{}, fmt.Errorf("mengambil data pengguna: %w", err)
	}

	fullName, err := validateFullName(payload.FullName)
	if err != nil {
		return repository.UserRecord{}, err
	}

	emailPtr, err := normalizeAndValidateEmail(payload.Email)
	if err != nil {
		return repository.UserRecord{}, err
	}

	role := strings.TrimSpace(payload.Role)
	if !isValidUserRole(role) {
		return repository.UserRecord{}, fmt.Errorf("%w: peran pengguna tidak valid", ErrValidation)
	}

	opdPtr, err := normalizeAndValidateOPD(role, payload.OPDName)
	if err != nil {
		return repository.UserRecord{}, err
	}

	// Guard anti-lockout: admin tidak boleh menurunkan peran dirinya sendiri.
	if actor.UserID == target.ID && role != auth.RoleAdminKominfo {
		return repository.UserRecord{}, fmt.Errorf("%w: Anda tidak dapat menurunkan peran akun Anda sendiri", ErrValidation)
	}

	// Guard anti-lockout: tidak boleh menurunkan peran admin_kominfo aktif terakhir.
	if target.Role == auth.RoleAdminKominfo && target.IsActive && role != auth.RoleAdminKominfo {
		activeAdmins, countErr := s.store.CountActiveAdmins(ctx)
		if countErr != nil {
			return repository.UserRecord{}, fmt.Errorf("menghitung admin aktif: %w", countErr)
		}
		if activeAdmins <= 1 {
			return repository.UserRecord{}, fmt.Errorf("%w: tidak dapat menurunkan peran admin aktif terakhir", ErrValidation)
		}
	}

	rec, err := s.store.Update(ctx, targetID, repository.UpdateUserInput{
		FullName: fullName,
		Email:    emailPtr,
		Role:     role,
		OPDName:  opdPtr,
	})
	if err != nil {
		return repository.UserRecord{}, mapUserWriteError(err)
	}
	return rec, nil
}

// UpdateStatus mengubah status aktif (soft-disable / aktivasi kembali) dengan guard anti-lockout.
func (s *UserService) UpdateStatus(ctx context.Context, actor auth.Identity, targetID int64, payload UpdateUserStatusPayload) (repository.UserRecord, error) {
	if payload.IsActive == nil {
		return repository.UserRecord{}, fmt.Errorf("%w: field is_active wajib diisi", ErrValidation)
	}
	isActive := *payload.IsActive

	target, err := s.store.FindByID(ctx, targetID)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return repository.UserRecord{}, repository.ErrUserNotFound
		}
		return repository.UserRecord{}, fmt.Errorf("mengambil data pengguna: %w", err)
	}

	if actor.UserID == target.ID && !isActive {
		return repository.UserRecord{}, fmt.Errorf("%w: Anda tidak dapat menonaktifkan akun Anda sendiri", ErrValidation)
	}

	if target.Role == auth.RoleAdminKominfo && target.IsActive && !isActive {
		activeAdmins, countErr := s.store.CountActiveAdmins(ctx)
		if countErr != nil {
			return repository.UserRecord{}, fmt.Errorf("menghitung admin aktif: %w", countErr)
		}
		if activeAdmins <= 1 {
			return repository.UserRecord{}, fmt.Errorf("%w: tidak dapat menonaktifkan akun admin aktif terakhir", ErrValidation)
		}
	}

	rec, err := s.store.UpdateStatus(ctx, targetID, isActive)
	if err != nil {
		return repository.UserRecord{}, fmt.Errorf("memperbarui status pengguna: %w", err)
	}
	return rec, nil
}

// ResetPassword mengatur ulang kata sandi akun lokal (ditolak untuk akun SSO).
func (s *UserService) ResetPassword(ctx context.Context, targetID int64, payload ResetPasswordPayload) error {
	target, err := s.store.FindByID(ctx, targetID)
	if err != nil {
		if errors.Is(err, repository.ErrUserNotFound) {
			return repository.ErrUserNotFound
		}
		return fmt.Errorf("mengambil data pengguna: %w", err)
	}

	if target.AuthProvider != auth.AuthProviderLocal {
		return fmt.Errorf("%w: reset password lokal tidak tersedia untuk akun SSO", ErrValidation)
	}

	if err := ValidatePassword(payload.NewPassword, target.Username); err != nil {
		return err
	}

	hashed, err := bcrypt.GenerateFromPassword([]byte(payload.NewPassword), s.bcryptCost)
	if err != nil {
		return fmt.Errorf("membuat hash password: %w", err)
	}

	// Reset password oleh admin menandai must_change_password=true dan mencabut sesi lama.
	if err := s.store.UpdatePasswordHash(ctx, targetID, string(hashed), true); err != nil {
		return fmt.Errorf("memperbarui password pengguna: %w", err)
	}
	return nil
}

func isValidUserRole(role string) bool {
	return role == auth.RoleAdminKominfo || role == auth.RoleTimCSIRT || role == auth.RoleOperatorOPD
}

func validateFullName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" {
		return "", fmt.Errorf("%w: nama lengkap wajib diisi", ErrValidation)
	}
	if utf8.RuneCountInString(name) > 120 {
		return "", fmt.Errorf("%w: nama lengkap maksimal 120 karakter", ErrValidation)
	}
	return name, nil
}

func normalizeAndValidateEmail(raw *string) (*string, error) {
	if raw == nil {
		return nil, nil
	}
	trimmed := strings.ToLower(strings.TrimSpace(*raw))
	if trimmed == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(trimmed) > 160 {
		return nil, fmt.Errorf("%w: email maksimal 160 karakter", ErrValidation)
	}
	if strings.ContainsAny(trimmed, " \t\r\n") {
		return nil, fmt.Errorf("%w: format email tidak valid", ErrValidation)
	}
	addr, err := mail.ParseAddress(trimmed)
	if err != nil || addr.Address != trimmed || !strings.Contains(trimmed, "@") {
		return nil, fmt.Errorf("%w: format email tidak valid", ErrValidation)
	}
	parts := strings.Split(trimmed, "@")
	if len(parts) != 2 || !strings.Contains(parts[1], ".") {
		return nil, fmt.Errorf("%w: format email tidak valid", ErrValidation)
	}
	return &trimmed, nil
}

func normalizeAndValidateOPD(role string, raw *string) (*string, error) {
	opd := ""
	if raw != nil {
		opd = strings.TrimSpace(*raw)
	}
	if role == auth.RoleOperatorOPD && opd == "" {
		return nil, fmt.Errorf("%w: nama OPD wajib diisi untuk peran Operator OPD", ErrValidation)
	}
	if opd == "" {
		return nil, nil
	}
	if utf8.RuneCountInString(opd) > 160 {
		return nil, fmt.Errorf("%w: nama OPD maksimal 160 karakter", ErrValidation)
	}
	return &opd, nil
}

func mapUserWriteError(err error) error {
	switch {
	case errors.Is(err, repository.ErrUsernameExists):
		return fmt.Errorf("%w: username sudah digunakan akun lain", ErrUserConflict)
	case errors.Is(err, repository.ErrEmailExists):
		return fmt.Errorf("%w: email sudah digunakan akun lain", ErrUserConflict)
	case errors.Is(err, repository.ErrExternalSubjectExists):
		return fmt.Errorf("%w: external_subject_id SSO sudah terdaftar pada akun lain", ErrUserConflict)
	default:
		return err
	}
}
