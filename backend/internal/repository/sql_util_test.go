package repository

import "testing"

func TestEscapeILIKE(t *testing.T) {
	cases := []struct {
		in   string
		want string
	}{
		{"simpad", "simpad"},
		{"100%_test", `100\%\_test`},
		{`a\b%c_d`, `a\\b\%c\_d`},
		{"%%%", `\%\%\%`},
	}

	for _, tc := range cases {
		if got := escapeILIKE(tc.in); got != tc.want {
			t.Errorf("escapeILIKE(%q) = %q, want %q", tc.in, got, tc.want)
		}
		if got := ilikeContainsPattern(tc.in); got != "%"+tc.want+"%" {
			t.Errorf("ilikeContainsPattern(%q) = %q, want %q", tc.in, got, "%"+tc.want+"%")
		}
	}
}
