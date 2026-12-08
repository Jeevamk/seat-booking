# Decisions

This file covers why the app is built the way it is, what I assumed, which edge cases are handled (and how), what is missing, and how I used AI.

## 1. Assumptions

- **One screen per theatre.** A theatre *is* a screen, so two shows in the same theatre can't overlap in time. Different theatres have different seat layouts (rows × seats per row); the 6 sample theatres have 48 to 100 seats.
- **No accounts.** A customer is identified by name and a 10-digit Indian mobile number entered at checkout. "My bookings" looks bookings up by phone number.
- **No payment.** Confirming the checkout form *is* the booking. A real payment step would sit between "held" and "confirmed", and the hold timer already exists for that.
- **A seat hold lasts 5 minutes** (configurable with `HOLD_DURATION`). One booking can have at most 10 seats, so one person can't block a whole show.
- **Booking closes when the show starts.** Cancelling is also only allowed before the start.
- **All times are stored as `timestamptz` (UTC instants) and shown in India time (`Asia/Kolkata`).** The sample data is in Kerala, and the browser formats times with `Intl` in that zone, so a reviewer abroad sees the same times as someone in Kochi.
- **The admin page is open.** It isn't linked anywhere for customers (you reach it at `/admin`), but it has no login. Authentication was out of scope.
- **Theatres have a simple rectangular layout.** An admin adds a theatre with a name, city, coordinates, a number of rows (A–Z) and seats per row. Every row has the same length, with an aisle in the middle. The seed data adds 6 theatres so the app is usable straight away.
- **"Near me" uses each theatre's stored coordinates.** Distances are straight-line (great-circle) distances, not travel time.

## 2. Schema

```
theatres (id, name UNIQUE, city, latitude, longitude)
   │
   ├─< seats (id, theatre_id, row_label, seat_number)            UNIQUE (theatre_id, row_label, seat_number)
   │
   └─< shows (id, theatre_id, movie_title, starts_at, ends_at)   EXCLUDE: no two overlapping shows per theatre
          │
          ├─< show_seats (show_id, seat_id, status, booking_id, hold_expires_at)   PK (show_id, seat_id)
          │        status ∈ available | held | booked
          │
          └─< bookings (id, show_id, status, customer_name, customer_phone,
                        hold_expires_at, hold_token, confirmed_at, cancelled_at)
                   status ∈ held | confirmed | expired | cancelled
                   │
                   └─< booking_seats (booking_id, seat_id)          PK (booking_id, seat_id)
```

Why it is shaped like this:

- **`seats` is the theatre's fixed layout. `show_seats` is the live state of each seat for one show.** Creating a show inserts one `available` row per seat in the same transaction. The primary key `(show_id, seat_id)` means a seat of a show exists exactly once, so it can belong to only one booking at a time. That row is also the thing we lock.
- **Why not a unique index on `booking_seats` instead?** I considered a partial unique index on active bookings. But "active" depends on time (`hold_expires_at > now()`), and an index condition can't use `now()`. A per-seat row with an explicit status and a row lock is simpler and easy to reason about.
- **`booking_seats` never changes after insert.** A cancelled or expired booking still shows which seats it had. `show_seats.booking_id` tells you who has a seat *now*, and `booking_seats` tells you what a booking *contained*.
- **The database enforces the invariants, not only the Go code:**
  - `CHECK ((status = 'available') = (booking_id IS NULL))`: a free seat has no owner, and a taken seat always has one.
  - `CHECK ((status = 'held') = (hold_expires_at IS NOT NULL))`: only held seats have an expiry time.
  - A confirmed booking must have a name, a phone and `confirmed_at`.
  - `EXCLUDE USING gist (theatre_id WITH =, tstzrange(starts_at, ends_at) WITH &&)` (needs `btree_gist`): overlapping shows in one theatre are impossible.
  - Latitude and longitude have range checks.
- **`hold_token`** is a random UUID returned only to the browser that created the hold. Confirm and release require it, so you can't confirm or release someone else's hold by guessing a booking id.
- **Indexes:**
  - `(theatre_id, starts_at)` for the show list;
  - `customer_phone` for "my bookings";
  - a partial index on `hold_expires_at WHERE status = 'held'`, so the expiry job doesn't scan every booking;
  - `show_seats(booking_id)` for confirm, release and cancel.
- **Migrations** are numbered SQL files embedded in the Go binary. Each runs once, in its own transaction, and is recorded in `schema_migrations`. The sample data is a migration too, so `docker compose up` gives a usable app with no extra step.

## 3. Concurrency: how two people can't get the same seat

Holding seats (`store.HoldSeats`) is one transaction:

1. `SELECT ... FROM show_seats WHERE show_id = $1 AND seat_id = ANY($2) ORDER BY seat_id FOR UPDATE` locks the requested seat rows. A second transaction that wants any of the same seats **waits** at this line until the first one commits. It then reads the new status (`held`), so it fails with `409 seats_unavailable`, which lists the taken seats.
2. **All or nothing:** if any requested seat isn't free, nothing is held.
3. **No deadlocks:** rows are always locked in `seat_id` order. If user A wants seats 5+6 and user B wants 6+5, they both lock 5 first, so neither can hold one seat while waiting for the other.
4. **Each statement is checked:**
   - If fewer rows come back than seat ids were sent, a seat belongs to another theatre: `400 invalid_seats`.
   - Duplicate ids, an empty list and more than 10 seats are rejected before the transaction starts.

**Expired holds are handled in two ways:**

- **Reads treat them as free.** A seat counts as free if `status = 'available' OR (status = 'held' AND hold_expires_at <= now())`. The moment a hold runs out, its seats can be taken, without waiting for any job.
- **A background job tidies up.** Every 15 s it marks expired holds as `expired` and resets their seats to `available`. It's a single statement, a CTE that updates `bookings` and `show_seats` together. Correctness doesn't depend on how often it runs.

**Confirm, release, cancel and the expiry job all lock the booking row (`FOR UPDATE`),** so they can never change the same booking at the same moment.

**Late confirm after someone else took the seat.** A hold expires, user B takes one of its seats, then user A finally presses Confirm. The confirm updates only the seats that are still `held` by A's booking and compares that count with the number of seats in the booking. If they differ, it rolls back and returns `410 hold_expired`. B keeps the seat. A test covers this case.

**Shows.** Overlap isn't checked with a `SELECT` before inserting, because two admins could both see a free slot and both insert. The `EXCLUDE` constraint rejects the second insert (error `23P01`). The API turns that into `409 show_overlap`, which names the show that is in the way. A test creates shows in the same slot from many goroutines at once and checks that exactly one wins.

These behaviours are tested against a real PostgreSQL (see the README), because mocks can't show locking or constraint behaviour.

## 4. Edge cases handled

| Situation | What happens |
|---|---|
| Two people tap the same seat at the same moment | One gets the hold. The other gets "Sorry, seat C5 was just taken". The seat shakes on the map and the map refreshes. |
| Overlapping seat requests from different users | All-or-nothing per request. Ordered locking prevents deadlocks. |
| Hold runs out while filling in the form | A countdown ring turns red in the last minute. Confirming late returns `410`, the page explains it and offers to pick seats again. |
| Hold expired, seat taken by someone else, then a late confirm | Rejected, and the other person keeps the seat (see section 3). |
| Double-clicking Confirm, or a retried request | Confirm is idempotent: a second call returns the same confirmed booking. Cancel is also idempotent. |
| Page refresh during checkout | The hold (id + token) is kept in `sessionStorage`, so the checkout page and countdown come back. It's per tab and is cleared on confirm or release. |
| Leaving checkout with "Change seats" | The hold is released right away instead of blocking the seats for 5 minutes. |
| Someone tries to confirm or release another person's hold | `403 invalid_hold_token`. |
| Booking or cancelling after the show started | `409 booking_closed` / `cancel_closed`. Started shows aren't listed. |
| Cancelling someone else's booking | The phone number must match the booking: `403 phone_mismatch`. |
| Phone typed as `+91 98470-12345`, `098470 12345` or `9847012345` | All are normalized to `9847012345`, so the customer always finds their bookings. |
| Seat ids from a different theatre, duplicate ids, 0 or more than 10 seats | `400` with a clear message. |
| Admin adds an overlapping show, or two admins add one at once | `409 show_overlap`, naming the existing show. The admin page also previews clashes on a timeline before submitting. |
| Admin: show in the past, more than a year ahead, duration outside 30–300 min, empty title | `400` with a specific message. |
| Admin adds a theatre whose name already exists (even by two admins at once) | The `UNIQUE` constraint decides: `409 theatre_exists`. The theatre and its seats are created in one transaction, so a theatre never exists without seats. |
| Admin types a city as "kochi" when "Kochi" exists | The existing spelling is reused, so the city list never shows the same city twice. |
| Not enough seats free next to each other for the chosen count | Picks what fits, says "tap another seat for the remaining N", and never crosses the aisle. Counts higher than the free seats are disabled. |
| Location permission denied or unavailable | Friendly message, and the city list still works. Invalid `lat`/`lng` return `400 invalid_location`. |
| Seat map out of date because others are booking | The map refreshes every 10 s while open. A failed hold also refreshes it immediately. |
| API restart or `docker compose down` | Holds live in the database, so they survive. The server shuts down gracefully and lets in-flight requests finish (up to 10 s). |
| Unexpected server error | Logged in full on the server. The client gets only a generic `500` message, with no SQL or stack details. |

## 5. Gaps and what I'd do next

- **Authentication.**
  - The admin page needs a login and roles.
  - Looking up bookings by phone alone means anyone who knows a number can see its bookings and cancel them. A one-time code sent by SMS would fix that.
- **Payments**, with the hold as the payment window, and **pricing / seat categories** (recliner, premium rows).
- **Abuse limits.** There is no rate limiting, so a script could keep re-holding 10 seats every 5 minutes. Fixes: per-IP / per-phone limits, or a CAPTCHA on hold.
- **Live updates.** The seat map polls every 10 s. Server-Sent Events or WebSockets (for example Postgres `LISTEN/NOTIFY` → SSE) would update other viewers instantly.
- **Multiple screens per theatre** (a `screens` table between theatres and seats), custom layouts (rows of different lengths, gaps, seat categories), a movie catalogue, and editing or removing theatres and shows from the admin page.
- **Frontend tests.** Only the seat-picking logic was checked, with a quick script. Next would be component tests and one end-to-end test of book → confirm → cancel.
- **Operations:** structured logs, metrics, HTTPS, and running migrations as a separate step instead of at API start when there are several API replicas.
- **Location** uses straight-line distance, and the admin types coordinates or uses their own location. A real app would use a maps API for address search and travel time.

## 6. How I used AI

This was my first project with Go and PostgreSQL. I came from a MERN background and had not used either before. I used Claude Code as a pair programmer for the whole project: the Go backend (plain `net/http` from the standard library, with pgx for the database), the React and Tailwind frontend, the Docker setup and these docs. I described how the app should work, including listing theatres by location, choosing a seat count before picking adjacent seats, and what should happen when two customers try to book the same seat.

I used Claude to learn Go basics and to explain the code it wrote, file by file. My MERN experience gave me a starting point. For example, I traced a request from the route in `server.go` through the handler to the SQL in the store, much like I would trace a request in Express. For behaviour specific to PostgreSQL, such as how seat locks work when two bookings happen at the same time, I relied on tests against a real database. I reviewed the code before committing it, ran the tests, and clicked through the main flows. I didn't trust code just because it compiled.

AI helped most with:

- PostgreSQL details I didn't know: `EXCLUDE` constraints with `btree_gist`, and `SELECT ... FOR UPDATE` with ordered locking;
- writing the concurrency tests;
- the haversine distance SQL.

### Where the AI got it wrong

1. **Distances appeared with no location.**
   - **What went wrong:** the first version of the distance SQL clamped the `asin` input with `least(1, …)`. In PostgreSQL, **`least()` ignores NULL arguments**. When no location was sent, the formula was NULL, so `least(1, NULL)` returned 1. Every theatre got a made-up distance of about 20,000 km, and the "no location" case sorted as if a location had been given.
   - **How it was caught:** `TestListTheatresByCity` asserts that no theatre has a distance when no location is sent, and it failed.
   - **The fix:** an explicit `CASE WHEN $lat IS NULL OR $lng IS NULL THEN NULL ELSE … END`.
   - **Lesson:** NULL handling in SQL functions differs between functions and databases. Write a test for the "value is missing" case, not only the happy path.
2. **A test helper that broke its own data.**
   - **What went wrong:** to test "booking or cancelling after the show started", the AI wrote a helper, `startShowNow`, that moved a show to the same fixed time in the past. When two tests used it on shows of the same theatre, both shows landed in the same slot. The `shows_no_overlap` constraint rejected the second update, and the test failed for the wrong reason.
   - **The fix:** each call moves its show to a different past day, so the moved shows can never overlap.
   - **Silver lining:** this showed that the constraint works even against our own code.
