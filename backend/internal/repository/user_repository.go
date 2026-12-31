package repository

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/sync/errgroup"
)

var (
	// ErrUserNotFound dikembalikan bila baris user tidak ditemukan.
	ErrUserNotFound = errors.New("user tidak ditemukan")
	// ErrUsernameExists dikembalikan bila username sudah digunakan akun lain.
	ErrUsernameExists = errors.New("username sudah digunakan")
	// ErrEmailExists dikembalikan bila email sudah digunakan akun lain.
	ErrEmailExists = errors.New("email sudah digunakan")
	// ErrExternalSubjectExists dikembalikan bila external_subject_id SSO sudah terdaftar.
	ErrExternalSubjectExists = errors.New("external_subject_id sudah digunakan")
)

// UserRecord merepresentasikan satu baris tabel users.
type UserRecord struct {
	ID                int64      `json:"id"`
	Username          string     `json:"username"`
	PasswordHash      *string    `json:"-"`
	FullName          string     `json:"full_name"`
	Email             *string    `json:"email"`
	Role              string     `json:"role"`
	OPDName           *string    `json:"opd_name"`
	AuthProvider      string     `json:"auth_provider"`
	ExternalSubjectID *string    `json:"external_subject_id"`
	IsActive           bool       `json:"is_active"`
	TokenVersion       int        `json:"-"`
	MustChangePassword bool       `json:"must_change_password"`
	LastLoginAt        *time.Time `json:"last_login_at"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// UserFilter menyimpan parameter filter dan pagination untuk manajemen user.
type UserFilter struct {
	Search       string
	Role         string
	OPDName      string
	IsActive     *bool
	AuthProvider string
	Page         int
	PerPage      int
}

// UserSummary merangkum agregasi akun pengguna pada halaman Manajemen User.
type UserSummary struct {
	Total         int `json:"total"`
	Active        int `json:"active"`
	Inactive      int `json:"inactive"`
	AdminCount    int `json:"admin_count"`
	CSIRTCount    int `json:"csirt_count"`
	OperatorCount int `json:"operator_count"`
	SSOCount      int `json:"sso_count"`
}

// CreateUserInput menyimpan nilai kolom saat pembuatan akun baru.
type CreateUserInput struct {
	Username          string
	PasswordHash      *string
	FullName          string
	Email             *string
	Role              string
	OPDName           *string
	AuthProvider      string
	ExternalSubjectID *string
	IsActive          bool
}

// UpdateUserInput menyimpan nilai profil yang diperbarui melalui PUT /api/v1/users/{id}.
// Status aktif (is_active) sengaja dipisahkan ke UpdateStatus (PATCH /api/v1/users/{id}/status).
type UpdateUserInput struct {
	FullName string
	Email    *string
	Role     string
	OPDName  *string
}

// UserRepository menangani akses data untuk tabel users.
type UserRepository struct {
	pool *pgxpool.Pool
}

// NewUserRepository membuat UserRepository.
func NewUserRepository(pool *pgxpool.Pool) *UserRepository {
	return &UserRepository{pool: pool}
}

const userSelectColumns = `
	id, username, password_hash, full_name, email, role, opd_name,
	auth_provider, external_subject_id, is_active, token_version, must_change_password, last_login_at, created_at, updated_at`

func scanUserRecord(row pgx.Row) (UserRecord, error) {
	var u UserRecord
	err := row.Scan(
		&u.ID, &u.Username, &u.PasswordHash, &u.FullName, &u.Email, &u.Role,
		&u.OPDName, &u.AuthProvider, &u.ExternalSubjectID, &u.IsActive, &u.TokenVersion,
		&u.MustChangePassword, &u.LastLoginAt, &u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UserRecord{}, ErrUserNotFound
		}
		return UserRecord{}, err
	}
	return u, nil
}

func mapUserUniqueViolation(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" {
		switch pgErr.ConstraintName {
		case "uq_users_username":
			return ErrUsernameExists
		case "uq_users_email":
			return ErrEmailExists
		case "uq_users_external_subject":
			return ErrExternalSubjectExists
		}
	}
	return err
}

// FindByUsername mencari user berdasarkan username (case-insensitive).
func (r *UserRepository) FindByUsername(ctx context.Context, username string) (UserRecord, error) {
	const q = `SELECT ` + userSelectColumns + ` FROM users WHERE lower(username) = lower($1) LIMIT 1`
	return scanUserRecord(r.pool.QueryRow(ctx, q, username))
}

// FindByID mencari user berdasarkan primary key id.
func (r *UserRepository) FindByID(ctx context.Context, id int64) (UserRecord, error) {
	const q = `SELECT ` + userSelectColumns + ` FROM users WHERE id = $1 LIMIT 1`
	return scanUserRecord(r.pool.QueryRow(ctx, q, id))
}

// FindByExternalSubject mencari user berdasarkan pasangan (auth_provider, external_subject_id).
func (r *UserRepository) FindByExternalSubject(ctx context.Context, provider, subjectID string) (UserRecord, error) {
	const q = `SELECT ` + userSelectColumns + ` FROM users WHERE auth_provider = $1 AND external_subject_id = $2 LIMIT 1`
	return scanUserRecord(r.pool.QueryRow(ctx, q, provider, subjectID))
}

// UserSessionState adalah subset ringan kolom user untuk validasi live JWT di middleware RequireAuth.
type UserSessionState struct {
	ID                 int64
	Username           string
	Role               string
	OPDName            *string
	IsActive           bool
	TokenVersion       int
	MustChangePassword bool
}

// FindSessionStateByID mengambil status sesi live user berdasarkan primary key id.
func (r *UserRepository) FindSessionStateByID(ctx context.Context, id int64) (UserSessionState, error) {
	const q = `
		SELECT id, username, role, opd_name, is_active, token_version, must_change_password
		FROM users
		WHERE id = $1
		LIMIT 1`
	var st UserSessionState
	err := r.pool.QueryRow(ctx, q, id).Scan(
		&st.ID, &st.Username, &st.Role, &st.OPDName, &st.IsActive, &st.TokenVersion, &st.MustChangePassword,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UserSessionState{}, ErrUserNotFound
		}
		return UserSessionState{}, err
	}
	return st, nil
}

// IncrementTokenVersion menaikkan token_version secara atomik untuk mencabut seluruh JWT lama milik user.
func (r *UserRepository) IncrementTokenVersion(ctx context.Context, id int64) error {
	const q = `UPDATE users SET token_version = token_version + 1 WHERE id = $1`
	tag, err := r.pool.Exec(ctx, q, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrUserNotFound
	}
	return nil
}

// List mengembalikan daftar user terpaginasi beserta total filter dan ringkasan global.
func (r *UserRepository) List(ctx context.Context, filter UserFilter) ([]UserRecord, int, UserSummary, error) {
	whereParts := make([]string, 0, 5)
	args := make([]any, 0, 7)
	argIdx := 1

	if search := strings.TrimSpace(filter.Search); search != "" {
		whereParts = append(whereParts, fmt.Sprintf(
			`(username ILIKE $%d ESCAPE '\' OR full_name ILIKE $%d ESCAPE '\' OR COALESCE(email, '') ILIKE $%d ESCAPE '\' OR COALESCE(opd_name, '') ILIKE $%d ESCAPE '\')`,
			argIdx, argIdx, argIdx, argIdx,
		))
		args = append(args, ilikeContainsPattern(search))
		argIdx++
	}
	if role := strings.TrimSpace(filter.Role); role != "" {
		whereParts = append(whereParts, fmt.Sprintf("role = $%d", argIdx))
		args = append(args, role)
		argIdx++
	}
	if opd := strings.TrimSpace(filter.OPDName); opd != "" {
		whereParts = append(whereParts, fmt.Sprintf("lower(COALESCE(btrim(opd_name), '')) = lower(btrim($%d))", argIdx))
		args = append(args, opd)
		argIdx++
	}
	if filter.IsActive != nil {
		whereParts = append(whereParts, fmt.Sprintf("is_active = $%d", argIdx))
		args = append(args, *filter.IsActive)
		argIdx++
	}
	if provider := strings.TrimSpace(filter.AuthProvider); provider != "" {
		whereParts = append(whereParts, fmt.Sprintf("auth_provider = $%d", argIdx))
		args = append(args, provider)
		argIdx++
	}

	whereSQL := ""
	if len(whereParts) > 0 {
		whereSQL = " WHERE " + strings.Join(whereParts, " AND ")
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	perPage := filter.PerPage
	if perPage < 1 || perPage > 100 {
		perPage = 20
	}
	offset := (page - 1) * perPage

	countQ := "SELECT COUNT(*) FROM users" + whereSQL
	listQ := `SELECT ` + userSelectColumns + ` FROM users` + whereSQL + fmt.Sprintf(`
		ORDER BY
			is_active DESC,
			CASE role
				WHEN 'admin_kominfo' THEN 1
				WHEN 'tim_csirt' THEN 2
				ELSE 3
			END ASC,
			full_name ASC,
			id ASC
		LIMIT $%d OFFSET $%d`, argIdx, argIdx+1)

	countArgs := append([]any(nil), args...)
	listArgs := append(append([]any(nil), args...), perPage, offset)

	var (
		total   int
		summary UserSummary
		items   []UserRecord
	)

	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		return r.pool.QueryRow(gctx, countQ, countArgs...).Scan(&total)
	})
	g.Go(func() error {
		var err error
		summary, err = r.GetSummary(gctx)
		return err
	})
	g.Go(func() error {
		rows, err := r.pool.Query(gctx, listQ, listArgs...)
		if err != nil {
			return err
		}
		defer rows.Close()

		scanned := make([]UserRecord, 0)
		for rows.Next() {
			u, scanErr := scanUserRecord(rows)
			if scanErr != nil {
				return scanErr
			}
			scanned = append(scanned, u)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		items = scanned
		return nil
	})

	if err := g.Wait(); err != nil {
		return nil, 0, UserSummary{}, err
	}
	return items, total, summary, nil
}

// GetSummary mengembalikan agregasi jumlah akun pengguna berdasarkan status, role, dan provider.
func (r *UserRepository) GetSummary(ctx context.Context) (UserSummary, error) {
	const q = `
		SELECT
			COUNT(*) AS total,
			COUNT(*) FILTER (WHERE is_active) AS active,
			COUNT(*) FILTER (WHERE NOT is_active) AS inactive,
			COUNT(*) FILTER (WHERE role = 'admin_kominfo' AND is_active) AS admin_count,
			COUNT(*) FILTER (WHERE role = 'tim_csirt' AND is_active) AS csirt_count,
			COUNT(*) FILTER (WHERE role = 'operator_opd' AND is_active) AS operator_count,
			COUNT(*) FILTER (WHERE auth_provider = 'sso') AS sso_count
		FROM users`

	var s UserSummary
	err := r.pool.QueryRow(ctx, q).Scan(
		&s.Total, &s.Active, &s.Inactive,
		&s.AdminCount, &s.CSIRTCount, &s.OperatorCount, &s.SSOCount,
	)
	return s, err
}

// CountActiveAdmins menghitung jumlah akun admin_kominfo yang berstatus aktif.
func (r *UserRepository) CountActiveAdmins(ctx context.Context) (int, error) {
	const q = `SELECT COUNT(*) FROM users WHERE role = 'admin_kominfo' AND is_active = TRUE`
	var count int
	err := r.pool.QueryRow(ctx, q).Scan(&count)
	return count, err
}

// Create menambahkan akun pengguna baru (lokal maupun SSO).
func (r *UserRepository) Create(ctx context.Context, in CreateUserInput) (UserRecord, error) {
	const q = `
		INSERT INTO users (
			username, password_hash, full_name, email, role, opd_name,
			auth_provider, external_subject_id, is_active
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
		RETURNING ` + userSelectColumns

	u, err := scanUserRecord(r.pool.QueryRow(
		ctx, q,
		in.Username, in.PasswordHash, in.FullName, in.Email, in.Role, in.OPDName,
		in.AuthProvider, in.ExternalSubjectID, in.IsActive,
	))
	if err != nil {
		return UserRecord{}, mapUserUniqueViolation(err)
	}
	return u, nil
}

// Update memperbarui profil, email, role, dan OPD user tanpa mengubah is_active.
// Bila role atau opd_name berubah, token_version dinaikkan secara atomik untuk mencabut sesi lama.
func (r *UserRepository) Update(ctx context.Context, id int64, in UpdateUserInput) (UserRecord, error) {
	const q = `
		UPDATE users
		SET full_name = $2,
		    email = $3,
		    role = $4,
		    opd_name = $5,
		    token_version = CASE
		        WHEN role IS DISTINCT FROM $4 OR opd_name IS DISTINCT FROM $5
		        THEN token_version + 1
		        ELSE token_version
		    END
		WHERE id = $1
		RETURNING ` + userSelectColumns

	u, err := scanUserRecord(r.pool.QueryRow(ctx, q, id, in.FullName, in.Email, in.Role, in.OPDName))
	if err != nil {
		return UserRecord{}, mapUserUniqueViolation(err)
	}
	return u, nil
}

// UpdateStatus memperbarui status aktif (soft-disable / aktivasi ulang) user
// sekaligus menaikkan token_version secara atomik untuk memutus sesi aktif.
func (r *UserRepository) UpdateStatus(ctx context.Context, id int64, isActive bool) (UserRecord, error) {
	const q = `
		UPDATE users
		SET is_active = $2,
		    token_version = token_version + 1
		WHERE id = $1
		RETURNING ` + userSelectColumns

	return scanUserRecord(r.pool.QueryRow(ctx, q, id, isActive))
}

// UpdatePasswordHash memperbarui hash bcrypt, flag must_change_password, dan mencabut seluruh sesi lama.
func (r *UserRepository) UpdatePasswordHash(ctx context.Context, id int64, passwordHash string, mustChangePassword bool) error {
	const q = `
		UPDATE users
		SET password_hash = $2,
		    must_change_password = $3,
		    token_version = token_version + 1
		WHERE id = $1`
	tag, err := r.pool.Exec(ctx, q, id, passwordHash, mustChangePassword)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrUserNotFound
	}
	return nil
}

// UpdateLastLogin mencatat waktu login terakhir pengguna.
func (r *UserRepository) UpdateLastLogin(ctx context.Context, userID int64) error {
	const q = `UPDATE users SET last_login_at = now() WHERE id = $1`
	_, err := r.pool.Exec(ctx, q, userID)
	return err
}

// AssigneeOption adalah ringkasan akun pengguna aktif yang dapat ditugaskan menangani tiket.
type AssigneeOption struct {
	ID       int64   `json:"id"`
	Username string  `json:"username"`
	FullName string  `json:"full_name"`
	Role     string  `json:"role"`
	OPDName  *string `json:"opd_name"`
}

// ListActiveAssignees mengembalikan daftar pengguna aktif untuk pilihan penanggung jawab tiket.
func (r *UserRepository) ListActiveAssignees(ctx context.Context) ([]AssigneeOption, error) {
	const q = `
		SELECT id, username, full_name, role, opd_name
		FROM users
		WHERE is_active = TRUE
		ORDER BY
			CASE role
				WHEN 'admin_kominfo' THEN 1
				WHEN 'tim_csirt' THEN 2
				ELSE 3
			END ASC,
			full_name ASC`

	rows, err := r.pool.Query(ctx, q)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]AssigneeOption, 0)
	for rows.Next() {
		var item AssigneeOption
		if err := rows.Scan(&item.ID, &item.Username, &item.FullName, &item.Role, &item.OPDName); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// EnsureAdmin membuat akun admin awal bila username belum terdaftar.
// Mengembalikan (userID, created, error).
func (r *UserRepository) EnsureAdmin(ctx context.Context, username, passwordHash, fullName string) (int64, bool, error) {
	return r.EnsureUser(ctx, username, passwordHash, fullName, "admin_kominfo", "Diskominfosantik Kabupaten Bekasi")
}

// EnsureUser membuat akun pengguna lokal secara idempoten (cek username case-insensitive) tanpa menimpa akun eksisting.
// Mengembalikan (userID, created, error).
func (r *UserRepository) EnsureUser(ctx context.Context, username, passwordHash, fullName, role, opdName string) (int64, bool, error) {
	existing, err := r.FindByUsername(ctx, username)
	if err == nil {
		return existing.ID, false, nil
	}
	if !errors.Is(err, ErrUserNotFound) {
		return 0, false, err
	}

	var opdPtr *string
	if opdName != "" {
		v := opdName
		opdPtr = &v
	}

	const q = `
		INSERT INTO users (username, password_hash, full_name, role, opd_name, auth_provider, is_active)
		VALUES ($1, $2, $3, $4, $5, 'local', TRUE)
		RETURNING id`

	var id int64
	if err := r.pool.QueryRow(ctx, q, username, passwordHash, fullName, role, opdPtr).Scan(&id); err != nil {
		return 0, false, err
	}
	return id, true, nil
}
