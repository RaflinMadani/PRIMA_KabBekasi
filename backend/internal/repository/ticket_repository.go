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

// ErrTicketNotFound dikembalikan bila tiket dengan ID tertentu tidak ditemukan.
var ErrTicketNotFound = errors.New("tiket tidak ditemukan")

// ErrMsgDuplicateActiveTicket adalah pesan standar HTTP 409 untuk duplikasi tiket aktif.
const ErrMsgDuplicateActiveTicket = "Tiket aktif untuk layanan dan kategori ini sudah ada"

// DuplicateActiveTicketError dikembalikan bila layanan & kategori yang sama sudah memiliki tiket aktif (open / in_progress).
type DuplicateActiveTicketError struct {
	ExistingTicketID     int64
	ExistingTicketCode   string
	ExistingTicketStatus string
}

func (e *DuplicateActiveTicketError) Error() string {
	return ErrMsgDuplicateActiveTicket
}

// IsDuplicateActiveTicketPgError memeriksa apakah error berasal dari pelanggaran
// unique index PostgreSQL (SQLSTATE 23505) pada uq_tickets_active_service_category.
func IsDuplicateActiveTicketPgError(err error) bool {
	var pgErr *pgconn.PgError
	if !errors.As(err, &pgErr) || pgErr.Code != "23505" {
		return false
	}
	return pgErr.ConstraintName == "uq_tickets_active_service_category" ||
		strings.Contains(pgErr.Message, "uq_tickets_active_service_category")
}

// TicketRecord merepresentasikan satu baris tiket lengkap beserta metadata layanan & pelapor/assignee.
type TicketRecord struct {
	ID                int64      `json:"id"`
	TicketCode        string     `json:"ticket_code"`
	ServiceID         int64      `json:"service_id"`
	ServiceName       string     `json:"service_name"`
	ServiceAcronym    *string    `json:"service_acronym"`
	ServiceURL        *string    `json:"service_url"`
	OPDName           string     `json:"opd_name"`
	ServicePICName    *string    `json:"service_pic_name"`
	ServicePICContact *string    `json:"service_pic_contact"`
	HealthCheckID     *int64     `json:"health_check_id"`
	SimilarityPairID  *int64     `json:"similarity_pair_id"`
	HygieneIssueType  *string    `json:"hygiene_issue_type"`
	Source            string     `json:"source"`
	Title             string     `json:"title"`
	Description       string     `json:"description"`
	Category          string     `json:"category"`
	Priority          string     `json:"priority"`
	Status            string     `json:"status"`
	EscalationTarget  string     `json:"escalation_target"`
	EscalatedCSIRT    bool       `json:"escalated_csirt"`
	EscalatedAt       *time.Time `json:"escalated_at"`
	ReporterID        int64      `json:"reporter_id"`
	ReporterName      string     `json:"reporter_name"`
	AssigneeID        *int64     `json:"assignee_id"`
	AssigneeName      *string    `json:"assignee_name"`
	ResolutionNote    *string    `json:"resolution_note"`
	ResolvedAt        *time.Time `json:"resolved_at"`
	ClosedAt          *time.Time `json:"closed_at"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
}

// TicketLogRecord merepresentasikan satu entri audit trail append-only dari tabel ticket_logs.
type TicketLogRecord struct {
	ID            int64     `json:"id"`
	TicketID      int64     `json:"ticket_id"`
	ActorID       int64     `json:"actor_id"`
	ActorName     string    `json:"actor_name"`
	ActorUsername string    `json:"actor_username"`
	ActorRole     string    `json:"actor_role"`
	Action        string    `json:"action"`
	FromStatus    *string   `json:"from_status"`
	ToStatus      *string   `json:"to_status"`
	Note          *string   `json:"note"`
	CreatedAt     time.Time `json:"created_at"`
}

// TicketDetail menggabungkan detail tiket beserta kronologi audit trail ticket_logs.
type TicketDetail struct {
	TicketRecord
	Logs []TicketLogRecord `json:"logs"`
}

// TicketSummary merangkum jumlah tiket sesuai cakupan RBAC pengguna.
type TicketSummary struct {
	Total                int `json:"total"`
	Open                 int `json:"open"`
	InProgress           int `json:"in_progress"`
	Active               int `json:"active"`
	Resolved             int `json:"resolved"`
	Closed               int `json:"closed"`
	EscalatedCSIRTActive int `json:"escalated_csirt_active"`
	EscalatedCSIRTTotal  int `json:"escalated_csirt_total"`
}

// TicketFilter menyimpan parameter filter, pencarian, dan pagination untuk daftar tiket.
type TicketFilter struct {
	Status         string
	Priority       string
	Category       string
	Source         string
	EscalatedCSIRT *bool
	OPDName        string
	ScopedOPD      string
	ServiceID      *int64
	Search         string
	Page           int
	PerPage        int
}

// TicketLogInput adalah satu baris audit trail yang akan ditulis atomik ke ticket_logs.
type TicketLogInput struct {
	ActorID    int64
	Action     string
	FromStatus *string
	ToStatus   *string
	Note       *string
}

// CreateTicketInput menyimpan payload pembuatan tiket beserta entri audit trail awal.
type CreateTicketInput struct {
	ServiceID        int64
	HealthCheckID    *int64
	SimilarityPairID *int64
	HygieneIssueType *string
	Source           string
	Title            string
	Description      string
	Category         string
	Priority         string
	EscalationTarget string
	EscalatedAt      *time.Time
	ReporterID       int64
	AssigneeID       *int64
	Logs             []TicketLogInput
}

// UpdateTicketInput menyimpan pembaruan status/eskalasi/prioritas/assignee beserta log audit.
type UpdateTicketInput struct {
	ID               int64
	Status           string
	Priority         string
	EscalationTarget string
	EscalatedAt      *time.Time
	AssigneeID       *int64
	ResolutionNote   *string
	ResolvedAt       *time.Time
	ClosedAt         *time.Time
	Logs             []TicketLogInput
}

// TicketRepository menangani akses data PostgreSQL untuk tabel tickets & ticket_logs.
type TicketRepository struct {
	pool *pgxpool.Pool
}

// NewTicketRepository membuat TicketRepository.
func NewTicketRepository(pool *pgxpool.Pool) *TicketRepository {
	return &TicketRepository{pool: pool}
}

const ticketSelectBase = `
	SELECT
		t.id,
		t.ticket_code,
		t.service_id,
		s.name,
		s.acronym,
		s.url,
		s.opd_name,
		s.pic_name,
		s.pic_contact,
		t.health_check_id,
		t.similarity_pair_id,
		t.hygiene_issue_type,
		t.source,
		t.title,
		t.description,
		t.category,
		t.priority,
		t.status,
		t.escalation_target,
		t.escalated_at,
		t.reporter_id,
		rep.full_name,
		t.assignee_id,
		asg.full_name,
		t.resolution_note,
		t.resolved_at,
		t.closed_at,
		t.created_at,
		t.updated_at
	FROM tickets t
	JOIN services s ON s.id = t.service_id
	JOIN users rep ON rep.id = t.reporter_id
	LEFT JOIN users asg ON asg.id = t.assignee_id`

func scanTicket(row pgx.Row) (TicketRecord, error) {
	var rec TicketRecord
	err := row.Scan(
		&rec.ID,
		&rec.TicketCode,
		&rec.ServiceID,
		&rec.ServiceName,
		&rec.ServiceAcronym,
		&rec.ServiceURL,
		&rec.OPDName,
		&rec.ServicePICName,
		&rec.ServicePICContact,
		&rec.HealthCheckID,
		&rec.SimilarityPairID,
		&rec.HygieneIssueType,
		&rec.Source,
		&rec.Title,
		&rec.Description,
		&rec.Category,
		&rec.Priority,
		&rec.Status,
		&rec.EscalationTarget,
		&rec.EscalatedAt,
		&rec.ReporterID,
		&rec.ReporterName,
		&rec.AssigneeID,
		&rec.AssigneeName,
		&rec.ResolutionNote,
		&rec.ResolvedAt,
		&rec.ClosedAt,
		&rec.CreatedAt,
		&rec.UpdatedAt,
	)
	rec.EscalatedCSIRT = rec.EscalationTarget == "bekasikab_csirt"
	return rec, err
}

func buildTicketWhere(filter TicketFilter) (string, []any) {
	where := make([]string, 0, 8)
	args := make([]any, 0, 10)

	if filter.ScopedOPD != "" {
		args = append(args, filter.ScopedOPD)
		where = append(where, fmt.Sprintf("lower(btrim(s.opd_name)) = lower(btrim($%d))", len(args)))
	} else if opd := strings.TrimSpace(filter.OPDName); opd != "" {
		args = append(args, opd)
		where = append(where, fmt.Sprintf("lower(btrim(s.opd_name)) = lower(btrim($%d))", len(args)))
	}

	if filter.Status != "" {
		if filter.Status == "active" {
			where = append(where, "t.status IN ('open', 'in_progress')")
		} else {
			args = append(args, filter.Status)
			where = append(where, fmt.Sprintf("t.status = $%d", len(args)))
		}
	}
	if filter.Priority != "" {
		args = append(args, filter.Priority)
		where = append(where, fmt.Sprintf("t.priority = $%d", len(args)))
	}
	if filter.Category != "" {
		args = append(args, filter.Category)
		where = append(where, fmt.Sprintf("t.category = $%d", len(args)))
	}
	if filter.Source != "" {
		args = append(args, filter.Source)
		where = append(where, fmt.Sprintf("t.source = $%d", len(args)))
	}
	if filter.EscalatedCSIRT != nil {
		if *filter.EscalatedCSIRT {
			where = append(where, "t.escalation_target = 'bekasikab_csirt'")
		} else {
			where = append(where, "t.escalation_target <> 'bekasikab_csirt'")
		}
	}
	if filter.ServiceID != nil && *filter.ServiceID > 0 {
		args = append(args, *filter.ServiceID)
		where = append(where, fmt.Sprintf("t.service_id = $%d", len(args)))
	}
	if q := strings.TrimSpace(filter.Search); q != "" {
		args = append(args, ilikeContainsPattern(q))
		idx := len(args)
		where = append(where, fmt.Sprintf(
			`(t.ticket_code ILIKE $%d ESCAPE '\' OR t.title ILIKE $%d ESCAPE '\' OR t.description ILIKE $%d ESCAPE '\' OR s.name ILIKE $%d ESCAPE '\' OR s.opd_name ILIKE $%d ESCAPE '\')`,
			idx, idx, idx, idx, idx,
		))
	}

	if len(where) == 0 {
		return "", args
	}
	return "WHERE " + strings.Join(where, " AND "), args
}

// GetSummary mengembalikan rekap jumlah tiket berdasarkan status & eskalasi CSIRT sesuai cakupan OPD.
func (r *TicketRepository) GetSummary(ctx context.Context, scopedOPD string) (TicketSummary, error) {
	const q = `
		SELECT
			COUNT(*)::INT AS total,
			COUNT(*) FILTER (WHERE t.status = 'open')::INT AS open_count,
			COUNT(*) FILTER (WHERE t.status = 'in_progress')::INT AS in_progress_count,
			COUNT(*) FILTER (WHERE t.status IN ('open', 'in_progress'))::INT AS active_count,
			COUNT(*) FILTER (WHERE t.status = 'resolved')::INT AS resolved_count,
			COUNT(*) FILTER (WHERE t.status = 'closed')::INT AS closed_count,
			COUNT(*) FILTER (WHERE t.status IN ('open', 'in_progress') AND t.escalation_target = 'bekasikab_csirt')::INT AS csirt_active,
			COUNT(*) FILTER (WHERE t.escalation_target = 'bekasikab_csirt')::INT AS csirt_total
		FROM tickets t
		JOIN services s ON s.id = t.service_id
		WHERE ($1 = '' OR lower(btrim(s.opd_name)) = lower(btrim($1)))`

	var s TicketSummary
	err := r.pool.QueryRow(ctx, q, scopedOPD).Scan(
		&s.Total,
		&s.Open,
		&s.InProgress,
		&s.Active,
		&s.Resolved,
		&s.Closed,
		&s.EscalatedCSIRTActive,
		&s.EscalatedCSIRTTotal,
	)
	return s, err
}

// List mengembalikan daftar tiket terpaginasi disertai ringkasan agregat status secara paralel.
func (r *TicketRepository) List(ctx context.Context, filter TicketFilter) ([]TicketRecord, int, TicketSummary, error) {
	clause, baseArgs := buildTicketWhere(filter)
	countQ := `SELECT COUNT(*) FROM tickets t JOIN services s ON s.id = t.service_id ` + clause

	offset := (filter.Page - 1) * filter.PerPage
	countArgs := append([]any(nil), baseArgs...)
	listArgs := append(append([]any(nil), baseArgs...), filter.PerPage, offset)
	listQ := fmt.Sprintf(
		`%s %s
		ORDER BY
			CASE t.status
				WHEN 'open' THEN 1
				WHEN 'in_progress' THEN 2
				WHEN 'resolved' THEN 3
				ELSE 4
			END ASC,
			CASE WHEN t.escalation_target = 'bekasikab_csirt' THEN 0 ELSE 1 END ASC,
			CASE t.priority
				WHEN 'critical' THEN 1
				WHEN 'high' THEN 2
				WHEN 'medium' THEN 3
				ELSE 4
			END ASC,
			t.created_at DESC,
			t.id DESC
		LIMIT $%d OFFSET $%d`,
		ticketSelectBase, clause, len(listArgs)-1, len(listArgs),
	)

	var (
		summary TicketSummary
		total   int
		items   []TicketRecord
	)

	g, gctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		var err error
		summary, err = r.GetSummary(gctx, filter.ScopedOPD)
		return err
	})
	g.Go(func() error {
		return r.pool.QueryRow(gctx, countQ, countArgs...).Scan(&total)
	})
	g.Go(func() error {
		rows, err := r.pool.Query(gctx, listQ, listArgs...)
		if err != nil {
			return err
		}
		defer rows.Close()

		scanned := make([]TicketRecord, 0)
		for rows.Next() {
			item, scanErr := scanTicket(rows)
			if scanErr != nil {
				return scanErr
			}
			scanned = append(scanned, item)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		items = scanned
		return nil
	})

	if err := g.Wait(); err != nil {
		return nil, 0, TicketSummary{}, err
	}
	return items, total, summary, nil
}

// ListAllForExport mengembalikan seluruh tiket yang cocok filter untuk ekspor CSV tanpa pagination.
func (r *TicketRepository) ListAllForExport(ctx context.Context, filter TicketFilter) ([]TicketRecord, error) {
	clause, args := buildTicketWhere(filter)
	q := ticketSelectBase + " " + clause + " ORDER BY t.created_at DESC, t.id DESC"

	rows, err := r.pool.Query(ctx, q, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	items := make([]TicketRecord, 0)
	for rows.Next() {
		item, err := scanTicket(rows)
		if err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

// GetByID mengambil detail satu tiket beserta kronologi audit trail ticket_logs.
func (r *TicketRepository) GetByID(ctx context.Context, id int64) (TicketDetail, error) {
	rec, err := scanTicket(r.pool.QueryRow(ctx, ticketSelectBase+" WHERE t.id = $1", id))
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return TicketDetail{}, ErrTicketNotFound
		}
		return TicketDetail{}, err
	}

	logs, err := r.listLogs(ctx, r.pool, id)
	if err != nil {
		return TicketDetail{}, err
	}
	return TicketDetail{
		TicketRecord: rec,
		Logs:         logs,
	}, nil
}

type queryRunner interface {
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
}

func (r *TicketRepository) listLogs(ctx context.Context, runner queryRunner, ticketID int64) ([]TicketLogRecord, error) {
	const q = `
		SELECT
			tl.id,
			tl.ticket_id,
			tl.actor_id,
			u.full_name,
			u.username,
			u.role,
			tl.action,
			tl.from_status,
			tl.to_status,
			tl.note,
			tl.created_at
		FROM ticket_logs tl
		JOIN users u ON u.id = tl.actor_id
		WHERE tl.ticket_id = $1
		ORDER BY tl.created_at ASC, tl.id ASC`

	rows, err := runner.Query(ctx, q, ticketID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	logs := make([]TicketLogRecord, 0)
	for rows.Next() {
		var l TicketLogRecord
		if err := rows.Scan(
			&l.ID,
			&l.TicketID,
			&l.ActorID,
			&l.ActorName,
			&l.ActorUsername,
			&l.ActorRole,
			&l.Action,
			&l.FromStatus,
			&l.ToStatus,
			&l.Note,
			&l.CreatedAt,
		); err != nil {
			return nil, err
		}
		logs = append(logs, l)
	}
	return logs, rows.Err()
}

var wibLocation = func() *time.Location {
	loc, err := time.LoadLocation("Asia/Jakarta")
	if err != nil {
		return time.FixedZone("WIB", 7*3600)
	}
	return loc
}()

func formatTicketCode(now time.Time, seqNum int64) string {
	return fmt.Sprintf("INC-%04d-%04d", now.In(wibLocation).Year(), seqNum)
}

// Create membuat tiket baru dan mencatat audit trail awal ke ticket_logs dalam satu transaksi atomik.
// Jika layanan & kategori yang sama sudah memiliki tiket aktif (open / in_progress), mengembalikan *DuplicateActiveTicketError.
func (r *TicketRepository) Create(ctx context.Context, in CreateTicketInput) (TicketDetail, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return TicketDetail{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	category := strings.ToLower(strings.TrimSpace(in.Category))

	// Cek anti-duplikasi tiket aktif (open / in_progress) untuk layanan & kategori yang sama.
	if dup, err := findActiveDuplicate(ctx, tx, in.ServiceID, category); err != nil {
		return TicketDetail{}, err
	} else if dup != nil {
		return TicketDetail{}, dup
	}

	var seqNum int64
	if err := tx.QueryRow(ctx, `SELECT nextval('seq_ticket_code')`).Scan(&seqNum); err != nil {
		return TicketDetail{}, err
	}
	ticketCode := formatTicketCode(time.Now(), seqNum)

	const insertTicketQ = `
		INSERT INTO tickets (
			ticket_code,
			service_id,
			health_check_id,
			similarity_pair_id,
			hygiene_issue_type,
			source,
			title,
			description,
			category,
			priority,
			status,
			escalation_target,
			escalated_at,
			reporter_id,
			assignee_id
		) VALUES (
			$1, $2, $3, $4, $5, $6,
			$7, $8, $9, $10, 'open',
			$11, $12, $13, $14
		)
		RETURNING id`

	var ticketID int64
	err = tx.QueryRow(ctx, insertTicketQ,
		ticketCode,
		in.ServiceID,
		in.HealthCheckID,
		in.SimilarityPairID,
		in.HygieneIssueType,
		in.Source,
		in.Title,
		in.Description,
		category,
		in.Priority,
		in.EscalationTarget,
		in.EscalatedAt,
		in.ReporterID,
		in.AssigneeID,
	).Scan(&ticketID)
	if err != nil {
		if IsDuplicateActiveTicketPgError(err) {
			_ = tx.Rollback(ctx)
			if dup, lookupErr := findActiveDuplicate(ctx, r.pool, in.ServiceID, category); lookupErr == nil && dup != nil {
				return TicketDetail{}, dup
			}
			return TicketDetail{}, &DuplicateActiveTicketError{}
		}
		return TicketDetail{}, err
	}

	if err := insertTicketLogs(ctx, tx, ticketID, in.Logs); err != nil {
		return TicketDetail{}, err
	}

	rec, err := scanTicket(tx.QueryRow(ctx, ticketSelectBase+" WHERE t.id = $1", ticketID))
	if err != nil {
		return TicketDetail{}, err
	}
	logs, err := r.listLogs(ctx, tx, ticketID)
	if err != nil {
		return TicketDetail{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return TicketDetail{}, err
	}

	return TicketDetail{
		TicketRecord: rec,
		Logs:         logs,
	}, nil
}

// UpdateStatus memperbarui status/eskalasi/prioritas/assignee tiket dan menulis audit trail ke ticket_logs
// secara atomik dalam satu transaksi database.
func (r *TicketRepository) UpdateStatus(ctx context.Context, in UpdateTicketInput) (TicketDetail, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return TicketDetail{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	const updateQ = `
		UPDATE tickets
		SET status            = $1,
		    priority          = $2,
		    escalation_target = $3,
		    escalated_at      = $4,
		    assignee_id       = $5,
		    resolution_note   = $6,
		    resolved_at       = $7,
		    closed_at         = $8
		WHERE id = $9`

	tag, err := tx.Exec(ctx, updateQ,
		in.Status,
		in.Priority,
		in.EscalationTarget,
		in.EscalatedAt,
		in.AssigneeID,
		in.ResolutionNote,
		in.ResolvedAt,
		in.ClosedAt,
		in.ID,
	)
	if err != nil {
		return TicketDetail{}, err
	}
	if tag.RowsAffected() == 0 {
		return TicketDetail{}, ErrTicketNotFound
	}

	if err := insertTicketLogs(ctx, tx, in.ID, in.Logs); err != nil {
		return TicketDetail{}, err
	}

	rec, err := scanTicket(tx.QueryRow(ctx, ticketSelectBase+" WHERE t.id = $1", in.ID))
	if err != nil {
		return TicketDetail{}, err
	}
	logs, err := r.listLogs(ctx, tx, in.ID)
	if err != nil {
		return TicketDetail{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return TicketDetail{}, err
	}

	return TicketDetail{
		TicketRecord: rec,
		Logs:         logs,
	}, nil
}

// AddComment menambahkan catatan tindak lanjut ke ticket_logs (append-only) dan memperbarui updated_at tiket secara atomik.
func (r *TicketRepository) AddComment(ctx context.Context, ticketID int64, logIn TicketLogInput) (TicketLogRecord, error) {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return TicketLogRecord{}, err
	}
	defer func() { _ = tx.Rollback(ctx) }()

	const insertLogQ = `
		INSERT INTO ticket_logs (ticket_id, actor_id, action, from_status, to_status, note)
		VALUES ($1, $2, $3, $4, $5, $6)
		RETURNING id`

	var logID int64
	if err := tx.QueryRow(ctx, insertLogQ,
		ticketID, logIn.ActorID, logIn.Action, logIn.FromStatus, logIn.ToStatus, logIn.Note,
	).Scan(&logID); err != nil {
		return TicketLogRecord{}, err
	}

	if _, err := tx.Exec(ctx, `UPDATE tickets SET updated_at = now() WHERE id = $1`, ticketID); err != nil {
		return TicketLogRecord{}, err
	}

	const selectLogQ = `
		SELECT
			tl.id, tl.ticket_id, tl.actor_id,
			u.full_name, u.username, u.role,
			tl.action, tl.from_status, tl.to_status, tl.note, tl.created_at
		FROM ticket_logs tl
		JOIN users u ON u.id = tl.actor_id
		WHERE tl.id = $1`

	var rec TicketLogRecord
	if err := tx.QueryRow(ctx, selectLogQ, logID).Scan(
		&rec.ID, &rec.TicketID, &rec.ActorID,
		&rec.ActorName, &rec.ActorUsername, &rec.ActorRole,
		&rec.Action, &rec.FromStatus, &rec.ToStatus, &rec.Note, &rec.CreatedAt,
	); err != nil {
		return TicketLogRecord{}, err
	}

	if err := tx.Commit(ctx); err != nil {
		return TicketLogRecord{}, err
	}
	return rec, nil
}

type queryRowRunner interface {
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
}

func findActiveDuplicate(ctx context.Context, runner queryRowRunner, serviceID int64, category string) (*DuplicateActiveTicketError, error) {
	normCategory := strings.ToLower(strings.TrimSpace(category))
	const q = `
		SELECT id, ticket_code, status
		FROM tickets
		WHERE service_id = $1
		  AND category = $2
		  AND status IN ('open', 'in_progress')
		ORDER BY created_at DESC
		LIMIT 1`

	var dup DuplicateActiveTicketError
	err := runner.QueryRow(ctx, q, serviceID, normCategory).Scan(&dup.ExistingTicketID, &dup.ExistingTicketCode, &dup.ExistingTicketStatus)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return nil, nil
		}
		return nil, err
	}
	return &dup, nil
}

func insertTicketLogs(ctx context.Context, tx pgx.Tx, ticketID int64, logs []TicketLogInput) error {
	const q = `
		INSERT INTO ticket_logs (ticket_id, actor_id, action, from_status, to_status, note)
		VALUES ($1, $2, $3, $4, $5, $6)`

	for _, l := range logs {
		if _, err := tx.Exec(ctx, q, ticketID, l.ActorID, l.Action, l.FromStatus, l.ToStatus, l.Note); err != nil {
			return err
		}
	}
	return nil
}
