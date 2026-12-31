package service

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

const (
	// MinPasswordLength adalah panjang minimum kata sandi sesuai kebijakan keamanan PRIMA.
	MinPasswordLength = 10
	// MaxPasswordBytes adalah batas maksimum byte kata sandi sesuai batas bcrypt.
	MaxPasswordBytes = 72
	// DefaultBcryptCost adalah cost bcrypt default di runtime (lebih kuat dari DefaultCost=10).
	DefaultBcryptCost = 12
)

var commonWeakPasswords = map[string]struct{}{
	"1234567890":       {},
	"12345678901":      {},
	"123456789012":     {},
	"0000000000":       {},
	"1111111111":       {},
	"password12":       {},
	"password123":      {},
	"password1234":     {},
	"password2025":     {},
	"password2026":     {},
	"qwerty1234":       {},
	"qwerty12345":      {},
	"qwertyuiop":       {},
	"admin12345":       {},
	"admin123456":      {},
	"administrator":    {},
	"bekasikab123":     {},
	"pemkabbekasi":     {},
	"pemkabbekasi123":  {},
	"diskominfo123":    {},
	"diskominfosantik": {},
	"primabekasi":      {},
	"primabekasi123":   {},
	"rahasia123":       {},
	"rahasia1234":      {},
	"welcome123":       {},
	"letmein123":       {},
	"iloveyou123":      {},
	"abc1234567":       {},
}

// ValidatePassword memverifikasi panjang, batas byte bcrypt, larangan mengandung username,
// serta blocklist kata sandi lemah yang umum ditebak.
func ValidatePassword(password, username string) error {
	if utf8.RuneCountInString(password) < MinPasswordLength {
		return fmt.Errorf("%w: kata sandi minimal %d karakter", ErrValidation, MinPasswordLength)
	}
	if len(password) > MaxPasswordBytes {
		return fmt.Errorf("%w: kata sandi maksimal %d byte", ErrValidation, MaxPasswordBytes)
	}

	lowerPwd := strings.ToLower(strings.TrimSpace(password))
	if lowerPwd == "" {
		return fmt.Errorf("%w: kata sandi tidak boleh hanya berisi spasi", ErrValidation)
	}

	if _, isCommon := commonWeakPasswords[lowerPwd]; isCommon {
		return fmt.Errorf("%w: kata sandi terlalu umum dan mudah ditebak, gunakan kombinasi yang lebih unik", ErrValidation)
	}

	cleanUser := strings.ToLower(strings.TrimSpace(username))
	if len(cleanUser) >= 3 && strings.Contains(lowerPwd, cleanUser) {
		return fmt.Errorf("%w: kata sandi tidak boleh sama dengan atau mengandung username", ErrValidation)
	}

	return nil
}
