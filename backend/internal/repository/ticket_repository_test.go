package repository

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestIsDuplicateActiveTicketPgError(t *testing.T) {
	tests := []struct {
		name string
		err  error
		want bool
	}{
		{
			name: "unique violation on active service category constraint",
			err: &pgconn.PgError{
				Code:           "23505",
				ConstraintName: "uq_tickets_active_service_category",
			},
			want: true,
		},
		{
			name: "wrapped unique violation on active service category",
			err: fmt.Errorf("insert ticket: %w", &pgconn.PgError{
				Code:    "23505",
				Message: `duplicate key value violates unique constraint "uq_tickets_active_service_category"`,
			}),
			want: true,
		},
		{
			name: "unique violation on other constraint",
			err: &pgconn.PgError{
				Code:           "23505",
				ConstraintName: "uq_tickets_ticket_code",
			},
			want: false,
		},
		{
			name: "non-unique pg error",
			err: &pgconn.PgError{
				Code:           "23503",
				ConstraintName: "uq_tickets_active_service_category",
			},
			want: false,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := IsDuplicateActiveTicketPgError(tc.err); got != tc.want {
				t.Fatalf("IsDuplicateActiveTicketPgError() = %v, want %v", got, tc.want)
			}
		})
	}
}

type fakeRow struct {
	scanFn func(dest ...any) error
}

func (r fakeRow) Scan(dest ...any) error {
	return r.scanFn(dest...)
}

type capturingRowRunner struct {
	lastSQL  string
	lastArgs []any
	row      pgx.Row
}

func (c *capturingRowRunner) QueryRow(_ context.Context, sql string, args ...any) pgx.Row {
	c.lastSQL = sql
	c.lastArgs = args
	return c.row
}

func TestFindActiveDuplicate_UsesDirectCategoryIndexPredicate(t *testing.T) {
	runner := &capturingRowRunner{
		row: fakeRow{
			scanFn: func(dest ...any) error {
				*(dest[0].(*int64)) = 42
				*(dest[1].(*string)) = "INC-2026-0042"
				*(dest[2].(*string)) = "open"
				return nil
			},
		},
	}

	dup, err := findActiveDuplicate(context.Background(), runner, 7, "  DOWNTIME ")
	if err != nil {
		t.Fatalf("findActiveDuplicate error: %v", err)
	}
	if dup == nil || dup.ExistingTicketID != 42 || dup.ExistingTicketCode != "INC-2026-0042" {
		t.Fatalf("hasil duplikat tidak sesuai: %+v", dup)
	}
	if strings.Contains(strings.ToLower(runner.lastSQL), "lower(btrim(category))") {
		t.Fatalf("SQL tidak boleh lagi membungkus kolom category dengan lower(btrim(...)) agar index unik terpakai: %s", runner.lastSQL)
	}
	if !strings.Contains(runner.lastSQL, "AND category = $2") {
		t.Fatalf("SQL diharapkan memakai predikat langsung category = $2, dapat: %s", runner.lastSQL)
	}
	if len(runner.lastArgs) != 2 || runner.lastArgs[1] != "downtime" {
		t.Fatalf("argumen kategori diharapkan ternormalisasi 'downtime', dapat: %#v", runner.lastArgs)
	}
}

func TestFormatTicketCode_UsesWIBYearBoundary(t *testing.T) {
	tests := []struct {
		name   string
		utc    time.Time
		seqNum int64
		want   string
	}{
		{
			name:   "31 Desember 23:59:59 WIB (16:59:59 UTC) tetap tahun lama",
			utc:    time.Date(2026, 12, 31, 16, 59, 59, 0, time.UTC),
			seqNum: 1,
			want:   "INC-2026-0001",
		},
		{
			name:   "1 Januari 00:30:00 WIB (31 Desember 17:30:00 UTC) sudah tahun baru WIB",
			utc:    time.Date(2026, 12, 31, 17, 30, 0, 0, time.UTC),
			seqNum: 2,
			want:   "INC-2027-0002",
		},
		{
			name:   "1 Januari 07:00:00 WIB (00:00:00 UTC) tahun baru",
			utc:    time.Date(2027, 1, 1, 0, 0, 0, 0, time.UTC),
			seqNum: 3,
			want:   "INC-2027-0003",
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			if got := formatTicketCode(tc.utc, tc.seqNum); got != tc.want {
				t.Fatalf("formatTicketCode(%s, %d) = %q, want %q", tc.utc.Format(time.RFC3339), tc.seqNum, got, tc.want)
			}
		})
	}
}
