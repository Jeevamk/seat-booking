// Package config reads the application's settings from environment variables.
package config

import (
	"fmt"
	"os"
	"time"
)

// Config holds every setting the API needs.
type Config struct {
	Port        string
	DatabaseURL string
	// HoldDuration is how long seats stay held at checkout.
	HoldDuration time.Duration
}

// Load reads settings from the environment, falling back to defaults
// that work for local development.
func Load() (Config, error) {
	holdDuration, err := time.ParseDuration(getEnv("HOLD_DURATION", "5m"))
	if err != nil || holdDuration <= 0 {
		return Config{}, fmt.Errorf("HOLD_DURATION must be a positive duration such as 5m or 30s")
	}

	return Config{
		Port:         getEnv("PORT", "8080"),
		DatabaseURL:  getEnv("DATABASE_URL", "postgres://seatbooking:seatbooking@localhost:5433/seatbooking?sslmode=disable"),
		HoldDuration: holdDuration,
	}, nil
}

// getEnv returns the value of the environment variable key,
// or fallback when it is not set.
func getEnv(key, fallback string) string {
	if value := os.Getenv(key); value != "" {
		return value
	}
	return fallback
}
