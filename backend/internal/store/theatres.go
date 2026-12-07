package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

// The `json:"..."` tags set the field names in the JSON response.

type Theatre struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	City       string `json:"city"`
	TotalSeats int    `json:"total_seats"`
}

type Show struct {
	ID             int64     `json:"id"`
	MovieTitle     string    `json:"movie_title"`
	StartsAt       time.Time `json:"starts_at"`
	EndsAt         time.Time `json:"ends_at"`
	AvailableSeats int       `json:"available_seats"`
	TotalSeats     int       `json:"total_seats"`
}

type ShowDetail struct {
	ID          int64     `json:"id"`
	TheatreID   int64     `json:"theatre_id"`
	TheatreName string    `json:"theatre_name"`
	MovieTitle  string    `json:"movie_title"`
	StartsAt    time.Time `json:"starts_at"`
	EndsAt      time.Time `json:"ends_at"`
	// BookingOpen is false once the show has started.
	BookingOpen bool `json:"booking_open"`
}

type Seat struct {
	ID     int64  `json:"id"`
	Row    string `json:"row"`
	Number int    `json:"number"`
	// Status is "available", "held" or "booked".
	// An expired hold is reported as "available".
	Status string `json:"status"`
}

type SeatMap struct {
	Show  ShowDetail `json:"show"`
	Seats []Seat     `json:"seats"`
}

// ListTheatres returns every theatre with its number of seats.
func (s *Store) ListTheatres(ctx context.Context) ([]Theatre, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.name, t.city, count(se.id)
		FROM theatres t
		LEFT JOIN seats se ON se.theatre_id = t.id
		GROUP BY t.id
		ORDER BY t.name`)
	if err != nil {
		return nil, fmt.Errorf("list theatres: %w", err)
	}
	defer rows.Close()

	// Start with an empty slice, not nil: nil becomes `null` in JSON,
	// an empty slice becomes `[]`.
	theatres := []Theatre{}
	for rows.Next() {
		var t Theatre
		if err := rows.Scan(&t.ID, &t.Name, &t.City, &t.TotalSeats); err != nil {
			return nil, fmt.Errorf("scan theatre: %w", err)
		}
		theatres = append(theatres, t)
	}
	return theatres, rows.Err()
}

// GetTheatre returns one theatre, or ErrNotFound.
func (s *Store) GetTheatre(ctx context.Context, id int64) (Theatre, error) {
	var t Theatre
	err := s.pool.QueryRow(ctx, `
		SELECT t.id, t.name, t.city, count(se.id)
		FROM theatres t
		LEFT JOIN seats se ON se.theatre_id = t.id
		WHERE t.id = $1
		GROUP BY t.id`, id,
	).Scan(&t.ID, &t.Name, &t.City, &t.TotalSeats)
	if errors.Is(err, pgx.ErrNoRows) {
		return Theatre{}, ErrNotFound
	}
	if err != nil {
		return Theatre{}, fmt.Errorf("get theatre %d: %w", id, err)
	}
	return t, nil
}

// ListUpcomingShows returns the shows of a theatre that have not started
// yet, earliest first, with how many seats are still free.
func (s *Store) ListUpcomingShows(ctx context.Context, theatreID int64) ([]Show, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT sh.id, sh.movie_title, sh.starts_at, sh.ends_at,
		       count(*) FILTER (WHERE `+seatIsFree+`),
		       count(*)
		FROM shows sh
		JOIN show_seats ss ON ss.show_id = sh.id
		WHERE sh.theatre_id = $1 AND sh.starts_at > now()
		GROUP BY sh.id
		ORDER BY sh.starts_at`, theatreID)
	if err != nil {
		return nil, fmt.Errorf("list shows: %w", err)
	}
	defer rows.Close()

	shows := []Show{}
	for rows.Next() {
		var sh Show
		if err := rows.Scan(&sh.ID, &sh.MovieTitle, &sh.StartsAt, &sh.EndsAt,
			&sh.AvailableSeats, &sh.TotalSeats); err != nil {
			return nil, fmt.Errorf("scan show: %w", err)
		}
		shows = append(shows, sh)
	}
	return shows, rows.Err()
}

// GetSeatMap returns a show and the current status of each of its seats,
// ordered row by row. Returns ErrNotFound if the show does not exist.
func (s *Store) GetSeatMap(ctx context.Context, showID int64) (SeatMap, error) {
	var m SeatMap
	err := s.pool.QueryRow(ctx, `
		SELECT sh.id, sh.theatre_id, t.name, sh.movie_title,
		       sh.starts_at, sh.ends_at, sh.starts_at > now()
		FROM shows sh
		JOIN theatres t ON t.id = sh.theatre_id
		WHERE sh.id = $1`, showID,
	).Scan(&m.Show.ID, &m.Show.TheatreID, &m.Show.TheatreName, &m.Show.MovieTitle,
		&m.Show.StartsAt, &m.Show.EndsAt, &m.Show.BookingOpen)
	if errors.Is(err, pgx.ErrNoRows) {
		return SeatMap{}, ErrNotFound
	}
	if err != nil {
		return SeatMap{}, fmt.Errorf("get show %d: %w", showID, err)
	}

	rows, err := s.pool.Query(ctx, `
		SELECT se.id, se.row_label, se.seat_number,
		       CASE WHEN `+seatIsFree+` THEN 'available' ELSE ss.status END
		FROM show_seats ss
		JOIN seats se ON se.id = ss.seat_id
		WHERE ss.show_id = $1
		ORDER BY se.row_label, se.seat_number`, showID)
	if err != nil {
		return SeatMap{}, fmt.Errorf("list seats: %w", err)
	}
	defer rows.Close()

	m.Seats = []Seat{}
	for rows.Next() {
		var seat Seat
		if err := rows.Scan(&seat.ID, &seat.Row, &seat.Number, &seat.Status); err != nil {
			return SeatMap{}, fmt.Errorf("scan seat: %w", err)
		}
		m.Seats = append(m.Seats, seat)
	}
	return m, rows.Err()
}
