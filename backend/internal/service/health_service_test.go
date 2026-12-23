package service

import (
	"context"
	"errors"
	"testing"
)

type fakeStore struct {
	pingErr error
	missing []string
}

func (f fakeStore) Ping(context.Context) error                    { return f.pingErr }
func (f fakeStore) ServerVersion(context.Context) (string, error) { return "16.4", nil }
func (f fakeStore) MissingTables(context.Context, []string) ([]string, error) {
	return f.missing, nil
}

func TestHealthService_Check(t *testing.T) {
	tests := []struct {
		name        string
		store       fakeStore
		wantErr     error
		wantStatus  string
		schemaReady bool
	}{
		{name: "database up dan skema lengkap", store: fakeStore{missing: []string{}}, wantStatus: "ok", schemaReady: true},
		{name: "database up tapi migrasi belum jalan", store: fakeStore{missing: []string{"users"}}, wantStatus: "degraded"},
		{name: "database down", store: fakeStore{pingErr: errors.New("connection refused")}, wantErr: ErrDatabaseUnavailable},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			report, err := NewHealthService(tt.store, "test").Check(context.Background())
			if tt.wantErr != nil {
				if !errors.Is(err, tt.wantErr) {
					t.Fatalf("error = %v, ingin %v", err, tt.wantErr)
				}
				return
			}
			if err != nil {
				t.Fatalf("error tak terduga: %v", err)
			}
			if report.Status != tt.wantStatus {
				t.Errorf("status = %q, ingin %q", report.Status, tt.wantStatus)
			}
			if report.Database.SchemaReady != tt.schemaReady {
				t.Errorf("schema_ready = %v, ingin %v", report.Database.SchemaReady, tt.schemaReady)
			}
		})
	}
}
