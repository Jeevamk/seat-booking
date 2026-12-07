-- Needed so the shows_no_overlap constraint can combine "=" on theatre_id
-- with "&&" (overlaps) on a time range in one GiST index.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- A theatre has exactly one screen, so the theatre IS the screen.
CREATE TABLE theatres (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name       TEXT NOT NULL UNIQUE,
    city       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- The fixed seat layout of each theatre. Different theatres can have
-- different rows and seats per row.
CREATE TABLE seats (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    theatre_id  BIGINT NOT NULL REFERENCES theatres(id),
    row_label   TEXT NOT NULL,
    seat_number INT  NOT NULL CHECK (seat_number > 0),
    UNIQUE (theatre_id, row_label, seat_number)
);

CREATE TABLE shows (
    id          BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    theatre_id  BIGINT NOT NULL REFERENCES theatres(id),
    movie_title TEXT NOT NULL CHECK (length(trim(movie_title)) > 0),
    starts_at   TIMESTAMPTZ NOT NULL,
    ends_at     TIMESTAMPTZ NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT shows_ends_after_start CHECK (ends_at > starts_at),
    -- One screen per theatre: two shows in the same theatre must not
    -- overlap in time. The database rejects it even if two admins
    -- create shows at the same moment.
    CONSTRAINT shows_no_overlap EXCLUDE USING gist (
        theatre_id WITH =,
        tstzrange(starts_at, ends_at) WITH &&
    )
);
CREATE INDEX shows_theatre_starts_idx ON shows (theatre_id, starts_at);

-- One row per booking attempt. It starts as 'held' at checkout and
-- becomes 'confirmed', or 'expired' if not confirmed in time.
-- A confirmed booking can later be 'cancelled'.
CREATE TABLE bookings (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    show_id         BIGINT NOT NULL REFERENCES shows(id),
    status          TEXT NOT NULL
                    CHECK (status IN ('held', 'confirmed', 'cancelled', 'expired')),
    customer_name   TEXT,
    customer_phone  TEXT,
    hold_expires_at TIMESTAMPTZ NOT NULL,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    confirmed_at    TIMESTAMPTZ,
    cancelled_at    TIMESTAMPTZ,
    -- Name and phone are asked at checkout, so they may be empty while
    -- the seats are only held, but a confirmed booking must have them.
    CONSTRAINT bookings_confirmed_has_customer CHECK (
        status <> 'confirmed'
        OR (customer_name IS NOT NULL AND customer_phone IS NOT NULL AND confirmed_at IS NOT NULL)
    )
);
CREATE INDEX bookings_phone_idx ON bookings (customer_phone);
-- Lets the background job find expired holds without scanning every booking.
CREATE INDEX bookings_active_holds_idx ON bookings (hold_expires_at) WHERE status = 'held';

-- Which seats a booking contains. Never changes after insert, so a
-- cancelled booking still shows which seats it had.
CREATE TABLE booking_seats (
    booking_id BIGINT NOT NULL REFERENCES bookings(id),
    seat_id    BIGINT NOT NULL REFERENCES seats(id),
    PRIMARY KEY (booking_id, seat_id)
);

-- The live state of every seat for every show: one row per (show, seat),
-- created when the show is created. Booking locks and updates these rows,
-- and the primary key makes it impossible for one seat of one show to
-- exist twice, so it can never belong to two bookings at once.
CREATE TABLE show_seats (
    show_id         BIGINT NOT NULL REFERENCES shows(id),
    seat_id         BIGINT NOT NULL REFERENCES seats(id),
    status          TEXT NOT NULL DEFAULT 'available'
                    CHECK (status IN ('available', 'held', 'booked')),
    booking_id      BIGINT REFERENCES bookings(id),
    -- Copied from the booking so the "is this seat free?" check reads
    -- only this table.
    hold_expires_at TIMESTAMPTZ,
    PRIMARY KEY (show_id, seat_id),
    -- An available seat has no booking; a held or booked seat has one.
    CONSTRAINT show_seats_booking_matches_status
        CHECK ((status = 'available') = (booking_id IS NULL)),
    -- Only a held seat has an expiry time.
    CONSTRAINT show_seats_expiry_matches_status
        CHECK ((status = 'held') = (hold_expires_at IS NOT NULL))
);
CREATE INDEX show_seats_booking_idx ON show_seats (booking_id);
