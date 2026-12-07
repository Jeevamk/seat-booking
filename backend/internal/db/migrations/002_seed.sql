-- Seed data so the app can be used right away.
-- Show times are relative to the day the database is first created,
-- so the shows are always in the future for whoever runs the app.

INSERT INTO theatres (name, city) VALUES
    ('Galaxy Cinema',     'Kochi'),
    ('Riverside Theatre', 'Thiruvananthapuram'),
    ('Starlight Talkies', 'Kozhikode');

-- Three different layouts. chr(64 + 1) = 'A', chr(64 + 2) = 'B', ...
-- Galaxy Cinema: rows A-J, 10 seats per row (100 seats)
INSERT INTO seats (theatre_id, row_label, seat_number)
SELECT t.id, chr(64 + r), n
FROM theatres t
CROSS JOIN generate_series(1, 10) AS r
CROSS JOIN generate_series(1, 10) AS n
WHERE t.name = 'Galaxy Cinema';

-- Riverside Theatre: rows A-H, 12 seats per row (96 seats)
INSERT INTO seats (theatre_id, row_label, seat_number)
SELECT t.id, chr(64 + r), n
FROM theatres t
CROSS JOIN generate_series(1, 8) AS r
CROSS JOIN generate_series(1, 12) AS n
WHERE t.name = 'Riverside Theatre';

-- Starlight Talkies: rows A-F, 8 seats per row (48 seats)
INSERT INTO seats (theatre_id, row_label, seat_number)
SELECT t.id, chr(64 + r), n
FROM theatres t
CROSS JOIN generate_series(1, 6) AS r
CROSS JOIN generate_series(1, 8) AS n
WHERE t.name = 'Starlight Talkies';

-- The same daily schedule for the next 3 days, in Indian time (IST).
-- "today_ist" is midnight today in India; adding days and a start time
-- gives a local time, and AT TIME ZONE turns it back into a real instant.
WITH base AS (
    SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AS today_ist
),
schedule (theatre_name, movie_title, start_time, duration_minutes) AS (
    VALUES
        ('Galaxy Cinema',     'The Last Monsoon', interval '10:00', 150),
        ('Galaxy Cinema',     'Orbit Nine',       interval '14:00', 140),
        ('Galaxy Cinema',     'The Last Monsoon', interval '18:30', 150),
        ('Galaxy Cinema',     'Kochi Nights',     interval '22:00', 130),
        ('Riverside Theatre', 'Orbit Nine',       interval '11:00', 140),
        ('Riverside Theatre', 'Silent Harbour',   interval '15:00', 125),
        ('Riverside Theatre', 'Orbit Nine',       interval '19:00', 140),
        ('Starlight Talkies', 'Paper Kites',      interval '13:00', 120),
        ('Starlight Talkies', 'Kochi Nights',     interval '17:00', 130),
        ('Starlight Talkies', 'Silent Harbour',   interval '21:00', 125)
)
INSERT INTO shows (theatre_id, movie_title, starts_at, ends_at)
SELECT
    t.id,
    s.movie_title,
    (b.today_ist + make_interval(days => d) + s.start_time) AT TIME ZONE 'Asia/Kolkata',
    (b.today_ist + make_interval(days => d) + s.start_time
        + make_interval(mins => s.duration_minutes)) AT TIME ZONE 'Asia/Kolkata'
FROM base b
CROSS JOIN generate_series(1, 3) AS d
CROSS JOIN schedule s
JOIN theatres t ON t.name = s.theatre_name;

-- Every seat of the theatre starts as 'available' for every show.
INSERT INTO show_seats (show_id, seat_id)
SELECT sh.id, se.id
FROM shows sh
JOIN seats se ON se.theatre_id = sh.theatre_id;
