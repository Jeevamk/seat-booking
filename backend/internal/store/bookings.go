package store

import (
	"context"
	"errors"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
)

type Booking struct {
	ID            int64     `json:"id"`
	Status        string    `json:"status"`
	CustomerName  string    `json:"customer_name,omitempty"`
	CustomerPhone string    `json:"customer_phone,omitempty"`
	HoldExpiresAt time.Time `json:"hold_expires_at"`
	CreatedAt     time.Time `json:"created_at"`
	ShowID        int64     `json:"show_id"`
	MovieTitle    string    `json:"movie_title"`
	ShowStartsAt  time.Time `json:"show_starts_at"`
	TheatreName   string    `json:"theatre_name"`
	Seats         []string  `json:"seats"` // e.g. ["A5", "A6"]
	// CanCancel is true for a confirmed booking whose show has not started.
	CanCancel bool `json:"can_cancel"`
}

// Hold is what the user gets back when seats are held: the booking and
// the secret token needed to confirm or release it.
type Hold struct {
	Booking   Booking `json:"booking"`
	HoldToken string  `json:"hold_token"`
}

// bookingSelect reads bookings with their show, theatre and seat labels.
// A hold whose time has run out is reported as "expired" right away,
// even before the background job has updated the row.
const bookingSelect = `
	SELECT b.id,
	       CASE WHEN b.status = 'held' AND b.hold_expires_at <= now()
	            THEN 'expired' ELSE b.status END,
	       COALESCE(b.customer_name, ''), COALESCE(b.customer_phone, ''),
	       b.hold_expires_at, b.created_at,
	       sh.id, sh.movie_title, sh.starts_at, t.name,
	       array_agg(se.row_label || se.seat_number ORDER BY se.row_label, se.seat_number),
	       b.status = 'confirmed' AND sh.starts_at > now()
	FROM bookings b
	JOIN shows sh         ON sh.id = b.show_id
	JOIN theatres t       ON t.id = sh.theatre_id
	JOIN booking_seats bs ON bs.booking_id = b.id
	JOIN seats se         ON se.id = bs.seat_id`

func scanBookings(rows pgx.Rows) ([]Booking, error) {
	defer rows.Close()
	bookings := []Booking{}
	for rows.Next() {
		var b Booking
		if err := rows.Scan(&b.ID, &b.Status, &b.CustomerName, &b.CustomerPhone,
			&b.HoldExpiresAt, &b.CreatedAt,
			&b.ShowID, &b.MovieTitle, &b.ShowStartsAt, &b.TheatreName, &b.Seats, &b.CanCancel); err != nil {
			return nil, fmt.Errorf("scan booking: %w", err)
		}
		bookings = append(bookings, b)
	}
	return bookings, rows.Err()
}

// GetBooking returns one booking, or ErrNotFound.
func (s *Store) GetBooking(ctx context.Context, id int64) (Booking, error) {
	rows, err := s.pool.Query(ctx, bookingSelect+`
		WHERE b.id = $1
		GROUP BY b.id, sh.id, t.id`, id)
	if err != nil {
		return Booking{}, fmt.Errorf("get booking %d: %w", id, err)
	}
	bookings, err := scanBookings(rows)
	if err != nil {
		return Booking{}, err
	}
	if len(bookings) == 0 {
		return Booking{}, ErrNotFound
	}
	return bookings[0], nil
}

// ListBookingsByPhone returns every booking made with this phone number,
// newest first. Phone numbers are normalized first, so "+91 98470 12345"
// finds bookings saved as "9847012345".
func (s *Store) ListBookingsByPhone(ctx context.Context, phone string) ([]Booking, error) {
	normalized, ok := NormalizePhone(phone)
	if !ok {
		return nil, &ValidationError{Message: "Please enter a valid 10-digit mobile number."}
	}
	rows, err := s.pool.Query(ctx, bookingSelect+`
		WHERE b.customer_phone = $1
		GROUP BY b.id, sh.id, t.id
		ORDER BY b.created_at DESC`, normalized)
	if err != nil {
		return nil, fmt.Errorf("list bookings: %w", err)
	}
	return scanBookings(rows)
}

// CancelBooking cancels a confirmed booking and makes its seats
// available again. The phone number must match the booking, and the
// show must not have started. Cancelling twice is not an error.
func (s *Store) CancelBooking(ctx context.Context, bookingID int64, phone string) (Booking, error) {
	normalized, ok := NormalizePhone(phone)
	if !ok {
		return Booking{}, &ValidationError{Message: "Please enter a valid 10-digit mobile number."}
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Booking{}, fmt.Errorf("begin cancel: %w", err)
	}
	defer tx.Rollback(ctx)

	var status, storedPhone string
	var showOpen bool
	err = tx.QueryRow(ctx, `
		SELECT b.status, COALESCE(b.customer_phone, ''), sh.starts_at > now()
		FROM bookings b
		JOIN shows sh ON sh.id = b.show_id
		WHERE b.id = $1
		FOR UPDATE OF b`, bookingID,
	).Scan(&status, &storedPhone, &showOpen)
	if errors.Is(err, pgx.ErrNoRows) {
		return Booking{}, ErrNotFound
	}
	if err != nil {
		return Booking{}, fmt.Errorf("lock booking %d: %w", bookingID, err)
	}

	if storedPhone != normalized {
		return Booking{}, ErrPhoneMismatch
	}
	switch {
	case status == "cancelled":
		tx.Rollback(ctx)
		return s.GetBooking(ctx, bookingID)
	case status != "confirmed":
		return Booking{}, ErrNotConfirmed
	case !showOpen:
		return Booking{}, ErrCancelClosed
	}

	if _, err := tx.Exec(ctx,
		`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, bookingID,
	); err != nil {
		return Booking{}, fmt.Errorf("cancel booking: %w", err)
	}
	if _, err := tx.Exec(ctx, `
		UPDATE show_seats
		SET status = 'available', booking_id = NULL
		WHERE booking_id = $1 AND status = 'booked'`, bookingID); err != nil {
		return Booking{}, fmt.Errorf("free seats: %w", err)
	}
	if err := tx.Commit(ctx); err != nil {
		return Booking{}, fmt.Errorf("commit cancel: %w", err)
	}
	return s.GetBooking(ctx, bookingID)
}

// HoldSeats reserves seats of a show for holdFor (5 minutes by default)
// so nobody else can take them while the user fills in the checkout form.
//
// How it stays correct when many users click at the same moment:
//  1. Everything happens in one transaction: all seats are held, or none.
//  2. SELECT ... FOR UPDATE locks the requested show_seats rows. A second
//     transaction that wants any of the same seats waits here until the
//     first one commits, then reads the new status ("held") and fails.
//  3. Rows are locked in seat id order, so two users who want
//     overlapping seats lock them in the same order and cannot deadlock.
func (s *Store) HoldSeats(ctx context.Context, showID int64, seatIDs []int64, holdFor time.Duration) (Hold, error) {
	if err := validateSeatIDs(seatIDs); err != nil {
		return Hold{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Hold{}, fmt.Errorf("begin hold: %w", err)
	}
	defer tx.Rollback(ctx)

	var bookingOpen bool
	err = tx.QueryRow(ctx, `SELECT starts_at > now() FROM shows WHERE id = $1`, showID).Scan(&bookingOpen)
	if errors.Is(err, pgx.ErrNoRows) {
		return Hold{}, ErrNotFound
	}
	if err != nil {
		return Hold{}, fmt.Errorf("read show %d: %w", showID, err)
	}
	if !bookingOpen {
		return Hold{}, ErrBookingClosed
	}

	rows, err := tx.Query(ctx, `
		SELECT se.row_label || se.seat_number, `+seatIsFree+`
		FROM show_seats ss
		JOIN seats se ON se.id = ss.seat_id
		WHERE ss.show_id = $1 AND ss.seat_id = ANY($2)
		ORDER BY ss.seat_id
		FOR UPDATE OF ss`, showID, seatIDs)
	if err != nil {
		return Hold{}, fmt.Errorf("lock seats: %w", err)
	}
	found := 0
	var unavailable []string
	for rows.Next() {
		var label string
		var free bool
		if err := rows.Scan(&label, &free); err != nil {
			rows.Close()
			return Hold{}, fmt.Errorf("scan seat: %w", err)
		}
		found++
		if !free {
			unavailable = append(unavailable, label)
		}
	}
	if err := rows.Err(); err != nil {
		return Hold{}, fmt.Errorf("lock seats: %w", err)
	}

	// A seat id that is not part of this show's theatre matches no row.
	if found != len(seatIDs) {
		return Hold{}, ErrInvalidSeats
	}
	if len(unavailable) > 0 {
		return Hold{}, &SeatsUnavailableError{Seats: unavailable}
	}

	var bookingID int64
	var holdToken string
	var expiresAt time.Time
	err = tx.QueryRow(ctx, `
		INSERT INTO bookings (show_id, status, hold_expires_at)
		VALUES ($1, 'held', now() + make_interval(secs => $2))
		RETURNING id, hold_token::text, hold_expires_at`,
		showID, holdFor.Seconds(),
	).Scan(&bookingID, &holdToken, &expiresAt)
	if err != nil {
		return Hold{}, fmt.Errorf("insert booking: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		INSERT INTO booking_seats (booking_id, seat_id)
		SELECT $1, unnest($2::bigint[])`, bookingID, seatIDs); err != nil {
		return Hold{}, fmt.Errorf("insert booking seats: %w", err)
	}

	if _, err := tx.Exec(ctx, `
		UPDATE show_seats
		SET status = 'held', booking_id = $1, hold_expires_at = $2
		WHERE show_id = $3 AND seat_id = ANY($4)`,
		bookingID, expiresAt, showID, seatIDs); err != nil {
		return Hold{}, fmt.Errorf("hold seats: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return Hold{}, fmt.Errorf("commit hold: %w", err)
	}

	booking, err := s.GetBooking(ctx, bookingID)
	if err != nil {
		return Hold{}, err
	}
	return Hold{Booking: booking, HoldToken: holdToken}, nil
}

// ConfirmBooking turns an active hold into a confirmed booking.
// Confirming the same booking twice (a double click) is not an error:
// the second call just returns the confirmed booking.
func (s *Store) ConfirmBooking(ctx context.Context, bookingID int64, holdToken, name, phone string) (Booking, error) {
	name, phone, err := validateCustomer(name, phone)
	if err != nil {
		return Booking{}, err
	}

	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return Booking{}, fmt.Errorf("begin confirm: %w", err)
	}
	defer tx.Rollback(ctx)

	// Lock the booking row, so a confirm, a release and the expiry job
	// can never change the same booking at the same time.
	var status, storedToken string
	var holdActive, showOpen bool
	err = tx.QueryRow(ctx, `
		SELECT b.status, b.hold_token::text, b.hold_expires_at > now(), sh.starts_at > now()
		FROM bookings b
		JOIN shows sh ON sh.id = b.show_id
		WHERE b.id = $1
		FOR UPDATE OF b`, bookingID,
	).Scan(&status, &storedToken, &holdActive, &showOpen)
	if errors.Is(err, pgx.ErrNoRows) {
		return Booking{}, ErrNotFound
	}
	if err != nil {
		return Booking{}, fmt.Errorf("lock booking %d: %w", bookingID, err)
	}

	if storedToken != holdToken {
		return Booking{}, ErrInvalidHoldToken
	}
	switch {
	case status == "confirmed":
		// Release the transaction's connection before reading again.
		tx.Rollback(ctx)
		return s.GetBooking(ctx, bookingID)
	case status != "held" || !holdActive:
		return Booking{}, ErrHoldExpired
	case !showOpen:
		return Booking{}, ErrBookingClosed
	}

	var seatCount int64
	if err := tx.QueryRow(ctx,
		`SELECT count(*) FROM booking_seats WHERE booking_id = $1`, bookingID,
	).Scan(&seatCount); err != nil {
		return Booking{}, fmt.Errorf("count seats: %w", err)
	}

	tag, err := tx.Exec(ctx, `
		UPDATE show_seats
		SET status = 'booked', hold_expires_at = NULL
		WHERE booking_id = $1 AND status = 'held'`, bookingID)
	if err != nil {
		return Booking{}, fmt.Errorf("book seats: %w", err)
	}
	// Safety net: if the hold ran out and another user took one of the
	// seats in the meantime, this booking no longer owns all its seats.
	if tag.RowsAffected() != seatCount {
		return Booking{}, ErrHoldExpired
	}

	if _, err := tx.Exec(ctx, `
		UPDATE bookings
		SET status = 'confirmed', customer_name = $2, customer_phone = $3, confirmed_at = now()
		WHERE id = $1`, bookingID, name, phone); err != nil {
		return Booking{}, fmt.Errorf("confirm booking: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return Booking{}, fmt.Errorf("commit confirm: %w", err)
	}
	return s.GetBooking(ctx, bookingID)
}

// ReleaseHold gives held seats back before the hold runs out, for
// example when the user leaves the checkout page.
// Releasing a hold that is already released or expired does nothing.
func (s *Store) ReleaseHold(ctx context.Context, bookingID int64, holdToken string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin release: %w", err)
	}
	defer tx.Rollback(ctx)

	var status, storedToken string
	err = tx.QueryRow(ctx,
		`SELECT status, hold_token::text FROM bookings WHERE id = $1 FOR UPDATE`, bookingID,
	).Scan(&status, &storedToken)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return fmt.Errorf("lock booking %d: %w", bookingID, err)
	}
	if storedToken != holdToken {
		return ErrInvalidHoldToken
	}
	switch status {
	case "confirmed":
		return ErrAlreadyConfirmed
	case "cancelled", "expired":
		return nil
	}

	if _, err := tx.Exec(ctx,
		`UPDATE bookings SET status = 'cancelled', cancelled_at = now() WHERE id = $1`, bookingID,
	); err != nil {
		return fmt.Errorf("release booking: %w", err)
	}
	// "AND status = 'held'": if the hold had already run out and another
	// user took a seat, that seat now has their booking_id and is untouched.
	if _, err := tx.Exec(ctx, `
		UPDATE show_seats
		SET status = 'available', booking_id = NULL, hold_expires_at = NULL
		WHERE booking_id = $1 AND status = 'held'`, bookingID); err != nil {
		return fmt.Errorf("release seats: %w", err)
	}
	return tx.Commit(ctx)
}

// ExpireHolds marks every hold whose time has run out as expired and
// frees its seats. A background job calls it every few seconds. It
// returns how many seats were freed.
//
// Expired holds are already treated as free by seatIsFree, so this job
// only tidies the data; correctness does not depend on how often it runs.
func (s *Store) ExpireHolds(ctx context.Context) (int64, error) {
	tag, err := s.pool.Exec(ctx, `
		WITH expired AS (
			UPDATE bookings
			SET status = 'expired'
			WHERE status = 'held' AND hold_expires_at <= now()
			RETURNING id
		)
		UPDATE show_seats
		SET status = 'available', booking_id = NULL, hold_expires_at = NULL
		WHERE status = 'held' AND booking_id IN (SELECT id FROM expired)`)
	if err != nil {
		return 0, fmt.Errorf("expire holds: %w", err)
	}
	return tag.RowsAffected(), nil
}
