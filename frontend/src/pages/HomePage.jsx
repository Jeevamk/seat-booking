import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import { ArrowRight, Check } from '../components/icons'
import { Alert, Badge, container, cx, eyebrow, lift, Skeleton, StateCard, stateText, Steps } from '../components/ui'
import { dayKey, dayParts, formatTime, formatTimeRange, plural } from '../lib/format'

const sectionHead = 'flex flex-wrap items-end justify-between gap-4'
const sectionTitle = 'text-[28px] tracking-[-0.02em]'

// Step 1 and 2 of booking: pick a theatre, then a day and a show.
// The chosen theatre lives in the URL (?theatre=2), so a refresh or a shared
// link opens the same theatre.
export default function HomePage() {
  const [searchParams, setSearchParams] = useSearchParams()

  const [theatres, setTheatres] = useState(null) // null = still loading
  const [theatresError, setTheatresError] = useState('')

  // Load the theatre list once, when the page first appears.
  useEffect(() => {
    api.getTheatres()
      .then(setTheatres)
      .catch((err) => setTheatresError(err.message))
  }, [])

  // No ?theatre= in the URL yet: use the first theatre.
  const selectedId = Number(searchParams.get('theatre')) || theatres?.[0]?.id

  function selectTheatre(id) {
    setSearchParams({ theatre: String(id) }, { replace: true })
  }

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
          Choose a theatre and a show, tap the seats you want, and they are yours
          while you fill in your details. No one else can take them meanwhile.
        </p>
      </section>

      <Steps
        className="mb-11 animate-rise [animation-delay:80ms]"
        steps={[
          { label: 'Theatre', state: 'done' },
          { label: 'Show', state: 'current' },
          { label: 'Seats', state: 'todo' },
          { label: 'Confirm', state: 'todo' },
        ]}
      />

      <section className="flex flex-col gap-5">
        <div className={sectionHead}>
          <h2 className={sectionTitle}>Theatres</h2>
          {theatres && <span className="text-muted">{plural(theatres.length, 'theatre')}</span>}
        </div>

        {theatresError && <Alert>{theatresError}</Alert>}

        {!theatres && !theatresError && (
          <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-5">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-42.5" />)}
          </div>
        )}

        {theatres && (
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
    </div>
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
      <div className="text-sm text-ink-2">{plural(theatre.total_seats, 'seat')}</div>
      {/* Decoration only: a tiny "seat map" pattern. */}
      <div className="grid grid-cols-[repeat(12,8px)] gap-1" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <span
            key={i}
            className={cx(
              'size-2 rounded-[2px] transition-colors duration-300',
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
