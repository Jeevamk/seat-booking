package store

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5/pgconn"
)

const (
	MinShowMinutes = 30
	MaxShowMinutes = 300
)

// NewShow is what the admin sends to create a show.
type NewShow struct {
	TheatreID       int64
	MovieTitle      string
	StartsAt        time.Time
	DurationMinutes int
}

// pgExclusionViolation is the PostgreSQL error code for a broken
// EXCLUDE constraint (here: shows_no_overlap).
const pgExclusionViolation = "23P01"

// CreateShow adds a show and creates an "available" show_seats row for
// every seat of the theatre, in one transaction.
//
// Overlap is not checked with a SELECT first: two admins could both see
// a free slot and both insert. The shows_no_overlap constraint in the
// database rejects the second insert, and we turn that into a clear error.
func (s *Store) CreateShow(ctx context.Context, in NewShow) (Show, error) {
	title := strings.TrimSpace(in.MovieTitle)
	if n := utf8.RuneCountInString(title); n < 1 || n > 200 {
		return Show{}, &ValidationError{Message: "Please enter a movie name (up to 200 characters)."}
	}
	if in.DurationMinutes < MinShowMinutes || in.DurationMinutes > MaxShowMinutes {
		return Show{}, &ValidationError{Message: fmt.Sprintf(
			"Duration must be between %d and %d minutes.", MinShowMinutes, MaxShowMinutes)}
	}
	if !in.StartsAt.After(time.Now()) {
		return Show{}, &ValidationError{Message: "The show must start in the future."}
	}
	if in.StartsAt.After(time.Now().AddDate(1, 0, 0)) {
		return Show{}, &ValidationError{Message: "Shows can be scheduled at most one year ahead."}
	}
	endsAt := in.StartsAt.Add(time.Duration(in.DurationMinutes) * time.Minute)

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Show{}, fmt.Errorf("begin create show: %w", err)
	}
	defer tx.Rollback(ctx)

	var theatreExists bool
	if err := tx.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM theatres WHERE id = $1)`, in.TheatreID,
	).Scan(&theatreExists); err != nil {
		return Show{}, fmt.Errorf("check theatre: %w", err)
	}
	if !theatreExists {
		return Show{}, ErrNotFound
	}

	var show Show
	err = tx.QueryRow(ctx, `
		INSERT INTO shows (theatre_id, movie_title, starts_at, ends_at)
		VALUES ($1, $2, $3, $4)
		RETURNING id, movie_title, starts_at, ends_at`,
		in.TheatreID, title, in.StartsAt, endsAt,
	).Scan(&show.ID, &show.MovieTitle, &show.StartsAt, &show.EndsAt)

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == pgExclusionViolation {
		// The transaction is now unusable, so look up the clashing show
		// outside it, to tell the admin which show is in the way.
		tx.Rollback(ctx)
		existing, findErr := s.findOverlappingShow(ctx, in.TheatreID, in.StartsAt, endsAt)
		if findErr != nil {
			return Show{}, findErr
		}
		return Show{}, &ShowOverlapError{Existing: existing}
	}
	if err != nil {
		return Show{}, fmt.Errorf("insert show: %w", err)
	}

	tag, err := tx.Exec(ctx, `
		INSERT INTO show_seats (show_id, seat_id)
		SELECT $1, id FROM seats WHERE theatre_id = $2`, show.ID, in.TheatreID)
	if err != nil {
		return Show{}, fmt.Errorf("create show seats: %w", err)
	}
	show.TotalSeats = int(tag.RowsAffected())
	show.AvailableSeats = show.TotalSeats

	if err := tx.Commit(ctx); err != nil {
		return Show{}, fmt.Errorf("commit create show: %w", err)
	}
	return show, nil
}

// findOverlappingShow returns a show of the theatre that overlaps the
// given time range.
func (s *Store) findOverlappingShow(ctx context.Context, theatreID int64, startsAt, endsAt time.Time) (Show, error) {
	var sh Show
	err := s.pool.QueryRow(ctx, `
		SELECT id, movie_title, starts_at, ends_at
		FROM shows
		WHERE theatre_id = $1 AND tstzrange(starts_at, ends_at) && tstzrange($2, $3)
		ORDER BY starts_at
		LIMIT 1`, theatreID, startsAt, endsAt,
	).Scan(&sh.ID, &sh.MovieTitle, &sh.StartsAt, &sh.EndsAt)
	if err != nil {
		return Show{}, fmt.Errorf("find overlapping show: %w", err)
	}
	return sh, nil
}
