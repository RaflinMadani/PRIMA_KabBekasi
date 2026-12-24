package service

import (
	"context"
	"errors"
	"testing"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
)

type fakeHygieneStore struct {
	items []hygiene.ServiceInput
}

func (f *fakeHygieneStore) ListActiveForAudit(_ context.Context) ([]hygiene.ServiceInput, error) {
	return f.items, nil
}

func TestHygieneService_OperatorOPDScoped(t *testing.T) {
	urlBanpin := "https://banpin.bekasikab.go.id"
	opdDisdik := "Dinas Pendidikan"
	pic := "Rahmat"
	contact := "0812-0001"

	store := &fakeHygieneStore{
		items: []hygiene.ServiceInput{
			{
				ID:              1,
				Name:            "Banpin",
				URL:             &urlBanpin,
				Description:     "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
				OPDName:         "Dinas Pendidikan",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
				PICName:         nil, // missing_pic
			},
			{
				ID:              2,
				Name:            "Banpin",
				URL:             &urlBanpin,
				Description:     "Sistem informasi pemberian Bantuan Pendidikan bagi Pemuda Pemudi Berprestasi di Kabupaten Bekasi.",
				OPDName:         "Dinas Kebudayaan, Pemuda dan Olahraga",
				Ownership:       "lokal_pemkab",
				LifecycleStatus: "aktif",
				PICName:         &pic,
				PICContact:      &contact,
			},
		},
	}

	svc := NewHygieneService(store)
	operator := auth.Identity{UserID: 2, Role: auth.RoleOperatorOPD, OPDName: &opdDisdik}

	summary, err := svc.GetSummary(context.Background(), operator)
	if err != nil {
		t.Fatalf("GetSummary error: %v", err)
	}
	if summary.TotalServices != 1 || len(summary.OPDRankings) != 1 || summary.OPDRankings[0].OPDName != opdDisdik {
		t.Fatalf("ringkasan operator_opd tidak terbatasi dengan benar: %+v", summary)
	}
	if summary.IssueCounts.DuplicateURL != 1 || summary.IssueCounts.MissingPIC != 1 {
		t.Fatalf("temuan operator_opd tidak lengkap: %+v", summary.IssueCounts)
	}

	// Operator mencoba memfilter OPD lain harus tetap terkunci ke OPD miliknya sendiri.
	list, err := svc.ListIssues(context.Background(), operator, HygieneIssueFilter{
		OPDName: "Dinas Kebudayaan, Pemuda dan Olahraga",
		Page:    1,
		PerPage: 10,
	})
	if err != nil {
		t.Fatalf("ListIssues error: %v", err)
	}
	if len(list.Items) == 0 {
		t.Fatalf("diharapkan tetap mengembalikan isu milik OPD operator")
	}
	for _, it := range list.Items {
		if it.OPDName != opdDisdik {
			t.Fatalf("kebocoran data OPD lain pada operator_opd: %+v", it)
		}
	}
}

func TestHygieneService_InvalidIssueTypeFilter(t *testing.T) {
	svc := NewHygieneService(&fakeHygieneStore{})
	admin := auth.Identity{UserID: 1, Role: auth.RoleAdminKominfo}

	_, err := svc.ListIssues(context.Background(), admin, HygieneIssueFilter{IssueType: "tidak_valid"})
	if !errors.Is(err, ErrValidation) {
		t.Fatalf("diharapkan ErrValidation, dapat: %v", err)
	}
}
