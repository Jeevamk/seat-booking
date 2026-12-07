package store

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

func TestCreateShow(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	galaxy := theatreID(t, "Galaxy Cinema")
	startsAt := time.Now().AddDate(0, 2, 0).Truncate(time.Hour)

	show, err := st.CreateShow(ctx, NewShow{TheatreID: galaxy, MovieTitle: "  Opening Night  ", StartsAt: startsAt, DurationMinutes: 120})
	if err != nil {
		t.Fatalf("create show: %v", err)
	}
	if show.MovieTitle != "Opening Night" || show.TotalSeats != 100 || show.AvailableSeats != 100 {
		t.Errorf("got title=%q total=%d available=%d", show.MovieTitle, show.TotalSeats, show.AvailableSeats)
	}

	// Starts one hour into the first show: overlaps.
	_, err = st.CreateShow(ctx, NewShow{TheatreID: galaxy, MovieTitle: "Clash", StartsAt: startsAt.Add(time.Hour), DurationMinutes: 120})
	var overlap *ShowOverlapError
	if !errors.As(err, &overlap) {
		t.Fatalf("overlap: want ShowOverlapError, got %v", err)
	}
	if overlap.Existing.ID != show.ID {
		t.Errorf("overlap names show %d, want %d", overlap.Existing.ID, show.ID)
	}

	// Starts exactly when the first show ends: allowed.
	if _, err := st.CreateShow(ctx, NewShow{TheatreID: galaxy, MovieTitle: "Next", StartsAt: startsAt.Add(2 * time.Hour), DurationMinutes: 60}); err != nil {
		t.Errorf("back-to-back show should be allowed, got %v", err)
	}
}

func TestCreateShow_Rejections(t *testing.T) {
	st := newTestStore(t)
	galaxy := theatreID(t, "Galaxy Cinema")
	future := time.Now().AddDate(0, 3, 0)

	tests := []struct {
		name  string
		input NewShow
		check func(error) bool
	}{
		{"in the past", NewShow{TheatreID: galaxy, MovieTitle: "X", StartsAt: time.Now().Add(-time.Hour), DurationMinutes: 120}, isValidationError},
		{"empty title", NewShow{TheatreID: galaxy, MovieTitle: "  ", StartsAt: future, DurationMinutes: 120}, isValidationError},
		{"too short", NewShow{TheatreID: galaxy, MovieTitle: "X", StartsAt: future, DurationMinutes: 10}, isValidationError},
		{"too long", NewShow{TheatreID: galaxy, MovieTitle: "X", StartsAt: future, DurationMinutes: 600}, isValidationError},
		{"over a year ahead", NewShow{TheatreID: galaxy, MovieTitle: "X", StartsAt: time.Now().AddDate(2, 0, 0), DurationMinutes: 120}, isValidationError},
		{"unknown theatre", NewShow{TheatreID: 999999, MovieTitle: "X", StartsAt: future, DurationMinutes: 120}, func(err error) bool { return errors.Is(err, ErrNotFound) }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := st.CreateShow(context.Background(), tt.input)
			if !tt.check(err) {
				t.Errorf("unexpected error: %v", err)
			}
		})
	}
}

// 10 admins create a show in the same slot at the same moment.
// The database constraint must let exactly one through.
func TestCreateShow_ConcurrentSameSlot(t *testing.T) {
	st := newTestStore(t)
	riverside := theatreID(t, "Riverside Theatre")
	slot := time.Now().AddDate(0, 4, 0).Truncate(time.Hour)

	var successes, overlaps atomic.Int32
	var wg sync.WaitGroup
	start := make(chan struct{})
	for i := 0; i < 10; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			_, err := st.CreateShow(context.Background(), NewShow{TheatreID: riverside, MovieTitle: "Race", StartsAt: slot, DurationMinutes: 120})
			var overlap *ShowOverlapError
			switch {
			case err == nil:
				successes.Add(1)
			case errors.As(err, &overlap):
				overlaps.Add(1)
			default:
				t.Errorf("unexpected error: %v", err)
			}
		}()
	}
	close(start)
	wg.Wait()

	if successes.Load() != 1 || overlaps.Load() != 9 {
		t.Fatalf("got %d successes and %d overlaps, want 1 and 9", successes.Load(), overlaps.Load())
	}
}
