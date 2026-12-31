package repository

import "strings"

var ilikeEscaper = strings.NewReplacer(
	`\`, `\\`,
	`%`, `\%`,
	`_`, `\_`,
)

// escapeILIKE meng-escape karakter wildcard PostgreSQL (\, %, _) untuk digunakan bersama klausa ESCAPE '\'.
func escapeILIKE(input string) string {
	return ilikeEscaper.Replace(input)
}

// ilikeContainsPattern membungkus input ter-escape menjadi pola substring "%...%" yang aman dari wildcard abuse.
func ilikeContainsPattern(input string) string {
	return "%" + escapeILIKE(input) + "%"
}
