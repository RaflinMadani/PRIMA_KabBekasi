package repository

import (
	"context"
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrUserNotFound dikembalikan bila baris user tidak ditemukan.
var ErrUserNotFound = errors.New("user tidak ditemukan")

// UserRecord merepresentasikan satu baris tabel users.
type UserRecord struct {
	ID           int64      `json:"id"`
	Username     string     `json:"username"`
	PasswordHash string     `json:"-"`
	FullName     string     `json:"full_name"`
	Role         string     `json:"role"`
	OPDName      *string    `json:"opd_name"`
	IsActive     bool       `json:"is_active"`
	LastLoginAt  *time.Time `json:"last_login_at"`
	CreatedAt    time.Time  `json:"created_at"`
	UpdatedAt    time.Time  `json:"updated_at"`
}

// UserRepository menangani akses data untuk tabel users.
type UserRepository struct {
	pool *pgxpool.Pool
}

// NewUserRepository membuat UserRepository.
func NewUserRepository(pool *pgxpool.Pool) *UserRepository {
	return &UserRepository{pool: pool}
}

// FindByUsername mencari user berdasarkan username (case-insensitive).
func (r *UserRepository) FindByUsername(ctx context.Context, username string) (UserRecord, error) {
	const q = `
		SELECT id, username, password_hash, full_name, role, opd_name, is_active, last_login_at, created_at, updated_at
		FROM users
		WHERE lower(username) = lower($1)
		LIMIT 1`

	var u UserRecord
	err := r.pool.QueryRow(ctx, q, username).Scan(
		&u.ID, &u.Username, &u.PasswordHash, &u.FullName, &u.Role,
		&u.OPDName, &u.IsActive, &u.LastLoginAt, &u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UserRecord{}, ErrUserNotFound
		}
		return UserRecord{}, err
	}
	return u, nil
}

// FindByID mencari user berdasarkan primary key id.
func (r *UserRepository) FindByID(ctx context.Context, id int64) (UserRecord, error) {
	const q = `
		SELECT id, username, password_hash, full_name, role, opd_name, is_active, last_login_at, created_at, updated_at
		FROM users
		WHERE id = $1
		LIMIT 1`

	var u UserRecord
	err := r.pool.QueryRow(ctx, q, id).Scan(
		&u.ID, &u.Username, &u.PasswordHash, &u.FullName, &u.Role,
		&u.OPDName, &u.IsActive, &u.LastLoginAt, &u.CreatedAt, &u.UpdatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return UserRecord{}, ErrUserNotFound
		}
		return UserRecord{}, err
	}
	return u, nil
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

// EnsureUser membuat akun pengguna secara idempoten (cek username case-insensitive) tanpa menimpa akun eksisting.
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
		INSERT INTO users (username, password_hash, full_name, role, opd_name, is_active)
		VALUES ($1, $2, $3, $4, $5, TRUE)
		RETURNING id`

	var id int64
	if err := r.pool.QueryRow(ctx, q, username, passwordHash, fullName, role, opdPtr).Scan(&id); err != nil {
		return 0, false, err
	}
	return id, true, nil
}
