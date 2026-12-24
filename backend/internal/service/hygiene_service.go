package service

import (
	"context"
	"fmt"
	"strings"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
)

// HygieneStore adalah kontrak repository yang dibutuhkan HygieneService.
type HygieneStore interface {
	ListActiveForAudit(ctx context.Context) ([]hygiene.ServiceInput, error)
}

// HygieneIssueFilter menyimpan parameter filter dan pagination daftar temuan Data Hygiene.
type HygieneIssueFilter struct {
	IssueType string
	OPDName   string
	Search    string
	Page      int
	PerPage   int
}

// HygieneIssueListResult menyimpan daftar isu terpaginasi.
type HygieneIssueListResult struct {
	Items []hygiene.Issue
	Meta  PaginationMeta
}

// HygieneService mengoordinasikan audit Data Hygiene (Pilar 2) beserta pembatasan RBAC OPD.
type HygieneService struct {
	store HygieneStore
}

// NewHygieneService membuat HygieneService.
func NewHygieneService(store HygieneStore) *HygieneService {
	return &HygieneService{store: store}
}

// GetSummary menjalankan audit deterministik terhadap seluruh layanan aktif dan mengembalikan skor + rekap.
// Untuk operator_opd, ringkasan dibatasi ke OPD miliknya (dengan tetap mendeteksi duplikat lintas OPD).
func (s *HygieneService) GetSummary(ctx context.Context, actor auth.Identity) (hygiene.Summary, error) {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return hygiene.Summary{}, err
	}

	services, err := s.store.ListActiveForAudit(ctx)
	if err != nil {
		return hygiene.Summary{}, err
	}

	result := hygiene.Audit(services, scopedOPD)
	return result.Summary, nil
}

// ListIssues mengembalikan daftar temuan Data Hygiene terpaginasi dengan filter issue_type, opd_name, dan search.
func (s *HygieneService) ListIssues(ctx context.Context, actor auth.Identity, filter HygieneIssueFilter) (HygieneIssueListResult, error) {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return HygieneIssueListResult{}, err
	}

	issueType := strings.TrimSpace(filter.IssueType)
	if issueType != "" && !hygiene.ValidIssueTypes[issueType] {
		return HygieneIssueListResult{}, fmt.Errorf("%w: jenis isu data hygiene tidak valid", ErrValidation)
	}

	page := filter.Page
	if page < 1 {
		page = 1
	}
	perPage := filter.PerPage
	if perPage < 1 {
		perPage = 20
	}
	if perPage > 100 {
		perPage = 100
	}

	services, err := s.store.ListActiveForAudit(ctx)
	if err != nil {
		return HygieneIssueListResult{}, err
	}

	auditResult := hygiene.Audit(services, scopedOPD)

	targetOPD := strings.TrimSpace(filter.OPDName)
	if scopedOPD != "" {
		targetOPD = scopedOPD
	}
	searchLower := strings.ToLower(strings.TrimSpace(filter.Search))

	filtered := make([]hygiene.Issue, 0, len(auditResult.Issues))
	for _, issue := range auditResult.Issues {
		if issueType != "" && issue.IssueType != issueType {
			continue
		}
		if targetOPD != "" && !strings.EqualFold(strings.TrimSpace(issue.OPDName), targetOPD) {
			continue
		}
		if searchLower != "" && !issueMatchesSearch(issue, searchLower) {
			continue
		}
		filtered = append(filtered, issue)
	}

	total := len(filtered)
	totalPages := 0
	if total > 0 {
		totalPages = (total + perPage - 1) / perPage
	}

	start := (page - 1) * perPage
	if start >= total {
		return HygieneIssueListResult{
			Items: []hygiene.Issue{},
			Meta: PaginationMeta{
				Page:       page,
				PerPage:    perPage,
				Total:      total,
				TotalPages: totalPages,
			},
		}, nil
	}

	end := start + perPage
	if end > total {
		end = total
	}

	return HygieneIssueListResult{
		Items: filtered[start:end],
		Meta: PaginationMeta{
			Page:       page,
			PerPage:    perPage,
			Total:      total,
			TotalPages: totalPages,
		},
	}, nil
}

func resolveScopedOPD(actor auth.Identity) (string, error) {
	if actor.Role != auth.RoleOperatorOPD {
		return "", nil
	}
	if actor.OPDName == nil || strings.TrimSpace(*actor.OPDName) == "" {
		return "", fmt.Errorf("%w: akun operator OPD tidak memiliki OPD terdaftar", ErrForbidden)
	}
	return strings.TrimSpace(*actor.OPDName), nil
}

func issueMatchesSearch(issue hygiene.Issue, query string) bool {
	if strings.Contains(strings.ToLower(issue.ServiceName), query) ||
		strings.Contains(strings.ToLower(issue.OPDName), query) ||
		strings.Contains(strings.ToLower(issue.Title), query) ||
		strings.Contains(strings.ToLower(issue.Detail), query) {
		return true
	}
	if issue.Acronym != nil && strings.Contains(strings.ToLower(*issue.Acronym), query) {
		return true
	}
	if issue.URL != nil && strings.Contains(strings.ToLower(*issue.URL), query) {
		return true
	}
	return false
}
