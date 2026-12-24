package repository

import (
	"fmt"
	"testing"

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
