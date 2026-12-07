package store

// Shared setup for the tests that need a real PostgreSQL database.
//
// They run only when TEST_DATABASE_URL is set, for example:
//
//	TEST_DATABASE_URL=postgres://seatbooking:seatbooking@localhost:5433/seatbooking_test?sslmode=disable go test ./...
//
// The test database is created if it does not exist, emptied, and
// migrated (with seed data) at the start of every run.

import (
	"context"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/Jeevamk/seat-booking/backend/internal/db"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

const testHold = 5 * time.Minute

var testPool *pgxpool.Pool

// TestMain runs once before all tests of this package.
func TestMain(m *testing.M) {
	if url := os.Getenv("TEST_DATABASE_URL"); url != "" {
		pool, err := setupTestDB(context.Background(), url)
		if err != nil {
			fmt.Fprintln(os.Stderr, "test database setup failed:", err)
			os.Exit(1)
		}
		testPool = pool
	}

	code := m.Run()

	if testPool != nil {
		testPool.Close()
	}
	os.Exit(code)
}

func setupTestDB(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		return nil, err
	}
	// Safety: the setup deletes everything in this database, so never
	// let it touch the real one by mistake.
	name := cfg.ConnConfig.Database
	if !strings.HasSuffix(name, "_test") {
		return nil, fmt.Errorf("refusing to use database %q: its name must end in _test because the tests delete its data", name)
	}
	if err := createDatabaseIfMissing(ctx, cfg.ConnConfig, name); err != nil {
		return nil, err
	}

	// More connections than the default, so the concurrency tests really
	// run many transactions at the same time.
	cfg.MaxConns = 25
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, err
	}

	// Start every run from an empty database.
	if _, err := pool.Exec(ctx, `DROP SCHEMA public CASCADE; CREATE SCHEMA public;`); err != nil {
		pool.Close()
		return nil, fmt.Errorf("reset schema: %w", err)
	}
	if err := db.Migrate(ctx, pool); err != nil {
		pool.Close()
		return nil, err
	}
	return pool, nil
}

// createDatabaseIfMissing connects to the built-in "postgres" database
// and creates the test database on first use.
func createDatabaseIfMissing(ctx context.Context, connCfg *pgx.ConnConfig, name string) error {
	adminCfg := connCfg.Copy()
	adminCfg.Database = "postgres"
	conn, err := pgx.ConnectConfig(ctx, adminCfg)
	if err != nil {
		return fmt.Errorf("connect to postgres database: %w", err)
	}
	defer conn.Close(ctx)

	var exists bool
	if err := conn.QueryRow(ctx,
		`SELECT EXISTS (SELECT 1 FROM pg_database WHERE datname = $1)`, name,
	).Scan(&exists); err != nil {
		return err
	}
	if exists {
		return nil
	}
	_, err = conn.Exec(ctx, "CREATE DATABASE "+pgx.Identifier{name}.Sanitize())
	return err
}

// newTestStore returns a Store on the test database, or skips the test
// when no test database is configured.
func newTestStore(t *testing.T) *Store {
	t.Helper()
	if testPool == nil {
		t.Skip("TEST_DATABASE_URL is not set; skipping database test")
	}
	return New(testPool)
}

func theatreID(t *testing.T, name string) int64 {
	t.Helper()
	var id int64
	if err := testPool.QueryRow(context.Background(),
		`SELECT id FROM theatres WHERE name = $1`, name).Scan(&id); err != nil {
		t.Fatalf("find theatre %q: %v", name, err)
	}
	return id
}

var testShowCount int

// newTestShow creates a new show in Galaxy Cinema (100 seats), a month
// ahead, so every test gets its own untouched seats.
// It returns the show id and its seat ids in seat id order.
func newTestShow(t *testing.T, st *Store) (int64, []int64) {
	t.Helper()
	testShowCount++
	startsAt := time.Now().AddDate(0, 1, 0).Truncate(time.Hour).Add(time.Duration(testShowCount) * 4 * time.Hour)

	show, err := st.CreateShow(context.Background(), NewShow{
		TheatreID:       theatreID(t, "Galaxy Cinema"),
		MovieTitle:      t.Name(),
		StartsAt:        startsAt,
		DurationMinutes: 120,
	})
	if err != nil {
		t.Fatalf("create test show: %v", err)
	}

	rows, err := testPool.Query(context.Background(),
		`SELECT seat_id FROM show_seats WHERE show_id = $1 ORDER BY seat_id`, show.ID)
	if err != nil {
		t.Fatalf("list seats: %v", err)
	}
	seatIDs, err := pgx.CollectRows(rows, pgx.RowTo[int64])
	if err != nil {
		t.Fatalf("list seats: %v", err)
	}
	return show.ID, seatIDs
}

var startedShowCount int

// startShowNow moves a show into the past, so it has already started.
// Each call uses a different day, because two shows in the same theatre
// may not overlap (the shows_no_overlap constraint would reject it).
func startShowNow(t *testing.T, showID int64) {
	t.Helper()
	startedShowCount++
	if _, err := testPool.Exec(context.Background(), `
		UPDATE shows
		SET starts_at = now() - make_interval(days => $2),
		    ends_at   = now() - make_interval(days => $2) + interval '2 hours'
		WHERE id = $1`, showID, startedShowCount); err != nil {
		t.Fatalf("move show into the past: %v", err)
	}
}

// expireHold makes a hold run out now, instead of waiting 5 minutes.
func expireHold(t *testing.T, bookingID int64) {
	t.Helper()
	ctx := context.Background()
	if _, err := testPool.Exec(ctx,
		`UPDATE bookings SET hold_expires_at = now() - interval '1 second' WHERE id = $1`, bookingID); err != nil {
		t.Fatalf("expire booking: %v", err)
	}
	if _, err := testPool.Exec(ctx, `
		UPDATE show_seats SET hold_expires_at = now() - interval '1 second'
		WHERE booking_id = $1 AND status = 'held'`, bookingID); err != nil {
		t.Fatalf("expire seats: %v", err)
	}
}

// seatStatus returns what the seat map would show for one seat.
func seatStatus(t *testing.T, showID, seatID int64) string {
	t.Helper()
	var status string
	if err := testPool.QueryRow(context.Background(), `
		SELECT CASE WHEN `+seatIsFree+` THEN 'available' ELSE ss.status END
		FROM show_seats ss
		WHERE ss.show_id = $1 AND ss.seat_id = $2`, showID, seatID).Scan(&status); err != nil {
		t.Fatalf("seat status: %v", err)
	}
	return status
}

func mustHold(t *testing.T, st *Store, showID int64, seatIDs ...int64) Hold {
	t.Helper()
	hold, err := st.HoldSeats(context.Background(), showID, seatIDs, testHold)
	if err != nil {
		t.Fatalf("hold seats %v: %v", seatIDs, err)
	}
	return hold
}

func mustConfirm(t *testing.T, st *Store, hold Hold, phone string) Booking {
	t.Helper()
	booking, err := st.ConfirmBooking(context.Background(), hold.Booking.ID, hold.HoldToken, "Test User", phone)
	if err != nil {
		t.Fatalf("confirm booking %d: %v", hold.Booking.ID, err)
	}
	return booking
}
