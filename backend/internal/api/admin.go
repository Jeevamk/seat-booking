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

type createTheatreRequest struct {
	Name string `json:"name"`
	City string `json:"city"`
	// Pointers, so a missing value can be told apart from 0 (0,0 is a
	// real place in the ocean, not "not given").
	Latitude    *float64 `json:"latitude"`
	Longitude   *float64 `json:"longitude"`
	Rows        int      `json:"rows"`
	SeatsPerRow int      `json:"seats_per_row"`
}

// POST /api/admin/theatres
// Body: {"name": "Aura Cinemas", "city": "Kochi", "latitude": 9.99, "longitude": 76.3, "rows": 8, "seats_per_row": 12}
func (s *Server) createTheatre(w http.ResponseWriter, r *http.Request) {
	var req createTheatreRequest
	if err := readJSON(w, r, &req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid_json", "Request body must be valid JSON.")
		return
	}
	if req.Latitude == nil || req.Longitude == nil {
		writeError(w, http.StatusBadRequest, "invalid_request", "Please give the theatre's latitude and longitude.")
		return
	}

	theatre, err := s.store.CreateTheatre(r.Context(), store.NewTheatre{
		Name:        req.Name,
		City:        req.City,
		Latitude:    *req.Latitude,
		Longitude:   *req.Longitude,
		Rows:        req.Rows,
		SeatsPerRow: req.SeatsPerRow,
	})
	if err != nil {
		writeStoreError(w, err, "not_found", "Not found")
		return
	}
	writeJSON(w, http.StatusCreated, theatre)
}
