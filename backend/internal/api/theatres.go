package api

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

// GET /api/theatres
func (s *Server) listTheatres(w http.ResponseWriter, r *http.Request) {
	theatres, err := s.store.ListTheatres(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, theatres)
}

// GET /api/theatres/{id}/shows
func (s *Server) listShows(w http.ResponseWriter, r *http.Request) {
	theatreID, err := pathID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", "Theatre id must be a positive number")
		return
	}

	theatre, err := s.store.GetTheatre(r.Context(), theatreID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "theatre_not_found",
			fmt.Sprintf("Theatre %d does not exist", theatreID))
		return
	}
	if err != nil {
		writeInternalError(w, err)
		return
	}

	shows, err := s.store.ListUpcomingShows(r.Context(), theatreID)
	if err != nil {
		writeInternalError(w, err)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"theatre": theatre,
		"shows":   shows,
	})
}

// GET /api/shows/{id}/seats
func (s *Server) getSeatMap(w http.ResponseWriter, r *http.Request) {
	showID, err := pathID(r, "id")
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_id", "Show id must be a positive number")
		return
	}

	seatMap, err := s.store.GetSeatMap(r.Context(), showID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "show_not_found",
			fmt.Sprintf("Show %d does not exist", showID))
		return
	}
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, seatMap)
}
