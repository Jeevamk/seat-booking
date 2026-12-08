package store

import (
	"errors"
	"strings"
	"testing"
)

func TestNormalizePhone(t *testing.T) {
	tests := []struct {
		input  string
		want   string
		wantOK bool
	}{
		{"9847012345", "9847012345", true},
		{"98470 12345", "9847012345", true},
		{"+91 98470-12345", "9847012345", true},
		{"919847012345", "9847012345", true},
		{"09847012345", "9847012345", true},
		{"(984) 701-2345", "9847012345", true},
		{"12345", "", false},          // too short
		{"98470123456789", "", false}, // too long
		{"98470abc45", "", false},     // letters
		{"", "", false},
	}
	for _, tt := range tests {
		t.Run(tt.input, func(t *testing.T) {
			got, ok := NormalizePhone(tt.input)
			if got != tt.want || ok != tt.wantOK {
				t.Errorf("NormalizePhone(%q) = (%q, %v), want (%q, %v)", tt.input, got, ok, tt.want, tt.wantOK)
			}
		})
	}
}

func TestValidateSeatIDs(t *testing.T) {
	tests := []struct {
		name    string
		seatIDs []int64
		wantErr bool
	}{
		{"one seat", []int64{1}, false},
		{"ten seats", []int64{1, 2, 3, 4, 5, 6, 7, 8, 9, 10}, false},
		{"no seats", []int64{}, true},
		{"eleven seats", []int64{1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11}, true},
		{"same seat twice", []int64{4, 4}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := validateSeatIDs(tt.seatIDs)
			var validationErr *ValidationError
			if tt.wantErr && !errors.As(err, &validationErr) {
				t.Errorf("want a ValidationError, got %v", err)
			}
			if !tt.wantErr && err != nil {
				t.Errorf("want no error, got %v", err)
			}
		})
	}
}

func TestValidateCustomer(t *testing.T) {
	tests := []struct {
		name     string
		input    string
		wantName string
		wantErr  bool
	}{
		{"normal name", "Asha", "Asha", false},
		{"spaces are trimmed", "  Asha Menon  ", "Asha Menon", false},
		{"malayalam name counts letters, not bytes", "ജീവ", "ജീവ", false},
		{"one letter", "A", "", true},
		{"only spaces", "   ", "", true},
		{"too long", strings.Repeat("a", 101), "", true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			name, phone, err := validateCustomer(tt.input, "9847012345")
			if tt.wantErr {
				if err == nil {
					t.Errorf("want an error for name %q", tt.input)
				}
				return
			}
			if err != nil {
				t.Fatalf("unexpected error: %v", err)
			}
			if name != tt.wantName || phone != "9847012345" {
				t.Errorf("got (%q, %q), want (%q, %q)", name, phone, tt.wantName, "9847012345")
			}
		})
	}
}
