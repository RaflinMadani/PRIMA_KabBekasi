// Package auth mengelola konstanta role, token JWT, dan context identitas pengguna.
package auth

import "context"

// Role yang diizinkan sesuai constraint chk_users_role di migrations/001_init_schema.sql.
const (
	RoleAdminKominfo = "admin_kominfo"
	RoleTimCSIRT     = "tim_csirt"
	RoleOperatorOPD  = "operator_opd"
)

// IsValidRole memeriksa apakah role termasuk dalam daftar role resmi PRIMA.
func IsValidRole(role string) bool {
	switch role {
	case RoleAdminKominfo, RoleTimCSIRT, RoleOperatorOPD:
		return true
	default:
		return false
	}
}

// Identity adalah informasi pengguna terautentikasi yang disimpan di request context.
type Identity struct {
	UserID             int64
	Username           string
	Role               string
	OPDName            *string
	TokenVersion       int
	MustChangePassword bool
}

type contextKey struct{}

// WithIdentity menyimpan Identity ke dalam context.
func WithIdentity(ctx context.Context, id Identity) context.Context {
	return context.WithValue(ctx, contextKey{}, id)
}

// FromContext mengambil Identity dari context bila ada.
func FromContext(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(contextKey{}).(Identity)
	return id, ok
}
