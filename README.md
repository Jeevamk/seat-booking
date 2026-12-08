# Seatline: theatre seat booking

Pick a city or share your location to see nearby theatres. Then choose a show, say how many seats you need, and tap one seat: the seats beside it are picked for you. The seats are held for 5 minutes while you enter your name and phone number. Nobody else can take them during that time, even if many people click the same seat at the same moment.

**Stack:** Go 1.27 (standard library HTTP server + pgx) · PostgreSQL 17 · React 19 + Vite + Tailwind CSS v4 · Docker Compose · nginx

Design choices, assumptions and known gaps are in **[DECISIONS.md](DECISIONS.md)**. **[Demo video](https://drive.google.com/file/d/10YmwRk30AL7VzcCrXVnokaXxN7rCv-fp/view?usp=sharing)** (Google Drive).

---

## Run it

You need Docker Desktop (or Docker Engine with the Compose plugin).

```bash
docker compose up --build
```

Then open **http://localhost:3000**.

On the first start the API creates the tables and adds sample data: 6 theatres in 3 Kerala cities, each with a different seat layout, and shows for the next 3 days. Show times are relative to the day you start it, so there are always upcoming shows.

| Page | URL |
|---|---|
| Customer app | http://localhost:3000 |
| My bookings (look up by phone) | http://localhost:3000/bookings |
| Admin: add a show or a theatre | http://localhost:3000/admin (on purpose, not linked from the customer navbar) |

To stop it, run `docker compose down`. Add `-v` to delete the database as well.

**Settings** (optional, put them in a `.env` file next to `docker-compose.yml`; see [.env.example](.env.example)):

| Variable | Default | Meaning |
|---|---|---|
| `WEB_PORT` | `3000` | Port on your machine for the app |
| `HOLD_DURATION` | `5m` | How long seats stay held at checkout. Try `30s` to see a hold expire quickly. |

If port 3000 or 5433 is already in use, change `WEB_PORT`, or change the `db` port mapping in `docker-compose.yml`.

### How the containers fit together

```
browser ──► web (nginx, :3000) ──/api/*──► api (Go, :8080) ──► db (PostgreSQL)
                 └── everything else: the built React app
```

- Only `web` is published to your machine, so the browser talks to a single origin and no CORS setup is needed.
- `db` is also published on port 5433, for local development and tests.
- Compose starts the services in order using health checks: `api` waits until Postgres accepts connections, and `web` waits until `api` answers `/health`.
- The API runs its SQL migrations itself at startup. The migration files are embedded in the Go binary.

---

## Local development (without building images)

```bash
# 1. Database only
docker compose up db

# 2. API on port 8081 (the Vite dev server forwards /api there)
cd backend
PORT=8081 go run ./cmd/api          # PowerShell: $env:PORT='8081'; go run ./cmd/api

# 3. Frontend with hot reload on http://localhost:5173
cd frontend
npm install
npm run dev                         # set API_URL to use a different API address
```

Vite forwards `/api` to the Go API, the same way nginx does in Docker.

### Tests

The store tests run against a real PostgreSQL. Testing locking and constraints against a mock would prove nothing.

```bash
# one-time: create an empty test database in the compose Postgres
docker compose exec db createdb -U seatbooking seatbooking_test

cd backend
TEST_DATABASE_URL="postgres://seatbooking:seatbooking@localhost:5433/seatbooking_test?sslmode=disable" go test ./... -count=1
```

PowerShell: `$env:TEST_DATABASE_URL='postgres://...'; go test ./... -count=1`

If `TEST_DATABASE_URL` is not set, the database tests are skipped and only the pure unit tests run. The most important tests are:

- `TestHoldSeats_ManyUsersSameSeat`: many goroutines try to hold the same seat at once, and exactly one wins.
- `TestHoldSeats_OverlappingRequestsNoDeadlock`: requests for overlapping seat sets don't deadlock.
- `TestConfirmBooking_ExpiredHoldTakenByAnotherUser`: a late confirm can't steal seats that someone else took after the hold expired.
- `TestCreateShow_ConcurrentSameSlot`: two admins add a show in the same slot at the same time, and only one succeeds.

---

## API

All responses are JSON. Errors always have the shape `{"error": {"code", "message", "details?"}}`. The frontend shows `message` to the user and uses `code` to decide what to do.

| Method & path | Purpose |
|---|---|
| `GET /health` | Liveness check (used by Docker) |
| `GET /api/cities` | Cities with their theatre count |
| `GET /api/theatres?city=&lat=&lng=` | Theatres, optionally in one city. With `lat`/`lng`, nearest first with `distance_km`. |
| `GET /api/theatres/{id}/shows` | Upcoming shows with free/total seat counts |
| `GET /api/shows/{id}/seats` | Seat map: every seat with status `available` / `held` / `booked` |
| `POST /api/shows/{id}/holds` | `{"seat_ids": [..]}` → hold for 5 min, returns the booking and a secret `hold_token`. `409 seats_unavailable` names the taken seats. |
| `POST /api/bookings/{id}/confirm` | `{"hold_token", "name", "phone"}` → confirmed booking. `410 hold_expired` if too late. |
| `POST /api/bookings/{id}/release` | `{"hold_token"}` → give the seats back early |
| `GET /api/bookings?phone=` | A customer's bookings, newest first |
| `POST /api/bookings/{id}/cancel` | `{"phone"}` → cancel a confirmed booking before the show starts |
| `POST /api/admin/shows` | `{"theatre_id", "movie_title", "starts_at", "duration_minutes"}`. `409 show_overlap` names the clashing show. |
| `POST /api/admin/theatres` | `{"name", "city", "latitude", "longitude", "rows", "seats_per_row"}` creates the theatre and its seats (rows A–Z). `409 theatre_exists` if the name is taken. |

---

## Project layout

```
backend/
  cmd/api/main.go          start-up, migrations, hold-expiry job, graceful shutdown
  internal/config          settings from environment variables
  internal/db              connection pool + embedded SQL migrations (migrations/*.sql)
  internal/store           all SQL and business rules (holds, bookings, shows, theatres) + tests
  internal/api             HTTP handlers, JSON in/out, store errors → HTTP status codes
frontend/
  src/api.js               the only place that calls the backend
  src/pages/               Home, SeatMap, Checkout, MyBookings, Admin, NotFound
  src/components/          Header, CountdownRing, Toast, shared Tailwind class helpers (ui.jsx)
  src/lib/                 seatPicker (adjacent-seat logic), location, hold storage
  nginx.conf               serves the app and proxies /api in Docker
docker-compose.yml         db + api + web
```

## Demo video

**[Watch the demo (Google Drive)](https://drive.google.com/file/d/10YmwRk30AL7VzcCrXVnokaXxN7rCv-fp/view?usp=sharing)**: the booking flow, two users trying to hold the same seats, the checkout timer, My bookings and the admin page.
