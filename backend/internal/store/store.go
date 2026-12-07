// Package store holds all database queries. HTTP handlers call these
// methods and never write SQL themselves.
package store

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5/pgxpool"
)

// ErrNotFound is returned when a requested row does not exist.
// Handlers check for it with errors.Is and answer 404.
var ErrNotFound = errors.New("not found")

// seatIsFree is the single definition of "this seat can be taken":
// it is available, or it was held but the hold has run out.
// Every query that needs this rule uses this constant, so the rule
// cannot drift between the seat map and the booking logic.
const seatIsFree = `(ss.status = 'available' OR (ss.status = 'held' AND ss.hold_expires_at <= now()))`

// Store gives access to the database.
type Store struct {
	pool *pgxpool.Pool
}

// New returns a Store that uses the given connection pool.
func New(pool *pgxpool.Pool) *Store {
	return &Store{pool: pool}
}

// Ping checks that the database answers.
func (s *Store) Ping(ctx context.Context) error {
	return s.pool.Ping(ctx)
}
