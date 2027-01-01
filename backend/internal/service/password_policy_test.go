package service

import (
	"errors"
	"strings"
	"testing"
)

func TestValidatePassword_PolicyRules(t *testing.T) {
	cases := []struct {
		name        string
		password    string
		username    string
		wantErr     bool
		wantContain string
	}{
		{
			name:     "valid 12 karakter dengan semua kombinasi",
			password: "KunciAman#12",
			username: "operator_opd",
			wantErr:  false,
		},
		{
			name:     "valid lebih dari 12 karakter dengan simbol lain",
			password: "SandiKominfo_2026!",
			username: "admin",
			wantErr:  false,
		},
		{
			name:        "kurang dari 12 karakter",
			password:    "KunciAmn#12",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "minimal 12 karakter",
		},
		{
			name:        "tanpa huruf besar",
			password:    "kunciaman#2026",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "huruf besar (A-Z)",
		},
		{
			name:        "tanpa huruf kecil",
			password:    "KUNCIAMAN#2026",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "huruf kecil (a-z)",
		},
		{
			name:        "tanpa angka",
			password:    "KunciAmanSekali!",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "angka (0-9)",
		},
		{
			name:        "tanpa simbol",
			password:    "KunciAman2026",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "simbol",
		},
		{
			name:        "mengandung spasi",
			password:    "Kunci Aman#2026",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "tidak boleh mengandung spasi",
		},
		{
			name:        "mengandung tab whitespace",
			password:    "Kunci\tAman#2026",
			username:    "operator_opd",
			wantErr:     true,
			wantContain: "tidak boleh mengandung spasi",
		},
		{
			name:        "mengandung username",
			password:    "Sandi_dinkes#2026",
			username:    "dinkes",
			wantErr:     true,
			wantContain: "mengandung username",
		},
	}

	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			err := ValidatePassword(tc.password, tc.username)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("expected error for %q, got nil", tc.password)
				}
				if !errors.Is(err, ErrValidation) {
					t.Fatalf("expected ErrValidation, got %v", err)
				}
				if tc.wantContain != "" && !strings.Contains(err.Error(), tc.wantContain) {
					t.Fatalf("error %q does not contain %q", err.Error(), tc.wantContain)
				}
				return
			}
			if err != nil {
				t.Fatalf("expected valid password %q, got error: %v", tc.password, err)
			}
		})
	}
}
