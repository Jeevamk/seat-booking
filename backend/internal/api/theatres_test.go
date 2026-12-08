package api

import "testing"

func TestParseLocation(t *testing.T) {
	tests := []struct {
		name     string
		lat, lng string
		wantNil  bool
		wantErr  bool
	}{
		{"no location", "", "", true, false},
		{"valid", "9.98", "76.28", false, false},
		{"negative and edges", "-90", "180", false, false},
		{"only lat", "9.98", "", true, true},
		{"only lng", "", "76.28", true, true},
		{"not a number", "abc", "76.28", true, true},
		{"NaN", "NaN", "76.28", true, true},
		{"lat out of range", "91", "76.28", true, true},
		{"lng out of range", "9.98", "-181", true, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			point, err := parseLocation(tt.lat, tt.lng)
			if (err != nil) != tt.wantErr {
				t.Fatalf("err = %v, want error: %v", err, tt.wantErr)
			}
			if (point == nil) != tt.wantNil {
				t.Fatalf("point = %v, want nil: %v", point, tt.wantNil)
			}
		})
	}
}
