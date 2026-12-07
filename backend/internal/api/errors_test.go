package api

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

// Every store error must become the right HTTP status and error code.
func TestWriteStoreError(t *testing.T) {
	tests := []struct {
		name       string
		err        error
		wantStatus int
		wantCode   string
	}{
		{"validation", &store.ValidationError{Message: "Please enter your name."}, http.StatusBadRequest, "invalid_request"},
		{"invalid seats", store.ErrInvalidSeats, http.StatusBadRequest, "invalid_seats"},
		{"not found", store.ErrNotFound, http.StatusNotFound, "thing_not_found"},
		{"wrapped not found", fmt.Errorf("get booking: %w", store.ErrNotFound), http.StatusNotFound, "thing_not_found"},
		{"seats taken", &store.SeatsUnavailableError{Seats: []string{"A5", "A6"}}, http.StatusConflict, "seats_unavailable"},
		{"booking closed", store.ErrBookingClosed, http.StatusConflict, "booking_closed"},
		{"wrong hold token", store.ErrInvalidHoldToken, http.StatusForbidden, "invalid_hold_token"},
		{"hold expired", store.ErrHoldExpired, http.StatusGone, "hold_expired"},
		{"already confirmed", store.ErrAlreadyConfirmed, http.StatusConflict, "already_confirmed"},
		{"wrong phone", store.ErrPhoneMismatch, http.StatusForbidden, "phone_mismatch"},
		{"not confirmed", store.ErrNotConfirmed, http.StatusConflict, "not_confirmed"},
		{"cancel closed", store.ErrCancelClosed, http.StatusConflict, "cancel_closed"},
		{"show overlap", &store.ShowOverlapError{Existing: store.Show{MovieTitle: "Orbit Nine"}}, http.StatusConflict, "show_overlap"},
		{"unknown error", errors.New("connection refused"), http.StatusInternalServerError, "internal_error"},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := httptest.NewRecorder() // a fake ResponseWriter that remembers what was written
			writeStoreError(rec, tt.err, "thing_not_found", "Thing does not exist")

			if rec.Code != tt.wantStatus {
				t.Errorf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			var body errorResponse
			if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
				t.Fatalf("response is not JSON: %v", err)
			}
			if body.Error.Code != tt.wantCode {
				t.Errorf("code = %q, want %q", body.Error.Code, tt.wantCode)
			}
			if body.Error.Message == "" {
				t.Error("message is empty")
			}
		})
	}
}

func TestWriteStoreError_NamesTakenSeats(t *testing.T) {
	rec := httptest.NewRecorder()
	writeStoreError(rec, &store.SeatsUnavailableError{Seats: []string{"A5", "A6"}}, "", "")

	if !strings.Contains(rec.Body.String(), "seats A5, A6 were just taken") {
		t.Errorf("message should name the seats, got %s", rec.Body.String())
	}
}

// Database details must never reach the browser.
func TestWriteStoreError_HidesInternalDetails(t *testing.T) {
	rec := httptest.NewRecorder()
	writeStoreError(rec, errors.New(`relation "show_seats" does not exist`), "", "")

	if strings.Contains(rec.Body.String(), "show_seats") {
		t.Errorf("internal error leaked to the user: %s", rec.Body.String())
	}
}

func TestPathID(t *testing.T) {
	tests := []struct {
		value   string
		want    int64
		wantErr bool
	}{
		{"5", 5, false},
		{"0", 0, true},
		{"-3", 0, true},
		{"abc", 0, true},
		{"1.5", 0, true},
	}
	for _, tt := range tests {
		t.Run(tt.value, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, "/api/shows/x/seats", nil)
			req.SetPathValue("id", tt.value)
			got, err := pathID(req, "id")
			if (err != nil) != tt.wantErr || got != tt.want {
				t.Errorf("pathID(%q) = (%d, %v), want (%d, error=%v)", tt.value, got, err, tt.want, tt.wantErr)
			}
		})
	}
}
