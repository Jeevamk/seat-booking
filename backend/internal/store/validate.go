package store

import (
	"fmt"
	"strings"
	"unicode/utf8"
)

// MaxSeatsPerBooking limits how many seats one booking can hold, so one
// person cannot block a whole show.
const MaxSeatsPerBooking = 10

func validateSeatIDs(seatIDs []int64) error {
	if len(seatIDs) == 0 {
		return &ValidationError{Message: "Please select at least one seat."}
	}
	if len(seatIDs) > MaxSeatsPerBooking {
		return &ValidationError{Message: fmt.Sprintf("You can book at most %d seats at a time.", MaxSeatsPerBooking)}
	}
	seen := make(map[int64]bool, len(seatIDs))
	for _, id := range seatIDs {
		if seen[id] {
			return &ValidationError{Message: "The same seat was selected more than once."}
		}
		seen[id] = true
	}
	return nil
}

// validateCustomer trims the name and normalizes the phone number.
func validateCustomer(name, phone string) (string, string, error) {
	name = strings.TrimSpace(name)
	if n := utf8.RuneCountInString(name); n < 2 || n > 100 {
		return "", "", &ValidationError{Message: "Please enter your name (2 to 100 characters)."}
	}
	normalized, ok := NormalizePhone(phone)
	if !ok {
		return "", "", &ValidationError{Message: "Please enter a valid 10-digit mobile number."}
	}
	return name, normalized, nil
}

// NormalizePhone turns the ways people type an Indian mobile number into
// one form, so the same person always finds their bookings:
// "+91 98470-12345", "098470 12345" and "9847012345" all become "9847012345".
// It returns false if the input is not a valid number.
func NormalizePhone(raw string) (string, bool) {
	var digits strings.Builder
	for _, r := range raw {
		switch {
		case r >= '0' && r <= '9':
			digits.WriteRune(r)
		case r == ' ' || r == '-' || r == '+' || r == '(' || r == ')':
			// formatting characters: ignore
		default:
			return "", false
		}
	}

	d := digits.String()
	switch {
	case len(d) == 12 && strings.HasPrefix(d, "91"):
		d = d[2:]
	case len(d) == 11 && strings.HasPrefix(d, "0"):
		d = d[1:]
	}
	if len(d) != 10 {
		return "", false
	}
	return d, true
}
