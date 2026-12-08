package store

import (
	"errors"
	"strings"
)

// Errors the store returns for expected situations. The api package
// turns each one into an HTTP status code and a message for the user.
var (
	ErrNotFound         = errors.New("not found")
	ErrInvalidSeats     = errors.New("one or more seats do not belong to this show")
	ErrBookingClosed    = errors.New("show has already started")
	ErrInvalidHoldToken = errors.New("hold token does not match")
	ErrHoldExpired      = errors.New("hold is no longer active")
	ErrAlreadyConfirmed = errors.New("booking is already confirmed")
	ErrPhoneMismatch    = errors.New("phone number does not match the booking")
	ErrNotConfirmed     = errors.New("booking is not confirmed")
	ErrCancelClosed     = errors.New("show has already started, booking cannot be cancelled")
	ErrTheatreExists    = errors.New("a theatre with this name already exists")
)

// ShowOverlapError means a new show would overlap another show in the
// same theatre. Existing is the show it clashes with.
type ShowOverlapError struct {
	Existing Show
}

func (e *ShowOverlapError) Error() string {
	return "show overlaps with show " + e.Existing.MovieTitle
}

// ValidationError means the input was wrong (empty name, bad phone...).
// Message is written for the end user.
type ValidationError struct {
	Message string
}

func (e *ValidationError) Error() string {
	return e.Message
}

// SeatsUnavailableError means some requested seats are already held or
// booked by someone else. Seats lists them, for example ["A5", "A6"].
type SeatsUnavailableError struct {
	Seats []string
}

func (e *SeatsUnavailableError) Error() string {
	return "seats not available: " + strings.Join(e.Seats, ", ")
}
