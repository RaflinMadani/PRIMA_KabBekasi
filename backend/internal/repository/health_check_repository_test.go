package repository

import (
	"testing"
	"time"
)

func TestBuildServiceDenormUpdateParams(t *testing.T) {
	checkedAt := time.Date(2026, 12, 31, 6, 0, 0, 0, time.UTC)
	expiresAt := checkedAt.Add(15 * 24 * time.Hour)
	httpCode := 200
	latency := 180
	sslDays := 15
	issuer := "Let's Encrypt"
	title := "Portal Resmi"
	errMsg := "timeout"

	rec := HealthCheckRecord{
		ServiceID:        42,
		CheckedAt:        checkedAt,
		Status:           "anomaly",
		HTTPStatusCode:   &httpCode,
		LatencyMs:        &latency,
		SSLIssuer:        &issuer,
		SSLExpiresAt:     &expiresAt,
		SSLDaysRemaining: &sslDays,
		PageTitle:        &title,
		AnomalyFlags:     []string{"slot", "gacor"},
		ErrorMessage:     &errMsg,
	}

	params := buildServiceDenormUpdateParams(rec)
	if len(params) != 12 {
		t.Fatalf("len(params) = %d, want 12", len(params))
	}
	if params[0] != "anomaly" || params[1] != checkedAt || params[8] != 2 || params[11] != int64(42) {
		t.Fatalf("parameter denormalisasi tidak sesuai: %#v", params)
	}

	// AnomalyFlags nil harus dinormalisasi menjadi slice kosong dengan count = 0.
	recNilFlags := HealthCheckRecord{ServiceID: 7, CheckedAt: checkedAt, Status: "up"}
	nilParams := buildServiceDenormUpdateParams(recNilFlags)
	flags, ok := nilParams[7].([]string)
	if !ok || flags == nil || len(flags) != 0 {
		t.Fatalf("flags nil harus dinormalisasi menjadi []string{}, dapat %#v", nilParams[7])
	}
	if nilParams[8] != 0 {
		t.Fatalf("anomaly_count untuk flags kosong harus 0, dapat %#v", nilParams[8])
	}
}
