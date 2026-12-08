import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { ArrowRight, Check, Crosshair, MapPin } from '../components/icons'
import {
  Alert, Badge, button, card, container, cx, eyebrow, lift, Skeleton, Spinner, StateCard, stateText, Steps,
} from '../components/ui'
import { dayKey, dayParts, formatTime, formatTimeRange, plural } from '../lib/format'
import { detectPosition, formatDistance, loadCity, loadPosition, saveCity, savePosition } from '../lib/location'

const sectionHead = 'flex flex-wrap items-end justify-between gap-4'
const sectionTitle = 'text-[28px] tracking-[-0.02em]'

// Booking starts here: pick a city (or share your location), a theatre,
// then a day and a show. City and theatre live in the URL
// (?city=Kochi&theatre=2), so a refresh or a shared link opens the same view.
export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const city = searchParams.get('city') || loadCity()

  const [position, setPosition] = useState(loadPosition) // { lat, lng } or null
  const [cities, setCities] = useState(null)
  // The loaded list remembers which city it belongs to. Right after the
  // city changes, the old city's list must not be shown (or used to pick
  // a theatre and fetch its shows) until the new one arrives.
  const [loaded, setLoaded] = useState({ city: null, list: null })
  const theatres = loaded.city === city ? loaded.list : null // null = still loading
  const [theatresError, setTheatresError] = useState('')
  // The city the picker was opened from, or null when it is closed.
  // ?change=city comes from the "City" step on other pages: open the picker.
  // The picker stays open until the URL really has another city; closing it
  // earlier showed the old city again for a moment, because React Router
  // updates the URL one render after our own state.
  const [changingFrom, setChangingFrom] = useState(() => (searchParams.get('change') === 'city' ? city : null))
  const [prevCity, setPrevCity] = useState(city)
  if (city !== prevCity) {
    // The city changed: the picker has done its job. (Setting state while
    // rendering is React's way to adjust state when an input changes.)
    setPrevCity(city)
    setChangingFrom(null)
  }
  const openPicker = () => setChangingFrom(city)

  useEffect(() => {
    api.getCities()
      .then(setCities)
      .catch((err) => setTheatresError(err.message))
  }, [])

  // The theatres of the chosen city, nearest first if we know the position.
  useEffect(() => {
    if (!city) return
    let ignore = false
    setTheatresError('')
    api.getTheatres({ city, lat: position?.lat, lng: position?.lng })
      .then((result) => { if (!ignore) setLoaded({ city, list: result }) })
      .catch((err) => { if (!ignore) setTheatresError(err.message) })
    return () => { ignore = true }
  }, [city, position])

  // The theatre from the URL if it is in this city, else the first one
  // (the nearest, when the location is known).
  const fromUrl = Number(searchParams.get('theatre'))
  const selectedId = theatres?.some((t) => t.id === fromUrl) ? fromUrl : theatres?.[0]?.id

  function chooseCity(name, newPosition) {
    saveCity(name)
    if (newPosition) {
      savePosition(newPosition)
      setPosition(newPosition)
    }
    // Same city again: just close. A new city closes it once the URL changes.
    if (name === city) setChangingFrom(null)
    setSearchParams({ city: name }, { replace: true })
  }

  function selectTheatre(id) {
    setSearchParams({ city, theatre: String(id) }, { replace: true })
  }

  // Close the picker without choosing; also drop ?change=city from the URL
  // so a refresh does not open it again.
  function cancelChangeCity() {
    setChangingFrom(null)
    setSearchParams({ city }, { replace: true })
  }

  const showPicker = !city || changingFrom === city

  return (
    <div className={container()}>
      <section className="flex animate-rise flex-col gap-5 pb-9 pt-15">
        <span className="inline-flex items-center gap-2.5 self-start rounded-full border border-line-2 px-3.5 py-2 text-[13px] text-ink-2">
          {/* The dot with a ring that keeps growing and fading: "live". */}
          <span className="relative size-2 rounded-full bg-accent">
            <span className="absolute inset-0 animate-ping rounded-full bg-accent" />
          </span>
          Live seat availability
        </span>
        <h1 className="max-w-205 text-[clamp(42px,6vw,68px)] leading-[1.03] tracking-[-0.035em]">
          Pick your seats. <span className="text-accent">Hold them for 5 minutes.</span>
        </h1>
        <p className="max-w-145 text-lg leading-relaxed text-muted">
          Choose a theatre near you and a show, tap the seats you want, and they are
          yours while you fill in your details. No one else can take them meanwhile.
        </p>
      </section>

      <Steps
        className="mb-11 animate-rise [animation-delay:80ms]"
        current={showPicker ? 'City' : 'Show'}
        links={{ City: openPicker }}
      />

      {showPicker ? (
        <CityPicker
          cities={cities}
          current={city}
          onChoose={chooseCity}
          onCancel={city ? cancelChangeCity : null}
        />
      ) : (
        <>
          <section className="flex flex-col gap-5">
            <div className={sectionHead}>
              <div className="flex flex-col gap-1.5">
                <h2 className={sectionTitle}>Theatres in {city}</h2>
                <span className="text-sm text-muted">
                  {position ? 'Nearest to you first' : 'Share your location to see the nearest first'}
                </span>
              </div>
              <button type="button" className={button({ variant: 'soft', size: 'sm' })} onClick={openPicker}>
                <MapPin size={16} /> {city} · Change
              </button>
            </div>

            {theatresError && <Alert>{theatresError}</Alert>}

            {!theatres && !theatresError && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-5">
                {[0, 1].map((i) => <Skeleton key={i} className="h-42.5" />)}
              </div>
            )}

            {theatres && theatres.length === 0 && (
              <StateCard title={`No theatres in ${city} yet`}>
                <p className={stateText}>Try another city.</p>
                <button type="button" className={button()} onClick={openPicker}>Change city</button>
              </StateCard>
            )}

            {theatres && theatres.length > 0 && (
              <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-5">
                {theatres.map((theatre, i) => (
                  <TheatreCard
                    key={theatre.id}
                    theatre={theatre}
                    index={i}
                    selected={theatre.id === selectedId}
                    onSelect={() => selectTheatre(theatre.id)}
                  />
                ))}
              </div>
            )}
          </section>

          {selectedId && <ShowsSection key={selectedId} theatreId={selectedId} />}
        </>
      )}
    </div>
  )
}

// "Where are you watching?" Either tap a city, or share the location: we ask
// the API for the theatres nearest to that point and open the nearest one's city.
function CityPicker({ cities, current, onChoose, onCancel }) {
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')

  async function useMyLocation() {
    setLocating(true)
    setError('')
    try {
      const position = await detectPosition()
      const nearest = await api.getTheatres({ lat: position.lat, lng: position.lng })
      if (nearest.length === 0) throw new Error('No theatres found. Please pick a city.')
      onChoose(nearest[0].city, position)
    } catch (err) {
      setError(err.message)
      setLocating(false)
    }
  }

  return (
    <section className={cx(card, 'flex animate-rise flex-col gap-6')}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h2 className={sectionTitle}>Where are you watching?</h2>
          <p className="text-muted">Pick your city, or let us find the theatres nearest to you.</p>
        </div>
        {onCancel && (
          <button type="button" className={button({ variant: 'ghost', size: 'sm' })} onClick={onCancel}>Cancel</button>
        )}
      </div>

      <button type="button" className={cx(button({ variant: 'soft' }), 'self-start')} onClick={useMyLocation} disabled={locating}>
        {locating ? <><Spinner /> Finding theatres near you…</> : <><Crosshair /> Use my location</>}
      </button>

      {error && <Alert tone="warn">{error}</Alert>}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
        {!cities && [0, 1, 2].map((i) => <Skeleton key={i} className="h-20" />)}
        {cities?.map((c, i) => (
          <button
            key={c.name}
            type="button"
            onClick={() => onChoose(c.name)}
            aria-pressed={c.name === current}
            style={{ animationDelay: `${i * 70}ms` }}
            className={cx(
              'flex animate-rise cursor-pointer items-center gap-3.5 rounded-[18px] border-[1.5px] p-5 text-left text-ink',
              lift,
              c.name === current ? 'border-accent bg-[#151b0c]' : 'border-line bg-surface-2',
            )}
          >
            <span className="grid size-10 flex-none place-items-center rounded-xl bg-raised text-accent">
              <MapPin />
            </span>
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-display text-lg font-semibold">{c.name}</span>
              <span className="text-sm text-muted">{plural(c.theatres, 'theatre')}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

function TheatreCard({ theatre, index, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      style={{ animationDelay: `${120 + index * 80}ms` }}
      className={cx(
        'flex animate-rise cursor-pointer flex-col gap-4 rounded-[20px] border-[1.5px] p-6 text-left text-ink',
        lift,
        selected ? 'border-accent bg-[#151b0c]' : 'border-line bg-surface',
      )}
    >
      <div className="flex min-h-6.5 items-center justify-between">
        <span className={eyebrow}>{theatre.city}</span>
        {selected && (
          <span className="grid size-6.5 animate-pop place-items-center rounded-full bg-accent text-bg">
            <Check size={14} />
          </span>
        )}
      </div>
      <div className="font-display text-[26px] font-semibold tracking-[-0.02em]">{theatre.name}</div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-sm text-ink-2">
        <span>{plural(theatre.total_seats, 'seat')}</span>
        {theatre.distance_km != null && (
          <span className="inline-flex items-center gap-1 text-accent">
            <MapPin size={14} /> {formatDistance(theatre.distance_km)} away
          </span>
        )}
      </div>
      {/* Decoration only: a tiny "seat map" pattern. */}
      <div className="grid grid-cols-[repeat(12,8px)] gap-1" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <span
            key={i}
            className={cx(
              'size-2 rounded-xs transition-colors duration-300',
              (i * 7 + theatre.id * 5) % 6 === 0 ? 'bg-[#2e3527]' : selected ? 'bg-accent' : 'bg-[#55623a]',
            )}
          />
        ))}
      </div>
    </button>
  )
}

// Shows of one theatre, grouped by day.
// The parent gives this component key={theatreId}, so choosing another
// theatre creates a fresh ShowsSection with fresh state (no old day selected).
function ShowsSection({ theatreId }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [chosenDay, setChosenDay] = useState(null)

  useEffect(() => {
    // If the user switches theatre before this request finishes, ignore its
    // answer, so a slow old response cannot overwrite the new one.
    let ignore = false
    api.getShows(theatreId)
      .then((result) => { if (!ignore) setData(result) })
      .catch((err) => { if (!ignore) setError(err.message) })
    return () => { ignore = true }
  }, [theatreId])

  if (error) {
    return <section className="mt-14"><Alert>{error}</Alert></section>
  }

  if (!data) {
    return (
      <section className="mt-14 flex flex-col gap-5">
        <Skeleton className="h-9 w-60" />
        <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-5">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-47.5" />)}
        </div>
      </section>
    )
  }

  const { theatre, shows } = data
  const days = [...new Set(shows.map((show) => dayKey(show.starts_at)))]
  const activeDay = days.includes(chosenDay) ? chosenDay : days[0]
  const showsOfDay = shows.filter((show) => dayKey(show.starts_at) === activeDay)

  return (
    <section className="mt-14 flex flex-col gap-5">
      <div className={sectionHead}>
        <h2 className={sectionTitle}>Shows at {theatre.name}</h2>
        {days.length > 0 && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Day">
            {days.map((day) => {
              const first = shows.find((show) => dayKey(show.starts_at) === day)
              return (
                <DayPill
                  key={day}
                  parts={dayParts(first.starts_at)}
                  selected={day === activeDay}
                  onSelect={() => setChosenDay(day)}
                />
              )
            })}
          </div>
        )}
      </div>

      {shows.length === 0 ? (
        <StateCard title="No upcoming shows">
          <p className={stateText}>This theatre has nothing scheduled right now. Try another theatre.</p>
        </StateCard>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-5">
          {showsOfDay.map((show, i) => <ShowCard key={show.id} show={show} index={i} />)}
        </div>
      )}
    </section>
  )
}

function DayPill({ parts, selected, onSelect }) {
  const small = 'text-xs font-semibold uppercase tracking-[0.06em]'
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cx(
        'flex min-w-18 cursor-pointer flex-col items-center rounded-[14px] border-[1.5px] px-3.5 py-2.25 transition',
        selected ? 'border-accent bg-accent text-bg' : 'border-line-2 bg-transparent text-ink-2 hover:border-line-3',
      )}
    >
      <span className={small}>{parts.dow}</span>
      <span className="font-display text-[22px] font-bold leading-[1.1]">{parts.num}</span>
      <span className={small}>{parts.mon}</span>
    </button>
  )
}

function ShowCard({ show, index }) {
  const soldOut = show.available_seats === 0
  const fraction = show.total_seats ? show.available_seats / show.total_seats : 0
  const low = fraction < 0.2

  const content = (
    <>
      <div className="flex items-start justify-between gap-2">
        <span className="font-display text-4xl font-bold leading-none tracking-[-0.03em]">{formatTime(show.starts_at)}</span>
        {soldOut ? <Badge tone="cancelled">Sold out</Badge> : low ? <Badge tone="warn">Filling fast</Badge> : null}
      </div>
      <div>
        <div className="text-lg font-semibold">{show.movie_title}</div>
        <div className="mt-1 text-sm text-muted">{formatTimeRange(show.starts_at, show.ends_at)}</div>
      </div>
      <div className="flex flex-col gap-2">
        <div className="h-1.5 overflow-hidden rounded-full bg-line">
          <div
            className={cx('h-full rounded-full transition-[width] duration-700 ease-soft', low ? 'bg-warn' : 'bg-accent')}
            style={{ width: `${fraction * 100}%` }}
          />
        </div>
        <div className="flex justify-between text-[13px]">
          <span className="text-muted">{show.available_seats} of {show.total_seats} free</span>
          {!soldOut && <span className="flex items-center gap-1 text-accent">Seats <ArrowRight size={14} /></span>}
        </div>
      </div>
    </>
  )

  const base = 'flex animate-rise flex-col gap-4 rounded-[20px] border border-line bg-surface p-5.5 text-ink no-underline'
  const style = { animationDelay: `${index * 60}ms` }
  if (soldOut) {
    // Dimmed with a filter, not opacity: the rise animation ends at
    // opacity 1 and would override an opacity class.
    return <div className={cx(base, 'brightness-[0.6] saturate-50')} style={style}>{content}</div>
  }
  return (
    <Link to={`/shows/${show.id}`} className={cx(base, lift)} style={style}>
      {content}
    </Link>
  )
}
