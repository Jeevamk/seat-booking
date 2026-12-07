package api

import (
	"fmt"
	"net/http"
	"time"

	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

type createShowRequest struct {
	TheatreID       int64  `json:"theatre_id"`
	MovieTitle      string `json:"movie_title"`
	StartsAt        string `json:"starts_at"` // e.g. "2026-12-10T18:30:00+05:30"
	DurationMinutes int    `json:"duration_minutes"`
}

// POST /api/admin/shows
// The admin screen is an open page: login is out of scope for this project.
func (s *Server) createShow(w http.ResponseWriter, r *http.Request) {
	var req createShowRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be valid JSON.")
		return
	}
	if req.TheatreID <= 0 {
		writeError(w, http.StatusBadRequest, "invalid_request", "Please choose a theatre.")
		return
	}
	// starts_at is read as text and parsed here, so a bad value gets a
	// helpful message instead of a generic "invalid JSON".
	startsAt, err := time.Parse(time.RFC3339, req.StartsAt)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_request",
			"starts_at must be a date and time with a time zone, like 2026-12-10T18:30:00+05:30.")
		return
	}

	show, err := s.store.CreateShow(r.Context(), store.NewShow{
		TheatreID:       req.TheatreID,
		MovieTitle:      req.MovieTitle,
		StartsAt:        startsAt,
		DurationMinutes: req.DurationMinutes,
	})
	if err != nil {
		writeStoreError(w, err, "theatre_not_found", fmt.Sprintf("Theatre %d does not exist", req.TheatreID))
		return
	}
	writeJSON(w, http.StatusCreated, show)
}
