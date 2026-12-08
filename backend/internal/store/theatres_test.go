package store

import (
	"context"
	"errors"
	"math"
	"testing"
	"time"
)

func TestListTheatresByCity(t *testing.T) {
	st := newTestStore(t)

	all, err := st.ListTheatres(context.Background(), TheatreFilter{})
	if err != nil {
		t.Fatal(err)
	}
	if len(all) < 6 {
		t.Fatalf("got %d theatres, want at least the 6 seeded ones", len(all))
	}
	for _, th := range all {
		if th.DistanceKm != nil {
			t.Errorf("%s has a distance although no location was given", th.Name)
		}
	}

	// Case-insensitive, only that city.
	kochi, err := st.ListTheatres(context.Background(), TheatreFilter{City: "kochi"})
	if err != nil {
		t.Fatal(err)
	}
	if len(kochi) != 2 {
		t.Fatalf("got %d theatres in Kochi, want 2", len(kochi))
	}
	for _, th := range kochi {
		if th.City != "Kochi" {
			t.Errorf("city filter returned %s in %s", th.Name, th.City)
		}
	}

	none, err := st.ListTheatres(context.Background(), TheatreFilter{City: "Atlantis"})
	if err != nil {
		t.Fatal(err)
	}
	if len(none) != 0 {
		t.Errorf("unknown city returned %d theatres, want an empty list", len(none))
	}
}

func TestListTheatresNearestFirst(t *testing.T) {
	st := newTestStore(t)

	// Kozhikode beach: both Kozhikode theatres are a few km away,
	// Thiruvananthapuram is about 350 km south.
	near := &Point{Lat: 11.2550, Lng: 75.7750}
	theatres, err := st.ListTheatres(context.Background(), TheatreFilter{Near: near})
	if err != nil {
		t.Fatal(err)
	}

	if theatres[0].City != "Kozhikode" || theatres[1].City != "Kozhikode" {
		t.Errorf("nearest theatres are %s and %s, want both in Kozhikode", theatres[0].City, theatres[1].City)
	}
	for i, th := range theatres {
		if th.DistanceKm == nil {
			t.Fatalf("%s has no distance", th.Name)
		}
		if i > 0 && *th.DistanceKm < *theatres[i-1].DistanceKm {
			t.Errorf("not sorted: %s (%.1f km) after %s (%.1f km)",
				th.Name, *th.DistanceKm, theatres[i-1].Name, *theatres[i-1].DistanceKm)
		}
	}
	if d := *theatres[0].DistanceKm; d > 5 {
		t.Errorf("nearest theatre is %.1f km away, want under 5 km", d)
	}

	// Riverside Theatre's own coordinates: distance 0, not NaN.
	exact := &Point{Lat: 8.5241, Lng: 76.9366}
	theatres, err = st.ListTheatres(context.Background(), TheatreFilter{Near: exact})
	if err != nil {
		t.Fatal(err)
	}
	if theatres[0].Name != "Riverside Theatre" || math.Abs(*theatres[0].DistanceKm) > 0.001 {
		t.Errorf("got %s at %.3f km, want Riverside Theatre at 0 km", theatres[0].Name, *theatres[0].DistanceKm)
	}
}

func TestListCities(t *testing.T) {
	st := newTestStore(t)

	cities, err := st.ListCities(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	want := []string{"Kochi", "Kozhikode", "Thiruvananthapuram"}
	if len(cities) != len(want) {
		t.Fatalf("got %d cities, want %d", len(cities), len(want))
	}
	for i, c := range cities {
		if c.Name != want[i] || c.Theatres != 2 {
			t.Errorf("city %d = %s with %d theatres, want %s with 2", i, c.Name, c.Theatres, want[i])
		}
	}
}

func TestCreateTheatre(t *testing.T) {
	st := newTestStore(t)
	ctx := context.Background()

	created, err := st.CreateTheatre(ctx, NewTheatre{
		Name: "  Aura Cinemas  ", City: "kochi", Latitude: 9.99, Longitude: 76.31, Rows: 4, SeatsPerRow: 6,
	})
	if err != nil {
		t.Fatalf("create theatre: %v", err)
	}
	// Remove it again so the city tests keep seeing 2 theatres per city.
	t.Cleanup(func() {
		testPool.Exec(ctx, `DELETE FROM seats WHERE theatre_id = $1`, created.ID)
		testPool.Exec(ctx, `DELETE FROM theatres WHERE id = $1`, created.ID)
	})

	if created.Name != "Aura Cinemas" || created.TotalSeats != 24 {
		t.Errorf("got name=%q seats=%d, want Aura Cinemas with 24 seats", created.Name, created.TotalSeats)
	}
	if created.City != "Kochi" {
		t.Errorf("city = %q, want the existing spelling Kochi", created.City)
	}

	// The layout: rows A-D, seats 1-6 in each.
	var rows, maxSeat int
	if err := testPool.QueryRow(ctx,
		`SELECT count(DISTINCT row_label), max(seat_number) FROM seats WHERE theatre_id = $1`, created.ID,
	).Scan(&rows, &maxSeat); err != nil {
		t.Fatal(err)
	}
	if rows != 4 || maxSeat != 6 {
		t.Errorf("got %d rows and %d seats per row, want 4 and 6", rows, maxSeat)
	}

	// Shows can be added to the new theatre straight away.
	if _, err := st.CreateShow(ctx, NewShow{TheatreID: created.ID, MovieTitle: "First", StartsAt: time.Now().AddDate(0, 5, 0).Truncate(time.Hour), DurationMinutes: 90}); err != nil {
		t.Errorf("show in new theatre: %v", err)
	} else {
		t.Cleanup(func() {
			testPool.Exec(ctx, `DELETE FROM show_seats WHERE show_id IN (SELECT id FROM shows WHERE theatre_id = $1)`, created.ID)
			testPool.Exec(ctx, `DELETE FROM shows WHERE theatre_id = $1`, created.ID)
		})
	}

	// Same name again, even with other capitals in the city: rejected.
	_, err = st.CreateTheatre(ctx, NewTheatre{Name: "Aura Cinemas", City: "Kochi", Latitude: 9.9, Longitude: 76.3, Rows: 2, SeatsPerRow: 4})
	if !errors.Is(err, ErrTheatreExists) {
		t.Errorf("duplicate name: want ErrTheatreExists, got %v", err)
	}
}

func TestCreateTheatre_Rejections(t *testing.T) {
	st := newTestStore(t)
	ok := NewTheatre{Name: "Valid", City: "Kochi", Latitude: 10, Longitude: 76, Rows: 5, SeatsPerRow: 10}

	tests := []struct {
		name   string
		change func(*NewTheatre)
	}{
		{"empty name", func(n *NewTheatre) { n.Name = "  " }},
		{"empty city", func(n *NewTheatre) { n.City = "" }},
		{"latitude out of range", func(n *NewTheatre) { n.Latitude = 91 }},
		{"longitude out of range", func(n *NewTheatre) { n.Longitude = -181 }},
		{"latitude NaN", func(n *NewTheatre) { n.Latitude = math.NaN() }},
		{"no rows", func(n *NewTheatre) { n.Rows = 0 }},
		{"more rows than letters", func(n *NewTheatre) { n.Rows = 27 }},
		{"one seat per row", func(n *NewTheatre) { n.SeatsPerRow = 1 }},
		{"too many seats per row", func(n *NewTheatre) { n.SeatsPerRow = 31 }},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := ok
			tt.change(&in)
			if _, err := st.CreateTheatre(context.Background(), in); !isValidationError(err) {
				t.Errorf("want a validation error, got %v", err)
			}
		})
	}
}
