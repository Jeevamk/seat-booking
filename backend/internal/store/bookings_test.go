package store

import (
	"context"
	"errors"
	"sync"
	"sync/atomic"
	"testing"
)

// ---------- Concurrency ----------

// 50 users try to hold the same seat at the same moment.
// Exactly one must win; the other 49 must get "seats unavailable".
func TestHoldSeats_ManyUsersSameSeat(t *testing.T) {
	st := newTestStore(t)
	showID, seats := newTestShow(t, st)

	const users = 50
	var successes, conflicts atomic.Int32
	var wg sync.WaitGroup
	start := make(chan struct{})

	for i := 0; i < users; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start // wait so that all goroutines start together
			_, err := st.HoldSeats(context.Background(), showID, []int64{seats[0]}, testHold)

			var unavailable *SeatsUnavailableError
			switch {
			case err == nil:
				successes.Add(1)
			case errors.As(err, &unavailable):
				conflicts.Add(1)
			default:
				t.Errorf("unexpected error: %v", err)
			}
		}()
	}
	close(start)
	wg.Wait()

	if successes.Load() != 1 || conflicts.Load() != users-1 {
		t.Fatalf("got %d successes and %d conflicts, want 1 and %d",
			successes.Load(), conflicts.Load(), users-1)
	}
}

// 30 users each want two neighbouring seats (user i wants seats i and
// i+1), half of them listing the seats in reverse order. Neighbours
// collide. Nobody may deadlock or get an unexpected error, and no seat
// may end up in two holds.
func TestHoldSeats_OverlappingRequestsNoDeadlock(t *testing.T) {
	st := newTestStore(t)
	showID, seats := newTestShow(t, st)

	const users = 30
	var successes, conflicts atomic.Int32
	var wg sync.WaitGroup
	start := make(chan struct{})

	for i := 0; i < users; i++ {
		pair := []int64{seats[i], seats[i+1]}
		if i%2 == 1 {
			pair = []int64{seats[i+1], seats[i]}
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			<-start
			_, err := st.HoldSeats(context.Background(), showID, pair, testHold)

			var unavailable *SeatsUnavailableError
			switch {
			case err == nil:
				successes.Add(1)
			case errors.As(err, &unavailable):
				conflicts.Add(1)
			default:
				t.Errorf("unexpected error (deadlock?): %v", err)
			}
		}()
	}
	close(start)
	wg.Wait()

	var heldSeats int32
	if err := testPool.QueryRow(context.Background(),
		`SELECT count(*) FROM show_seats WHERE show_id = $1 AND status = 'held'`, showID,
	).Scan(&heldSeats); err != nil {
		t.Fatal(err)
	}
	if successes.Load()+conflicts.Load() != users {
		t.Errorf("%d successes + %d conflicts, want %d in total", successes.Load(), conflicts.Load(), users)
	}
	if heldSeats != 2*successes.Load() {
		t.Errorf("%d seats held, want 2 x %d successful holds", heldSeats, successes.Load())
	}
}

// ---------- Holding seats ----------

// If one of the requested seats is taken, nothing is held.
func TestHoldSeats_AllOrNothing(t *testing.T) {
	st := newTestStore(t)
	showID, seats := newTestShow(t, st)
	mustHold(t, st, showID, seats[0])

	_, err := st.HoldSeats(context.Background(), showID, []int64{seats[0], seats[1]}, testHold)

	var unavailable *SeatsUnavailableError
	if !errors.As(err, &unavailable) {
		t.Fatalf("want SeatsUnavailableError, got %v", err)
	}
	if len(unavailable.Seats) != 1 {
		t.Errorf("want 1 unavailable seat, got %v", unavailable.Seats)
	}
	if got := seatStatus(t, showID, seats[1]); got != "available" {
		t.Errorf("second seat is %q, want it still available", got)
	}
}

func TestHoldSeats_Rejections(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)

	// A seat of another theatre: Starlight Talkies has different seats.
	var foreignSeat int64
	if err := testPool.QueryRow(ctx, `
		SELECT min(se.id) FROM seats se JOIN theatres t ON t.id = se.theatre_id
		WHERE t.name = 'Starlight Talkies'`).Scan(&foreignSeat); err != nil {
		t.Fatal(err)
	}

	startedShowID, startedSeats := newTestShow(t, st)
	startShowNow(t, startedShowID)

	tests := []struct {
		name    string
		showID  int64
		seatIDs []int64
		check   func(error) bool
	}{
		{"seat of another theatre", showID, []int64{foreignSeat}, func(err error) bool { return errors.Is(err, ErrInvalidSeats) }},
		{"show does not exist", 999999, []int64{seats[0]}, func(err error) bool { return errors.Is(err, ErrNotFound) }},
		{"show already started", startedShowID, []int64{startedSeats[0]}, func(err error) bool { return errors.Is(err, ErrBookingClosed) }},
		{"no seats", showID, []int64{}, isValidationError},
		{"same seat twice", showID, []int64{seats[0], seats[0]}, isValidationError},
		{"too many seats", showID, seats[:MaxSeatsPerBooking+1], isValidationError},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			_, err := st.HoldSeats(ctx, tt.showID, tt.seatIDs, testHold)
			if !tt.check(err) {
				t.Errorf("unexpected error: %v", err)
			}
		})
	}
}

func isValidationError(err error) bool {
	var validationErr *ValidationError
	return errors.As(err, &validationErr)
}

// ---------- Confirming ----------

func TestConfirmBooking(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)
	hold := mustHold(t, st, showID, seats[0], seats[1])

	_, err := st.ConfirmBooking(ctx, hold.Booking.ID, "00000000-0000-0000-0000-000000000000", "Asha", "9847012345")
	if !errors.Is(err, ErrInvalidHoldToken) {
		t.Fatalf("wrong token: want ErrInvalidHoldToken, got %v", err)
	}

	booking, err := st.ConfirmBooking(ctx, hold.Booking.ID, hold.HoldToken, "  Asha  ", "+91 98470-12345")
	if err != nil {
		t.Fatalf("confirm: %v", err)
	}
	if booking.Status != "confirmed" || booking.CustomerName != "Asha" || booking.CustomerPhone != "9847012345" {
		t.Errorf("got status=%q name=%q phone=%q", booking.Status, booking.CustomerName, booking.CustomerPhone)
	}
	if got := seatStatus(t, showID, seats[0]); got != "booked" {
		t.Errorf("seat is %q, want booked", got)
	}

	// A double click sends confirm twice: the second call must succeed too.
	again, err := st.ConfirmBooking(ctx, hold.Booking.ID, hold.HoldToken, "Asha", "9847012345")
	if err != nil || again.Status != "confirmed" {
		t.Errorf("second confirm: status=%q err=%v", again.Status, err)
	}
}

// User A's hold expires, user B takes the seat, then A clicks Confirm.
// A must be refused and B must keep the seat.
func TestConfirmBooking_ExpiredHoldTakenByAnotherUser(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)

	holdA := mustHold(t, st, showID, seats[0])
	expireHold(t, holdA.Booking.ID)

	holdB := mustHold(t, st, showID, seats[0]) // B can take the expired seat

	_, err := st.ConfirmBooking(ctx, holdA.Booking.ID, holdA.HoldToken, "User A", "9000000001")
	if !errors.Is(err, ErrHoldExpired) {
		t.Fatalf("A confirm: want ErrHoldExpired, got %v", err)
	}
	bookingB := mustConfirm(t, st, holdB, "9000000002")

	var owner int64
	if err := testPool.QueryRow(ctx,
		`SELECT booking_id FROM show_seats WHERE show_id = $1 AND seat_id = $2`, showID, seats[0],
	).Scan(&owner); err != nil {
		t.Fatal(err)
	}
	if owner != bookingB.ID {
		t.Errorf("seat belongs to booking %d, want B's booking %d", owner, bookingB.ID)
	}
}

func TestConfirmBooking_InvalidCustomer(t *testing.T) {
	st := newTestStore(t)
	showID, seats := newTestShow(t, st)
	hold := mustHold(t, st, showID, seats[0])

	_, err := st.ConfirmBooking(context.Background(), hold.Booking.ID, hold.HoldToken, "Asha", "12345")
	if !isValidationError(err) {
		t.Errorf("bad phone: want ValidationError, got %v", err)
	}
	_, err = st.ConfirmBooking(context.Background(), hold.Booking.ID, hold.HoldToken, " ", "9847012345")
	if !isValidationError(err) {
		t.Errorf("empty name: want ValidationError, got %v", err)
	}
}

// ---------- Releasing and expiring ----------

func TestReleaseHold(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)
	hold := mustHold(t, st, showID, seats[0])

	if err := st.ReleaseHold(ctx, hold.Booking.ID, "wrong-token"); !errors.Is(err, ErrInvalidHoldToken) {
		t.Errorf("wrong token: want ErrInvalidHoldToken, got %v", err)
	}
	if err := st.ReleaseHold(ctx, hold.Booking.ID, hold.HoldToken); err != nil {
		t.Fatalf("release: %v", err)
	}
	if got := seatStatus(t, showID, seats[0]); got != "available" {
		t.Errorf("seat is %q after release, want available", got)
	}
	if err := st.ReleaseHold(ctx, hold.Booking.ID, hold.HoldToken); err != nil {
		t.Errorf("second release should do nothing, got %v", err)
	}
}

func TestExpireHolds(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)
	hold := mustHold(t, st, showID, seats[0], seats[1])
	expireHold(t, hold.Booking.ID)

	freed, err := st.ExpireHolds(ctx)
	if err != nil {
		t.Fatalf("expire holds: %v", err)
	}
	if freed < 2 {
		t.Errorf("freed %d seats, want at least 2", freed)
	}

	booking, err := st.GetBooking(ctx, hold.Booking.ID)
	if err != nil {
		t.Fatal(err)
	}
	if booking.Status != "expired" {
		t.Errorf("booking status %q, want expired", booking.Status)
	}
	var dbStatus string
	if err := testPool.QueryRow(ctx,
		`SELECT status FROM show_seats WHERE show_id = $1 AND seat_id = $2`, showID, seats[0],
	).Scan(&dbStatus); err != nil {
		t.Fatal(err)
	}
	if dbStatus != "available" {
		t.Errorf("seat row status %q, want available", dbStatus)
	}
}

// ---------- My bookings and cancelling ----------

func TestCancelBooking(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)
	booking := mustConfirm(t, st, mustHold(t, st, showID, seats[0], seats[1]), "9811111111")

	if _, err := st.CancelBooking(ctx, booking.ID, "9822222222"); !errors.Is(err, ErrPhoneMismatch) {
		t.Errorf("wrong phone: want ErrPhoneMismatch, got %v", err)
	}

	cancelled, err := st.CancelBooking(ctx, booking.ID, "+91 98111 11111")
	if err != nil {
		t.Fatalf("cancel: %v", err)
	}
	if cancelled.Status != "cancelled" || cancelled.CanCancel {
		t.Errorf("got status=%q can_cancel=%v", cancelled.Status, cancelled.CanCancel)
	}
	if len(cancelled.Seats) != 2 {
		t.Errorf("cancelled booking should still list its 2 seats, got %v", cancelled.Seats)
	}

	// The seats are free again: someone else can book them.
	mustConfirm(t, st, mustHold(t, st, showID, seats[0], seats[1]), "9833333333")

	if _, err := st.CancelBooking(ctx, booking.ID, "9811111111"); err != nil {
		t.Errorf("second cancel should succeed, got %v", err)
	}
}

func TestCancelBooking_AfterShowStarted(t *testing.T) {
	st := newTestStore(t)
	showID, seats := newTestShow(t, st)
	booking := mustConfirm(t, st, mustHold(t, st, showID, seats[0]), "9844444444")
	startShowNow(t, showID)

	_, err := st.CancelBooking(context.Background(), booking.ID, "9844444444")
	if !errors.Is(err, ErrCancelClosed) {
		t.Fatalf("want ErrCancelClosed, got %v", err)
	}
}

func TestListBookingsByPhone(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()
	showID, seats := newTestShow(t, st)
	mustConfirm(t, st, mustHold(t, st, showID, seats[0]), "9855555555")
	mustConfirm(t, st, mustHold(t, st, showID, seats[1]), "9855555555")
	mustConfirm(t, st, mustHold(t, st, showID, seats[2]), "9866666666")

	bookings, err := st.ListBookingsByPhone(ctx, "+91 98555-55555")
	if err != nil {
		t.Fatal(err)
	}
	if len(bookings) != 2 {
		t.Errorf("got %d bookings, want 2", len(bookings))
	}

	none, err := st.ListBookingsByPhone(ctx, "9877777777")
	if err != nil || none == nil || len(none) != 0 {
		t.Errorf("unknown phone: want an empty (not nil) list, got %v, %v", none, err)
	}
}
