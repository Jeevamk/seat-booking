package store

import (
	"context"
	"errors"
	"fmt"
	"math"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

// The `json:"..."` tags set the field names in the JSON response.

type Theatre struct {
	ID         int64   `json:"id"`
	Name       string  `json:"name"`
	City       string  `json:"city"`
	Latitude   float64 `json:"latitude"`
	Longitude  float64 `json:"longitude"`
	TotalSeats int     `json:"total_seats"`
	// DistanceKm is set only when the request gave the customer's location.
	// A pointer, so "no distance" is left out of the JSON (omitempty)
	// instead of showing up as 0.
	DistanceKm *float64 `json:"distance_km,omitempty"`
}

type City struct {
	Name     string `json:"name"`
	Theatres int    `json:"theatres"`
}

// Point is a place on Earth in degrees.
type Point struct {
	Lat, Lng float64
}

// TheatreFilter narrows and orders ListTheatres. The zero value means
// "every theatre, by city and name".
type TheatreFilter struct {
	City string // only this city (case-insensitive); "" = all cities
	Near *Point // if set: nearest first, with distance_km
}

// distanceKm is the great-circle ("haversine") distance in km between a
// theatre t and the point ($2, $3). 6371 km is the Earth's radius.
// least(1, ...) guards against rounding pushing asin's input past 1.
// The CASE is needed because least() ignores NULLs: without it, "no
// location" (NULL) would become least(1, NULL) = 1, a fake 20,000 km.
const distanceKm = `CASE WHEN $2::float8 IS NULL OR $3::float8 IS NULL THEN NULL
	ELSE 6371 * 2 * asin(least(1, sqrt(
		power(sin(radians(t.latitude - $2::float8) / 2), 2) +
		cos(radians($2::float8)) * cos(radians(t.latitude)) *
		power(sin(radians(t.longitude - $3::float8) / 2), 2))))
	END`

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

// ListTheatres returns theatres with their number of seats: all of them,
// or one city's, and nearest first when filter.Near is set.
func (s *Store) ListTheatres(ctx context.Context, filter TheatreFilter) ([]Theatre, error) {
	// With no location, $2/$3 are NULL, so the distance is NULL and the
	// ORDER BY falls back to city and name.
	var lat, lng *float64
	if filter.Near != nil {
		lat, lng = &filter.Near.Lat, &filter.Near.Lng
	}

	rows, err := s.pool.Query(ctx, `
		SELECT t.id, t.name, t.city, t.latitude, t.longitude, count(se.id),
		       `+distanceKm+` AS distance_km
		FROM theatres t
		LEFT JOIN seats se ON se.theatre_id = t.id
		WHERE $1 = '' OR lower(t.city) = lower($1)
		GROUP BY t.id
		ORDER BY distance_km NULLS LAST, t.city, t.name`,
		filter.City, lat, lng)
	if err != nil {
		return nil, fmt.Errorf("list theatres: %w", err)
	}
	defer rows.Close()

	// Start with an empty slice, not nil: nil becomes `null` in JSON,
	// an empty slice becomes `[]`.
	theatres := []Theatre{}
	for rows.Next() {
		var t Theatre
		if err := rows.Scan(&t.ID, &t.Name, &t.City, &t.Latitude, &t.Longitude,
			&t.TotalSeats, &t.DistanceKm); err != nil {
			return nil, fmt.Errorf("scan theatre: %w", err)
		}
		theatres = append(theatres, t)
	}
	return theatres, rows.Err()
}

// ListCities returns each city that has theatres, alphabetically.
func (s *Store) ListCities(ctx context.Context) ([]City, error) {
	rows, err := s.pool.Query(ctx, `
		SELECT city, count(*) FROM theatres GROUP BY city ORDER BY city`)
	if err != nil {
		return nil, fmt.Errorf("list cities: %w", err)
	}
	defer rows.Close()

	cities := []City{}
	for rows.Next() {
		var c City
		if err := rows.Scan(&c.Name, &c.Theatres); err != nil {
			return nil, fmt.Errorf("scan city: %w", err)
		}
		cities = append(cities, c)
	}
	return cities, rows.Err()
}

// Limits for a new theatre's seat layout. Rows are lettered A to Z.
const (
	MaxRows        = 26
	MinSeatsPerRow = 2
	MaxSeatsPerRow = 30
)

// NewTheatre is what the admin sends to add a theatre.
type NewTheatre struct {
	Name        string
	City        string
	Latitude    float64
	Longitude   float64
	Rows        int // rows A, B, C...
	SeatsPerRow int // every row has the same number of seats
}

// pgUniqueViolation is the PostgreSQL error code for a broken UNIQUE
// constraint (here: two theatres with the same name).
const pgUniqueViolation = "23505"

// CreateTheatre adds a theatre and its seats (rows × seats per row) in one
// transaction, so a theatre never exists without its seats.
//
// If the city already exists with different capitals ("kochi"), the
// existing spelling ("Kochi") is used, so the city list never shows the
// same city twice.
func (s *Store) CreateTheatre(ctx context.Context, in NewTheatre) (Theatre, error) {
	name := strings.TrimSpace(in.Name)
	city := strings.TrimSpace(in.City)
	switch {
	case utf8.RuneCountInString(name) < 2 || utf8.RuneCountInString(name) > 100:
		return Theatre{}, &ValidationError{Message: "Please enter a theatre name (2 to 100 characters)."}
	case utf8.RuneCountInString(city) < 2 || utf8.RuneCountInString(city) > 60:
		return Theatre{}, &ValidationError{Message: "Please enter a city (2 to 60 characters)."}
	case math.IsNaN(in.Latitude) || in.Latitude < -90 || in.Latitude > 90 ||
		math.IsNaN(in.Longitude) || in.Longitude < -180 || in.Longitude > 180:
		return Theatre{}, &ValidationError{Message: "Latitude must be -90 to 90 and longitude -180 to 180."}
	case in.Rows < 1 || in.Rows > MaxRows:
		return Theatre{}, &ValidationError{Message: fmt.Sprintf("Rows must be 1 to %d (A to Z).", MaxRows)}
	case in.SeatsPerRow < MinSeatsPerRow || in.SeatsPerRow > MaxSeatsPerRow:
		return Theatre{}, &ValidationError{Message: fmt.Sprintf("Seats per row must be %d to %d.", MinSeatsPerRow, MaxSeatsPerRow)}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Theatre{}, fmt.Errorf("begin create theatre: %w", err)
	}
	defer tx.Rollback(ctx)

	// Reuse the spelling of a city that already exists.
	err = tx.QueryRow(ctx,
		`SELECT city FROM theatres WHERE lower(city) = lower($1) ORDER BY id LIMIT 1`, city,
	).Scan(&city)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return Theatre{}, fmt.Errorf("find city: %w", err)
	}

	t := Theatre{Name: name, City: city, Latitude: in.Latitude, Longitude: in.Longitude}
	err = tx.QueryRow(ctx, `
		INSERT INTO theatres (name, city, latitude, longitude)
		VALUES ($1, $2, $3, $4)
		RETURNING id`, name, city, in.Latitude, in.Longitude,
	).Scan(&t.ID)
	// Not checked with a SELECT first: two admins could add the same name
	// at once. The UNIQUE constraint decides, and we report it clearly.
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == pgUniqueViolation {
		return Theatre{}, ErrTheatreExists
	}
	if err != nil {
		return Theatre{}, fmt.Errorf("insert theatre: %w", err)
	}

	// chr(64 + 1) = 'A', chr(64 + 2) = 'B', ... the same as the seed data.
	tag, err := tx.Exec(ctx, `
		INSERT INTO seats (theatre_id, row_label, seat_number)
		SELECT $1, chr(64 + r), n
		FROM generate_series(1, $2::int) AS r
		CROSS JOIN generate_series(1, $3::int) AS n`, t.ID, in.Rows, in.SeatsPerRow)
	if err != nil {
		return Theatre{}, fmt.Errorf("create seats: %w", err)
	}
	t.TotalSeats = int(tag.RowsAffected())

	if err := tx.Commit(ctx); err != nil {
		return Theatre{}, fmt.Errorf("commit create theatre: %w", err)
	}
	return t, nil
}

// GetTheatre returns one theatre, or ErrNotFound.
func (s *Store) GetTheatre(ctx context.Context, id int64) (Theatre, error) {
	var t Theatre
	err := s.pool.QueryRow(ctx, `
		SELECT t.id, t.name, t.city, t.latitude, t.longitude, count(se.id)
		FROM theatres t
		LEFT JOIN seats se ON se.theatre_id = t.id
		WHERE t.id = $1
		GROUP BY t.id`, id,
	).Scan(&t.ID, &t.Name, &t.City, &t.Latitude, &t.Longitude, &t.TotalSeats)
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
