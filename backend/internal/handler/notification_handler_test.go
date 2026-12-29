package handler

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"

	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/auth"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/middleware"
	"github.com/RaflinMadani/PRIMA_KabBekasi/backend/internal/notifier"
)

type stubNotifier struct {
	status    notifier.TelegramStatus
	sendErr   error
	lastActor string
}

func (s *stubNotifier) NotifyHealthEvent(_ notifier.HealthAlertEvent) {}
func (s *stubNotifier) NotifyTicketEvent(_ notifier.TicketAlertEvent) {}
func (s *stubNotifier) SendTest(_ context.Context, actorName string) error {
	s.lastActor = actorName
	return s.sendErr
}
func (s *stubNotifier) Status() notifier.TelegramStatus { return s.status }
func (s *stubNotifier) Wait()                           {}

func buildNotificationTestRouter(h *NotificationHandler) http.Handler {
	r := chi.NewRouter()
	r.Route("/api/v1/notifications", func(r chi.Router) {
		r.With(middleware.RequireRole(auth.RoleAdminKominfo)).Group(func(r chi.Router) {
			r.Get("/telegram/status", h.GetTelegramStatus)
			r.Post("/telegram/test", h.SendTelegramTest)
		})
	})
	return r
}

func TestNotificationHandler_StatusAndRBAC(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	stub := &stubNotifier{
		status: notifier.TelegramStatus{
			Enabled:         true,
			Configured:      true,
			ChatIDMasked:    "-100****789",
			CooldownMinutes: 30,
			SSLWarnDays:     14,
		},
	}
	r := buildNotificationTestRouter(NewNotificationHandler(stub, logger))

	// 1. admin_kominfo -> 200 OK & tidak ada bot_token di payload.
	req := httptest.NewRequest(http.MethodGet, "/api/v1/notifications/telegram/status", nil)
	req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
		UserID:   1,
		Username: "admin",
		Role:     auth.RoleAdminKominfo,
	}))
	rr := httptest.NewRecorder()
	r.ServeHTTP(rr, req)

	if rr.Code != http.StatusOK {
		t.Fatalf("expected 200 for admin_kominfo, got %d (%s)", rr.Code, rr.Body.String())
	}
	if strings.Contains(rr.Body.String(), "bot_token") {
		t.Fatalf("response must never include bot_token: %s", rr.Body.String())
	}

	var parsed struct {
		Success bool                    `json:"success"`
		Data    notifier.TelegramStatus `json:"data"`
	}
	if err := json.Unmarshal(rr.Body.Bytes(), &parsed); err != nil {
		t.Fatalf("failed to decode status response: %v", err)
	}
	if !parsed.Success || !parsed.Data.Enabled || !parsed.Data.Configured || parsed.Data.ChatIDMasked != "-100****789" {
		t.Fatalf("unexpected status data: %+v", parsed)
	}

	// 2. operator_opd dan tim_csirt -> 403 Forbidden pada status & test.
	for _, role := range []string{auth.RoleOperatorOPD, auth.RoleTimCSIRT} {
		for _, tc := range []struct {
			method string
			path   string
		}{
			{http.MethodGet, "/api/v1/notifications/telegram/status"},
			{http.MethodPost, "/api/v1/notifications/telegram/test"},
		} {
			req := httptest.NewRequest(tc.method, tc.path, nil)
			req = req.WithContext(auth.WithIdentity(req.Context(), auth.Identity{
				UserID:   2,
				Username: "user_" + role,
				Role:     role,
			}))
			rr := httptest.NewRecorder()
			r.ServeHTTP(rr, req)

			if rr.Code != http.StatusForbidden {
				t.Fatalf("role=%s %s %s expected 403 Forbidden, got %d (%s)", role, tc.method, tc.path, rr.Code, rr.Body.String())
			}
		}
	}
}

func TestNotificationHandler_SendTestResponses(t *testing.T) {
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	adminCtx := auth.WithIdentity(context.Background(), auth.Identity{
		UserID:   1,
		Username: "admin",
		Role:     auth.RoleAdminKominfo,
	})

	t.Run("disabled returns 422", func(t *testing.T) {
		h := NewNotificationHandler(&stubNotifier{sendErr: notifier.ErrTelegramDisabled}, logger)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/notifications/telegram/test", nil).WithContext(adminCtx)
		rr := httptest.NewRecorder()
		h.SendTelegramTest(rr, req)

		if rr.Code != http.StatusUnprocessableEntity {
			t.Fatalf("expected 422, got %d (%s)", rr.Code, rr.Body.String())
		}
	})

	t.Run("delivery failure returns 502", func(t *testing.T) {
		h := NewNotificationHandler(&stubNotifier{sendErr: errors.New("upstream timeout")}, logger)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/notifications/telegram/test", nil).WithContext(adminCtx)
		rr := httptest.NewRecorder()
		h.SendTelegramTest(rr, req)

		if rr.Code != http.StatusBadGateway {
			t.Fatalf("expected 502, got %d (%s)", rr.Code, rr.Body.String())
		}
	})

	t.Run("success returns 200", func(t *testing.T) {
		stub := &stubNotifier{}
		h := NewNotificationHandler(stub, logger)
		req := httptest.NewRequest(http.MethodPost, "/api/v1/notifications/telegram/test", nil).WithContext(adminCtx)
		rr := httptest.NewRecorder()
		h.SendTelegramTest(rr, req)

		if rr.Code != http.StatusOK {
			t.Fatalf("expected 200, got %d (%s)", rr.Code, rr.Body.String())
		}
		if stub.lastActor != "admin" {
			t.Fatalf("expected actor 'admin', got %q", stub.lastActor)
		}
	})
}
