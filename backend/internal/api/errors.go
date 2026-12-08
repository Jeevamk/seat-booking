package api

import (
	"errors"
	"fmt"
	"net/http"
	"strings"

	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

// writeStoreError turns an error from the store into the right HTTP
// status, error code and user-facing message. notFoundCode and
// notFoundMessage say what "not found" means for this request
// (a show, a booking...).
func writeStoreError(w http.ResponseWriter, err error, notFoundCode, notFoundMessage string) {
	var validationErr *store.ValidationError
	var unavailableErr *store.SeatsUnavailableError
	var overlapErr *store.ShowOverlapError

	switch {
	case errors.As(err, &validationErr):
		writeError(w, http.StatusBadRequest, "invalid_request", validationErr.Message)

	case errors.Is(err, store.ErrInvalidSeats):
		writeError(w, http.StatusBadRequest, "invalid_seats",
			"One or more selected seats do not exist for this show.")

	case errors.Is(err, store.ErrNotFound):
		writeError(w, http.StatusNotFound, notFoundCode, notFoundMessage)

	case errors.As(err, &unavailableErr):
		writeErrorDetails(w, http.StatusConflict, "seats_unavailable",
			fmt.Sprintf("Sorry, %s %s just taken by someone else. Please choose other seats.",
				seatList(unavailableErr.Seats), isOrAre(len(unavailableErr.Seats))),
			map[string]any{"seats": unavailableErr.Seats})

	case errors.Is(err, store.ErrBookingClosed):
		writeError(w, http.StatusConflict, "booking_closed",
			"This show has already started, so booking is closed.")

	case errors.Is(err, store.ErrInvalidHoldToken):
		writeError(w, http.StatusForbidden, "invalid_hold_token",
			"This hold belongs to a different checkout session.")

	case errors.Is(err, store.ErrHoldExpired):
		writeError(w, http.StatusGone, "hold_expired",
			"Your seat hold has expired and the seats were released. Please select your seats again.")

	case errors.Is(err, store.ErrAlreadyConfirmed):
		writeError(w, http.StatusConflict, "already_confirmed",
			"This booking is already confirmed.")

	case errors.Is(err, store.ErrPhoneMismatch):
		writeError(w, http.StatusForbidden, "phone_mismatch",
			"This phone number does not match the booking.")

	case errors.Is(err, store.ErrNotConfirmed):
		writeError(w, http.StatusConflict, "not_confirmed",
			"Only confirmed bookings can be cancelled.")

	case errors.Is(err, store.ErrCancelClosed):
		writeError(w, http.StatusConflict, "cancel_closed",
			"This show has already started, so the booking can no longer be cancelled.")

	case errors.Is(err, store.ErrTheatreExists):
		writeError(w, http.StatusConflict, "theatre_exists",
			"A theatre with this name already exists. Please use a different name.")

	case errors.As(err, &overlapErr):
		writeErrorDetails(w, http.StatusConflict, "show_overlap",
			fmt.Sprintf("This theatre already has \"%s\" during that time. Shows in the same theatre cannot overlap.",
				overlapErr.Existing.MovieTitle),
			map[string]any{"conflicting_show": overlapErr.Existing})

	default:
		writeInternalError(w, err)
	}
}

// seatList formats ["A5", "A6"] as "seats A5, A6" and ["A5"] as "seat A5".
func seatList(seats []string) string {
	if len(seats) == 1 {
		return "seat " + seats[0]
	}
	return "seats " + strings.Join(seats, ", ")
}

func isOrAre(n int) string {
	if n == 1 {
		return "was"
	}
	return "were"
}
