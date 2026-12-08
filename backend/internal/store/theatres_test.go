package store

import (
	"context"
	"math"
	"testing"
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
