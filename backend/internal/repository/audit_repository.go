package repository

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

// Konstanta status event audit_logs.
const (
	AuditStatusSuccess = "success"
	AuditStatusFailure = "failure"
)

// AuditLogRecord merepresentasikan satu baris pada tabel append-only audit_logs.
type AuditLogRecord struct {
	ID            int64          `json:"id"`
	ActorUserID   *int64         `json:"actor_user_id"`
	ActorUsername *string        `json:"actor_username"`
	Action        string         `json:"action"`
	TargetType    *string        `json:"target_type"`
	TargetID      *string        `json:"target_id"`
	IPAddress     *string        `json:"ip_address"`
	UserAgent     *string        `json:"user_agent"`
	Status        string         `json:"status"`
	Summary       string         `json:"summary"`
	Metadata      map[string]any `json:"metadata"`
	CreatedAt     time.Time      `json:"created_at"`
}

// AuditLogInput adalah payload penulisan satu event ke tabel append-only audit_logs.
type AuditLogInput struct {
	ActorUserID   *int64
	ActorUsername string
	Action        string
	TargetType    string
	TargetID      string
	IPAddress     string
	UserAgent     string
	Status        string
	Summary       string
	Metadata      map[string]any
}

// AuditLogFilter menyimpan filter query GET /api/v1/audit-logs khusus admin_kominfo.
type AuditLogFilter struct {
	Action        string
	Status        string
	ActorUsername string
	TargetType    string
	Page          int
	PerPage       int
}

// AuditRepository menyediakan operasi append-only (INSERT & SELECT) untuk tabel audit_logs.
type AuditRepository struct {
	pool *pgxpool.Pool
}

// NewAuditRepository membuat AuditRepository.
func NewAuditRepository(pool *pgxpool.Pool) *AuditRepository {
	return &AuditRepository{pool: pool}
}

// Record menambahkan satu baris audit log secara append-only.
func (r *AuditRepository) Record(ctx context.Context, in AuditLogInput) error {
	if r == nil || r.pool == nil {
		return nil
	}

	status := strings.ToLower(strings.TrimSpace(in.Status))
	if status != AuditStatusSuccess && status != AuditStatusFailure {
		status = AuditStatusFailure
	}

	meta := in.Metadata
	if meta == nil {
		meta = map[string]any{}
	}
	metaJSON, err := json.Marshal(meta)
	if err != nil {
		metaJSON = []byte("{}")
	}

	const q = `
		INSERT INTO audit_logs (
			actor_user_id, actor_username, action, target_type, target_id,
			ip_address, user_agent, status, summary, metadata
		)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`

	_, err = r.pool.Exec(
		ctx, q,
		in.ActorUserID,
		auditTruncPtr(in.ActorUsername, 80),
		auditTrunc(in.Action, 50),
		auditTruncPtr(in.TargetType, 40),
		auditTruncPtr(in.TargetID, 64),
		auditTruncPtr(in.IPAddress, 64),
		auditTruncPtr(in.UserAgent, 300),
		status,
		strings.TrimSpace(in.Summary),
		string(metaJSON),
	)
	return err
}

// List mengembalikan daftar audit_logs terpaginasi (terbaru terlebih dahulu) khusus admin_kominfo.
func (r *AuditRepository) List(ctx context.Context, filter AuditLogFilter) ([]AuditLogRecord, int, error) {
	where := make([]string, 0, 4)
	args := make([]any, 0, 6)

	if action := strings.TrimSpace(filter.Action); action != "" {
		args = append(args, action)
		where = append(where, fmt.Sprintf("action = $%d", len(args)))
	}
	if status := strings.ToLower(strings.TrimSpace(filter.Status)); status != "" {
		args = append(args, status)
		where = append(where, fmt.Sprintf("status = $%d", len(args)))
	}
	if actor := strings.TrimSpace(filter.ActorUsername); actor != "" {
		args = append(args, strings.ToLower(actor))
		where = append(where, fmt.Sprintf("lower(COALESCE(actor_username, '')) = $%d", len(args)))
	}
	if targetType := strings.TrimSpace(filter.TargetType); targetType != "" {
		args = append(args, targetType)
		where = append(where, fmt.Sprintf("target_type = $%d", len(args)))
	}

	clause := ""
	if len(where) > 0 {
		clause = "WHERE " + strings.Join(where, " AND ")
	}

	var total int
	if err := r.pool.QueryRow(ctx, "SELECT COUNT(*) FROM audit_logs "+clause, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	perPage := filter.PerPage
	if perPage < 1 || perPage > 100 {
		perPage = 25
	}
	offset := (page - 1) * perPage
	args = append(args, perPage, offset)

	q := fmt.Sprintf(`
		SELECT id, actor_user_id, actor_username, action, target_type, target_id,
		       ip_address, user_agent, status, summary, metadata, created_at
		FROM audit_logs
		%s
		ORDER BY created_at DESC, id DESC
		LIMIT $%d OFFSET $%d`, clause, len(args)-1, len(args))

	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	items := make([]AuditLogRecord, 0)
	for rows.Next() {
		var rec AuditLogRecord
		var rawMeta []byte
		if err := rows.Scan(
			&rec.ID, &rec.ActorUserID, &rec.ActorUsername, &rec.Action,
			&rec.TargetType, &rec.TargetID, &rec.IPAddress, &rec.UserAgent,
			&rec.Status, &rec.Summary, &rawMeta, &rec.CreatedAt,
		); err != nil {
			return nil, 0, err
		}
		meta := make(map[string]any)
		if len(rawMeta) > 0 {
			_ = json.Unmarshal(rawMeta, &meta)
		}
		rec.Metadata = meta
		items = append(items, rec)
	}
	if err := rows.Err(); err != nil {
		return nil, 0, err
	}
	return items, total, nil
}

func auditTrunc(raw string, maxRunes int) string {
	s := strings.TrimSpace(raw)
	runes := []rune(s)
	if len(runes) > maxRunes {
		return string(runes[:maxRunes])
	}
	return s
}

func auditTruncPtr(raw string, maxRunes int) *string {
	s := auditTrunc(raw, maxRunes)
	if s == "" {
		return nil
	}
	return &s
}
