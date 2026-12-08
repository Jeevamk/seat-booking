package api

import (
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"

	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

// GET /api/theatres?city=Kochi&lat=9.98&lng=76.28  (all parameters optional)
func (s *Server) listTheatres(w http.ResponseWriter, r *http.Request) {
	query := r.URL.Query()
	near, err := parseLocation(query.Get("lat"), query.Get("lng"))
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid_location", err.Error())
		return
	}

	theatres, err := s.store.ListTheatres(r.Context(), store.TheatreFilter{
		City: strings.TrimSpace(query.Get("city")),
		Near: near,
	})
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, theatres)
}

// GET /api/cities
func (s *Server) listCities(w http.ResponseWriter, r *http.Request) {
	cities, err := s.store.ListCities(r.Context())
	if err != nil {
		writeInternalError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, cities)
}

// parseLocation reads the optional lat/lng query parameters.
// Both empty: no location (nil). Only one, not a number, or out of range: error.
func parseLocation(rawLat, rawLng string) (*store.Point, error) {
	if rawLat == "" && rawLng == "" {
		return nil, nil
	}
	if rawLat == "" || rawLng == "" {
		return nil, errors.New("Send both lat and lng, or neither")
	}
	lat, err1 := strconv.ParseFloat(rawLat, 64)
	lng, err2 := strconv.ParseFloat(rawLng, 64)
	if err1 != nil || err2 != nil || math.IsNaN(lat) || math.IsNaN(lng) {
		return nil, errors.New("lat and lng must be numbers")
	}
	if lat < -90 || lat > 90 || lng < -180 || lng > 180 {
		return nil, errors.New("lat must be between -90 and 90, lng between -180 and 180")
	}
	return &store.Point{Lat: lat, Lng: lng}, nil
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
