package api

import (
	"fmt"
	"net/http"
)

type holdRequest struct {
	SeatIDs []int64 `json:"seat_ids"`
}

type confirmRequest struct {
	HoldToken string `json:"hold_token"`
	Name      string `json:"name"`
	Phone     string `json:"phone"`
}

type releaseRequest struct {
	HoldToken string `json:"hold_token"`
}

type cancelRequest struct {
	Phone string `json:"phone"`
}

// GET /api/bookings?phone=9847012345
func (s *Server) listBookings(w http.ResponseWriter, r *http.Request) {
	phone := r.URL.Query().Get("phone")
	if phone == "" {
		writeError(w, http.StatusBadRequest, "invalid_request", "Please enter your phone number.")
		return
	}
	bookings, err := s.store.ListBookingsByPhone(r.Context(), phone)
	if err != nil {
		writeStoreError(w, err, "", "")
		return
	}
	writeJSON(w, http.StatusOK, bookings)
}

// POST /api/bookings/{id}/cancel
// Body: {"phone": "9847012345"}
func (s *Server) cancelBooking(w http.ResponseWriter, r *http.Request) {
	bookingID, err := pathID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", "Booking id must be a positive number")
		return
	}
	var req cancelRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be valid JSON like {\"phone\": \"9847012345\"}.")
		return
	}

	booking, err := s.store.CancelBooking(r.Context(), bookingID, req.Phone)
	if err != nil {
		writeStoreError(w, err, "booking_not_found", fmt.Sprintf("Booking %d does not exist", bookingID))
		return
	}
	writeJSON(w, http.StatusOK, booking)
}

// POST /api/shows/{id}/holds
// Body: {"seat_ids": [12, 13]}
// Holds the seats for a few minutes and returns the booking and its hold token.
func (s *Server) holdSeats(w http.ResponseWriter, r *http.Request) {
	showID, err := pathID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", "Show id must be a positive number")
		return
	}
	var req holdRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be valid JSON like {\"seat_ids\": [1, 2]}.")
		return
	}

	hold, err := s.store.HoldSeats(r.Context(), showID, req.SeatIDs, s.holdDuration)
	if err != nil {
		writeStoreError(w, err, "show_not_found", fmt.Sprintf("Show %d does not exist", showID))
		return
	}
	writeJSON(w, http.StatusCreated, hold)
}

// POST /api/bookings/{id}/confirm
// Body: {"hold_token": "...", "name": "Asha", "phone": "9847012345"}
func (s *Server) confirmBooking(w http.ResponseWriter, r *http.Request) {
	bookingID, err := pathID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", "Booking id must be a positive number")
		return
	}
	var req confirmRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be valid JSON.")
		return
	}

	booking, err := s.store.ConfirmBooking(r.Context(), bookingID, req.HoldToken, req.Name, req.Phone)
	if err != nil {
		writeStoreError(w, err, "booking_not_found", fmt.Sprintf("Booking %d does not exist", bookingID))
		return
	}
	writeJSON(w, http.StatusOK, booking)
}

// POST /api/bookings/{id}/release
// Body: {"hold_token": "..."}
// Gives held seats back early, for example when the user leaves checkout.
func (s *Server) releaseHold(w http.ResponseWriter, r *http.Request) {
	bookingID, err := pathID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", "Booking id must be a positive number")
		return
	}
	var req releaseRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be valid JSON.")
		return
	}

	if err := s.store.ReleaseHold(r.Context(), bookingID, req.HoldToken); err != nil {
		writeStoreError(w, err, "booking_not_found", fmt.Sprintf("Booking %d does not exist", bookingID))
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
