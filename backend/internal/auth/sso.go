package auth

import (
	"context"
	"errors"
	"strings"
)

// Konstanta penyedia autentikasi yang didukung pada kolom users.auth_provider.
const (
	AuthProviderLocal = "local"
	AuthProviderSSO   = "sso"
)

var (
	// ErrSSODisabled dikembalikan saat fitur SSO belum diaktifkan pada konfigurasi server.
	ErrSSODisabled = errors.New("autentikasi SSO belum diaktifkan")
	// ErrSSONotImplemented dikembalikan oleh adapter stub sebelum integrasi IdP OAuth2/OIDC dipasang.
	ErrSSONotImplemented = errors.New("adapter SSO OAuth2/OIDC belum dikonfigurasi")
)

// SSOStatus menggambarkan status publik kesiapan integrasi SSO untuk UI login.
type SSOStatus struct {
	Enabled      bool   `json:"enabled"`
	ProviderName string `json:"provider_name"`
	AuthorizeURL string `json:"authorize_url,omitempty"`
}

// SSOIdentity adalah klaim identitas terverifikasi yang dikembalikan oleh penyedia OAuth2/OIDC.
type SSOIdentity struct {
	SubjectID string
	Email     string
	Username  string
	FullName  string
}

// SSOProvider mendefinisikan kontrak terisolasi untuk integrasi SSO (OAuth2/OIDC) di masa depan
// tanpa mengubah alur login lokal maupun penerbitan cookie sesi prima_session.
type SSOProvider interface {
	Status() SSOStatus
	BuildAuthorizeURL(state string) (string, error)
	ExchangeCode(ctx context.Context, code string) (SSOIdentity, error)
}

// StubSSOProvider adalah implementasi default non-aktif / stub yang aman untuk fase persiapan SSO.
type StubSSOProvider struct {
	status SSOStatus
}

// NewStubSSOProvider membuat adapter stub SSO dari konfigurasi runtime.
func NewStubSSOProvider(enabled bool, providerName, authorizeURL string) *StubSSOProvider {
	name := strings.TrimSpace(providerName)
	if name == "" {
		name = "SSO Pemkab Bekasi"
	}
	return &StubSSOProvider{
		status: SSOStatus{
			Enabled:      enabled,
			ProviderName: name,
			AuthorizeURL: strings.TrimSpace(authorizeURL),
		},
	}
}

// Status mengembalikan ringkasan kesiapan SSO yang aman dibaca publik.
func (p *StubSSOProvider) Status() SSOStatus {
	return p.status
}

// BuildAuthorizeURL mengembalikan URL otorisasi IdP atau error bila SSO nonaktif/stub.
func (p *StubSSOProvider) BuildAuthorizeURL(_ string) (string, error) {
	if !p.status.Enabled {
		return "", ErrSSODisabled
	}
	return "", ErrSSONotImplemented
}

// ExchangeCode menukar authorization code OAuth2/OIDC menjadi klaim SSOIdentity.
func (p *StubSSOProvider) ExchangeCode(_ context.Context, _ string) (SSOIdentity, error) {
	if !p.status.Enabled {
		return SSOIdentity{}, ErrSSODisabled
	}
	return SSOIdentity{}, ErrSSONotImplemented
}
