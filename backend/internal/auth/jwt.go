package auth

import (
	"errors"
	"fmt"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

// CookieName adalah nama HttpOnly cookie untuk menyimpan JWT sesi.
const CookieName = "prima_session"

// ErrInvalidToken dikembalikan bila JWT tidak valid, rusak, atau sudah kedaluwarsa.
var ErrInvalidToken = errors.New("token tidak valid atau sudah kedaluwarsa")

// Claims berisi klaim standar JWT beserta identitas RBAC PRIMA.
type Claims struct {
	UserID       int64   `json:"uid"`
	Username     string  `json:"username"`
	Role         string  `json:"role"`
	OPDName      *string `json:"opd_name,omitempty"`
	TokenVersion int     `json:"token_version"`
	jwt.RegisteredClaims
}

// TokenManager membuat dan memverifikasi JWT menggunakan HS256.
type TokenManager struct {
	secret []byte
	ttl    time.Duration
}

// NewTokenManager membuat TokenManager baru.
func NewTokenManager(secret string, ttl time.Duration) *TokenManager {
	return &TokenManager{
		secret: []byte(secret),
		ttl:    ttl,
	}
}

// TTL mengembalikan durasi masa berlaku token.
func (m *TokenManager) TTL() time.Duration {
	return m.ttl
}

// Sign membuat string JWT bertanda tangan HS256.
func (m *TokenManager) Sign(id Identity) (string, time.Time, error) {
	now := time.Now().UTC()
	expiresAt := now.Add(m.ttl)

	tokenVersion := id.TokenVersion
	if tokenVersion <= 0 {
		tokenVersion = 1
	}

	claims := Claims{
		UserID:       id.UserID,
		Username:     id.Username,
		Role:         id.Role,
		OPDName:      id.OPDName,
		TokenVersion: tokenVersion,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   fmt.Sprintf("%d", id.UserID),
			Issuer:    "prima-api",
			IssuedAt:  jwt.NewNumericDate(now),
			NotBefore: jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(expiresAt),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString(m.secret)
	if err != nil {
		return "", time.Time{}, err
	}
	return signed, expiresAt, nil
}

// Verify memvalidasi tanda tangan, metode signing, dan masa berlaku JWT.
func (m *TokenManager) Verify(tokenString string) (Identity, error) {
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(
		tokenString,
		claims,
		func(t *jwt.Token) (any, error) {
			if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
				return nil, fmt.Errorf("metode signing tidak didukung: %v", t.Header["alg"])
			}
			return m.secret, nil
		},
		jwt.WithValidMethods([]string{jwt.SigningMethodHS256.Alg()}),
		jwt.WithIssuer("prima-api"),
	)
	if err != nil || !token.Valid {
		return Identity{}, ErrInvalidToken
	}
	if claims.UserID <= 0 || claims.Username == "" || !IsValidRole(claims.Role) || claims.TokenVersion <= 0 {
		return Identity{}, ErrInvalidToken
	}
	return Identity{
		UserID:       claims.UserID,
		Username:     claims.Username,
		Role:         claims.Role,
		OPDName:      claims.OPDName,
		TokenVersion: claims.TokenVersion,
	}, nil
}
