// Package db opens the connection pool to PostgreSQL.
package db

import (
	"context"
	"fmt"
	"log"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"
)

const (
	maxAttempts   = 15
	retryInterval = 2 * time.Second
)

// Connect creates a connection pool and waits until the database answers.
// The database container can take a few seconds to start, so we retry
// instead of failing on the first attempt.
func Connect(ctx context.Context, databaseURL string) (*pgxpool.Pool, error) {
	pool, err := pgxpool.New(ctx, databaseURL)
	if err != nil {
		return nil, fmt.Errorf("invalid database url: %w", err)
	}

	for attempt := 1; attempt <= maxAttempts; attempt++ {
		pingCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
		err = pool.Ping(pingCtx)
		cancel()
		if err == nil {
			log.Println("connected to database")
			return pool, nil
		}
		log.Printf("database not ready (attempt %d/%d): %v", attempt, maxAttempts, err)
		time.Sleep(retryInterval)
	}

	pool.Close()
	return nil, fmt.Errorf("database not reachable after %d attempts: %w", maxAttempts, err)
}
