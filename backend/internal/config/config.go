// Package config reads the application's settings from environment variables.
package config

import "os"

// Config holds every setting the API needs.
type Config struct {
	Port        string
	DatabaseURL string
}

// Load reads settings from the environment, falling back to defaults
// that work for local development.
func Load() Config {
	return Config{
		Port:        getEnv("PORT", "8080"),
		DatabaseURL: getEnv("DATABASE_URL", "postgres://seatbooking:seatbooking@localhost:5433/seatbooking?sslmode=disable"),
	}
}

// getEnv returns the value of the environment variable key,
// or fallback when it is not set.
func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
