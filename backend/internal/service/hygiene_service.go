package service

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"time"

	"golang.org/x/sync/singleflight"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/hygiene"
)

// DefaultHygieneCacheTTL adalah durasi cache in-memory default untuk hasil audit Data Hygiene.
const DefaultHygieneCacheTTL = 45 * time.Second

// CacheInvalidator adalah kontrak untuk membersihkan cache turunan ketika data layanan atau health check berubah.
type CacheInvalidator interface {
	InvalidateCache()
}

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

type hygieneCacheEntry struct {
	result    hygiene.AuditResult
	expiresAt time.Time
}

// HygieneService mengoordinasikan audit Data Hygiene (Pilar 2) beserta pembatasan RBAC OPD
// dan caching in-memory anti-stampede.
type HygieneService struct {
	store HygieneStore

	mu    sync.RWMutex
	cache map[string]hygieneCacheEntry
	gen   uint64
	ttl   time.Duration
	nowFn func() time.Time
	sf    singleflight.Group
}

// NewHygieneService membuat HygieneService dengan TTL cache default (45 detik).
func NewHygieneService(store HygieneStore) *HygieneService {
	return &HygieneService{
		store: store,
		cache: make(map[string]hygieneCacheEntry),
		ttl:   DefaultHygieneCacheTTL,
		nowFn: time.Now,
	}
}

// SetCacheTTL mengatur masa berlaku cache in-memory (0 menonaktifkan penyimpanan cache).
func (s *HygieneService) SetCacheTTL(ttl time.Duration) {
	if ttl < 0 {
		ttl = 0
	}
	s.mu.Lock()
	s.ttl = ttl
	s.gen++
	clear(s.cache)
	s.mu.Unlock()
}

// InvalidateCache menghapus seluruh entri cache audit Data Hygiene dan menaikkan generasi
// agar komputasi in-flight sebelum mutasi tidak menimpa cache baru.
func (s *HygieneService) InvalidateCache() {
	s.mu.Lock()
	s.gen++
	clear(s.cache)
	s.mu.Unlock()
}

func (s *HygieneService) getAuditResult(ctx context.Context, scopedOPD string) (hygiene.AuditResult, error) {
	if err := ctx.Err(); err != nil {
		return hygiene.AuditResult{}, err
	}

	normScope := strings.ToLower(strings.TrimSpace(scopedOPD))

	s.mu.RLock()
	ttl := s.ttl
	gen := s.gen
	now := s.nowFn()
	if ttl > 0 {
		if entry, ok := s.cache[normScope]; ok && now.Before(entry.expiresAt) {
			res := entry.result
			s.mu.RUnlock()
			return res, nil
		}
	}
	s.mu.RUnlock()

	if ttl <= 0 {
		services, err := s.store.ListActiveForAudit(ctx)
		if err != nil {
			return hygiene.AuditResult{}, err
		}
		return hygiene.Audit(services, scopedOPD), nil
	}

	sfKey := fmt.Sprintf("%d:%s", gen, normScope)
	ch := s.sf.DoChan(sfKey, func() (any, error) {
		s.mu.RLock()
		if s.gen == gen && s.ttl > 0 {
			if entry, ok := s.cache[normScope]; ok && s.nowFn().Before(entry.expiresAt) {
				res := entry.result
				s.mu.RUnlock()
				return res, nil
			}
		}
		s.mu.RUnlock()

		fetchCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
		defer cancel()

		services, err := s.store.ListActiveForAudit(fetchCtx)
		if err != nil {
			return hygiene.AuditResult{}, err
		}
		computed := hygiene.Audit(services, scopedOPD)

		s.mu.Lock()
		if s.gen == gen && s.ttl > 0 {
			s.cache[normScope] = hygieneCacheEntry{
				result:    computed,
				expiresAt: s.nowFn().Add(s.ttl),
			}
		}
		s.mu.Unlock()

		return computed, nil
	})

	select {
	case <-ctx.Done():
		return hygiene.AuditResult{}, ctx.Err()
	case res := <-ch:
		if res.Err != nil {
			return hygiene.AuditResult{}, res.Err
		}
		return res.Val.(hygiene.AuditResult), nil
	}
}

func cloneAuditSummary(sum hygiene.Summary) hygiene.Summary {
	out := sum
	if sum.OPDRankings != nil {
		out.OPDRankings = make([]hygiene.OPDRanking, len(sum.OPDRankings))
		copy(out.OPDRankings, sum.OPDRankings)
	}
	if sum.ScopedOPD != nil {
		v := *sum.ScopedOPD
		out.ScopedOPD = &v
	}
	return out
}

func cloneHygieneIssue(in hygiene.Issue) hygiene.Issue {
	out := in
	if in.RelatedServiceIDs != nil {
		out.RelatedServiceIDs = make([]int64, len(in.RelatedServiceIDs))
		copy(out.RelatedServiceIDs, in.RelatedServiceIDs)
	} else {
		out.RelatedServiceIDs = []int64{}
	}
	if in.Acronym != nil {
		v := *in.Acronym
		out.Acronym = &v
	}
	if in.URL != nil {
		v := *in.URL
		out.URL = &v
	}
	if in.LastHealthStatus != nil {
		v := *in.LastHealthStatus
		out.LastHealthStatus = &v
	}
	return out
}

// GetSummary menjalankan audit deterministik terhadap seluruh layanan aktif dan mengembalikan skor + rekap.
// Untuk operator_opd, ringkasan dibatasi ke OPD miliknya (dengan tetap mendeteksi duplikat lintas OPD).
func (s *HygieneService) GetSummary(ctx context.Context, actor auth.Identity) (hygiene.Summary, error) {
	scopedOPD, err := resolveScopedOPD(actor)
	if err != nil {
		return hygiene.Summary{}, err
	}

	result, err := s.getAuditResult(ctx, scopedOPD)
	if err != nil {
		return hygiene.Summary{}, err
	}
	return cloneAuditSummary(result.Summary), nil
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

	auditResult, err := s.getAuditResult(ctx, scopedOPD)
	if err != nil {
		return HygieneIssueListResult{}, err
	}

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

	pageItems := make([]hygiene.Issue, end-start)
	for i, it := range filtered[start:end] {
		pageItems[i] = cloneHygieneIssue(it)
	}

	return HygieneIssueListResult{
		Items: pageItems,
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
