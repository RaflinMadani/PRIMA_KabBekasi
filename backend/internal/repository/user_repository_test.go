package repository

import (
	"strings"
	"testing"
)

func TestUpdateUserQuery_ExplicitTextCastsPrevent42P08(t *testing.T) {
	// Pastikan setiap kemunculan parameter $2..$5 pada updateUserQuery memiliki cast ::text
	// agar PostgreSQL/pgx tidak gagal inferensi tipe (SQLSTATE 42P08) pada SET vs IS DISTINCT FROM.
	for _, param := range []string{"$2", "$3", "$4", "$5"} {
		total := strings.Count(updateUserQuery, param)
		casted := strings.Count(updateUserQuery, param+"::text")
		if total == 0 {
			t.Fatalf("updateUserQuery seharusnya memuat parameter %s", param)
		}
		if total != casted {
			t.Fatalf("parameter %s pada updateUserQuery muncul %d kali tetapi hanya %d yang memakai ::text", param, total, casted)
		}
	}

	if !strings.Contains(updateUserQuery, "role::text IS DISTINCT FROM $4::text") {
		t.Fatalf("updateUserQuery wajib membandingkan role::text IS DISTINCT FROM $4::text")
	}
	if !strings.Contains(updateUserQuery, "opd_name::text IS DISTINCT FROM $5::text") {
		t.Fatalf("updateUserQuery wajib membandingkan opd_name::text IS DISTINCT FROM $5::text")
	}
}
