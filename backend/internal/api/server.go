// Package api turns HTTP requests into store calls and store results
// into JSON responses.
package api

import (
	"log"
	"net/http"
	"time"

	"github.com/Jeevamk/seat-booking/backend/internal/store"
)

// Server holds what the handlers need.
type Server struct {
	store        *store.Store
	holdDuration time.Duration
}

// NewRouter returns the HTTP handler with every route registered.
func NewRouter(st *store.Store, holdDuration time.Duration) http.Handler {
	s := &Server{store: st, holdDuration: holdDuration}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /health", s.health)
	mux.HandleFunc("GET /api/cities", s.listCities)
	mux.HandleFunc("GET /api/theatres", s.listTheatres)
	mux.HandleFunc("GET /api/theatres/{id}/shows", s.listShows)
	mux.HandleFunc("GET /api/shows/{id}/seats", s.getSeatMap)
	mux.HandleFunc("POST /api/shows/{id}/holds", s.holdSeats)
	mux.HandleFunc("POST /api/bookings/{id}/confirm", s.confirmBooking)
	mux.HandleFunc("POST /api/bookings/{id}/release", s.releaseHold)
	mux.HandleFunc("GET /api/bookings", s.listBookings)
	mux.HandleFunc("POST /api/bookings/{id}/cancel", s.cancelBooking)
	mux.HandleFunc("POST /api/admin/shows", s.createShow)
	mux.HandleFunc("POST /api/admin/theatres", s.createTheatre)

	return logRequests(mux)
}

func (s *Server) health(w http.ResponseWriter, r *http.Request) {
	if err := s.store.Ping(r.Context()); err != nil {
		writeError(w, http.StatusServiceUnavailable, "database_unavailable", "Database is not reachable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
}

// logRequests is middleware: it wraps another handler, runs it, and
// logs every request with how long it took.
func logRequests(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		log.Printf("%s %s (%s)", r.Method, r.URL.Path, time.Since(start).Round(time.Millisecond))
	})
}
