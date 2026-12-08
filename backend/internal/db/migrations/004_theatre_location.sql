-- Theatres get a location, so customers can browse by city or see the
-- theatres nearest to them. A second theatre per city makes the city
-- filter meaningful. Theatre names are fictional; coordinates are real
-- areas of each city.

ALTER TABLE theatres
    ADD COLUMN latitude  DOUBLE PRECISION,
    ADD COLUMN longitude DOUBLE PRECISION;

UPDATE theatres SET latitude = 10.0261, longitude = 76.3083 WHERE name = 'Galaxy Cinema';
UPDATE theatres SET latitude = 8.5241,  longitude = 76.9366 WHERE name = 'Riverside Theatre';
UPDATE theatres SET latitude = 11.2588, longitude = 75.7804 WHERE name = 'Starlight Talkies';

INSERT INTO theatres (name, city, latitude, longitude) VALUES
    ('Marine Drive Screens', 'Kochi',              9.9816,  76.2756),
    ('Lotus Cinemas',        'Thiruvananthapuram', 8.4855,  76.9492),
    ('Beach Road Cinema',    'Kozhikode',          11.2512, 75.7710);

-- Every theatre must have a valid location from now on.
ALTER TABLE theatres
    ALTER COLUMN latitude SET NOT NULL,
    ALTER COLUMN longitude SET NOT NULL,
    ADD CONSTRAINT theatres_latitude_range CHECK (latitude BETWEEN -90 AND 90),
    ADD CONSTRAINT theatres_longitude_range CHECK (longitude BETWEEN -180 AND 180);

-- Seats of the new theatres.
-- Marine Drive Screens: rows A-G, 14 per row (98 seats)
INSERT INTO seats (theatre_id, row_label, seat_number)
SELECT t.id, chr(64 + r), n
FROM theatres t
CROSS JOIN generate_series(1, 7) AS r
CROSS JOIN generate_series(1, 14) AS n
WHERE t.name = 'Marine Drive Screens';

-- Lotus Cinemas: rows A-F, 10 per row (60 seats)
INSERT INTO seats (theatre_id, row_label, seat_number)
SELECT t.id, chr(64 + r), n
FROM theatres t
CROSS JOIN generate_series(1, 6) AS r
CROSS JOIN generate_series(1, 10) AS n
WHERE t.name = 'Lotus Cinemas';

-- Beach Road Cinema: rows A-E, 10 per row (50 seats)
INSERT INTO seats (theatre_id, row_label, seat_number)
SELECT t.id, chr(64 + r), n
FROM theatres t
CROSS JOIN generate_series(1, 5) AS r
CROSS JOIN generate_series(1, 10) AS n
WHERE t.name = 'Beach Road Cinema';

-- Their shows for the next 3 days, in Indian time (same idea as 002_seed.sql).
WITH base AS (
    SELECT date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AS today_ist
),
schedule (theatre_name, movie_title, start_time, duration_minutes) AS (
    VALUES
        ('Marine Drive Screens', 'Paper Kites',      interval '09:30', 120),
        ('Marine Drive Screens', 'Silent Harbour',   interval '12:30', 125),
        ('Marine Drive Screens', 'Orbit Nine',       interval '16:00', 140),
        ('Marine Drive Screens', 'Kochi Nights',     interval '20:00', 130),
        ('Lotus Cinemas',        'Kochi Nights',     interval '10:30', 130),
        ('Lotus Cinemas',        'The Last Monsoon', interval '14:30', 150),
        ('Lotus Cinemas',        'Paper Kites',      interval '19:30', 120),
        ('Beach Road Cinema',    'Orbit Nine',       interval '11:30', 140),
        ('Beach Road Cinema',    'The Last Monsoon', interval '16:30', 150),
        ('Beach Road Cinema',    'Paper Kites',      interval '20:30', 120)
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

INSERT INTO show_seats (show_id, seat_id)
SELECT sh.id, se.id
FROM shows sh
JOIN theatres t ON t.id = sh.theatre_id
JOIN seats se ON se.theatre_id = sh.theatre_id
WHERE t.name IN ('Marine Drive Screens', 'Lotus Cinemas', 'Beach Road Cinema');
