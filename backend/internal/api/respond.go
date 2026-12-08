package api

import (
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
)

// Every error response has the same shape, so the frontend can always
// read error.code (for logic) and error.message (to show the user):
//
//	{"error": {"code": "show_not_found", "message": "Show 99 does not exist"}}
type errorResponse struct {
	Error errorDetail `json:"error"`
}

type errorDetail struct {
	Code    string `json:"code"`
	Message string `json:"message"`
	// Details carries extra data for some errors, such as which seats
	// were taken. Left out of the JSON when empty.
	Details any `json:"details,omitempty"`
}

// writeJSON sends data as a JSON response with the given status code.
func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(data); err != nil {
		log.Printf("write response: %v", err)
	}
}

// writeError sends an error response in the shared format.
func writeError(w http.ResponseWriter, status int, code, message string) {
	writeErrorDetails(w, status, code, message, nil)
}

func writeErrorDetails(w http.ResponseWriter, status int, code, message string, details any) {
	writeJSON(w, status, errorResponse{Error: errorDetail{Code: code, Message: message, Details: details}})
}

// writeInternalError logs the real error for us and sends the user a
// generic message, so database details never leak to the browser.
func writeInternalError(w http.ResponseWriter, err error) {
	log.Printf("internal error: %v", err)
	writeError(w, http.StatusInternalServerError, "internal_error",
		"Something went wrong on our side. Please try again.")
}

var errInvalidID = errors.New("invalid id")

// pathID reads a positive whole number from the URL, for example the
// 5 in /api/shows/5/seats when the route is /api/shows/{id}/seats.
func pathID(r *http.Request, name string) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue(name), 10, 64)
	if err != nil || id <= 0 {
		return 0, errInvalidID
	}
	return id, nil
}

// readJSON decodes the request body into dst. It rejects bodies over
// 1 MB and fields we do not know, so typos like "seatIds" fail loudly
// instead of being silently ignored.
func readJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	return decoder.Decode(dst)
}
