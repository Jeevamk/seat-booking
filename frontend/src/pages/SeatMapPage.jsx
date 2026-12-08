import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api'
import { ArrowLeft, ArrowRight, Lock } from '../components/icons'
import {
  Alert, button, card, Chip, container, cx, metaRow, PageHead, pageTitle, panel, Skeleton, Spinner, StateCard, stateText, Steps,
} from '../components/ui'
import { compareSeatLabels, formatDay, formatTimeRange, plural } from '../lib/format'
import { saveHold } from '../lib/holdStorage'

const MAX_SEATS = 10 // the backend allows the same maximum
const REFRESH_MS = 10_000 // re-check seats every 10 s, to see other people's bookings

const label = (seat) => `${seat.row}${seat.number}`

// Colours of a seat in each state (used by the seats and by the legend).
const seatColors = {
  available: 'border-line-3 bg-[#151910] text-muted',
  selected: 'border-accent bg-accent text-bg',
  held: 'border-[#8a7224] bg-[#4a3e12] bg-[repeating-linear-gradient(135deg,rgba(245,215,122,0.22)_0_4px,transparent_4px_8px)] text-[#f5d77a]',
  booked: 'border-[#262b1f] bg-[#262b1f] text-[#4e5741]',
}
// Extra effects for real seats only (not the legend).
const seatEffects = {
  available: 'cursor-pointer hover:brightness-125',
  selected: 'cursor-pointer -translate-y-0.75 scale-106 shadow-[0_8px_20px_-6px_rgba(176,240,58,0.75)]',
  held: 'cursor-not-allowed',
  booked: 'cursor-not-allowed',
}

export default function SeatMapPage() {
  const { showId } = useParams()
  const navigate = useNavigate()

  const [map, setMap] = useState(null) // { show, seats }
  const [loadError, setLoadError] = useState(null)
  const [selected, setSelected] = useState([]) // seat ids
  const [notice, setNotice] = useState('') // a message about seats being taken etc.
  const [flash, setFlash] = useState({ ids: [], n: 0 }) // seats to shake
  const [holding, setHolding] = useState(false)

  // Seats someone else just took: show them, drop them from our selection.
  const markTaken = useCallback((ids, message) => {
    setSelected((current) => current.filter((id) => !ids.includes(id)))
    setFlash((old) => ({ ids, n: old.n + 1 })) // a new n restarts the shake
    setNotice(message)
  }, [])

  const load = useCallback(async () => {
    try {
      const result = await api.getSeatMap(showId)
      setMap(result)
      setLoadError(null)
      return result
    } catch (err) {
      setLoadError(err)
      return null
    }
  }, [showId])

  // First load, then refresh every 10 seconds while the page is open.
  useEffect(() => {
    load()
    const timer = setInterval(load, REFRESH_MS)
    return () => clearInterval(timer) // stop when the user leaves the page
  }, [load])

  // After every refresh: did someone take a seat that we had selected?
  useEffect(() => {
    // While our own hold request runs, our seats turn "held" on the server:
    // that is us, not someone else.
    if (!map || holding) return
    const gone = map.seats.filter((seat) => seat.status !== 'available' && selected.includes(seat.id))
    if (gone.length > 0) {
      const names = gone.map(label).join(', ')
      markTaken(gone.map((seat) => seat.id), `${names} ${gone.length === 1 ? 'was' : 'were'} just taken by someone else.`)
    }
    // Runs only when new seat data arrives, not when the selection changes.
  }, [map])

  if (loadError && !map) {
    return (
      <div className={container(true)}>
        <StateCard className="mt-12" title={loadError.status === 404 ? 'Show not found' : 'Could not load seats'}>
          <p className={stateText}>{loadError.message}</p>
          <Link to="/" className={button()}>Back to shows</Link>
        </StateCard>
      </div>
    )
  }

  if (!map) {
    return (
      <div className={container()}>
        <Skeleton className="mb-7 mt-8 h-30" />
        <Skeleton className="h-115" />
      </div>
    )
  }

  const { show, seats } = map
  const selectedLabels = seats.filter((seat) => selected.includes(seat.id)).map(label).sort(compareSeatLabels)

  // Group the flat seat list into rows: { A: [...], B: [...] }
  const rows = {}
  for (const seat of seats) {
    ;(rows[seat.row] ??= []).push(seat)
  }

  function toggle(seat) {
    setNotice('')
    if (selected.includes(seat.id)) {
      setSelected(selected.filter((id) => id !== seat.id))
    } else if (selected.length >= MAX_SEATS) {
      setNotice(`You can book up to ${MAX_SEATS} seats at a time.`)
    } else {
      setSelected([...selected, seat.id])
    }
  }

  async function hold() {
    setHolding(true)
    setNotice('')
    try {
      const result = await api.holdSeats(show.id, selected)
      saveHold(result)
      navigate(`/checkout/${result.booking.id}`)
    } catch (err) {
      setHolding(false)
      if (err.code === 'seats_unavailable') {
        // details.seats has labels like ["A5"]: find their ids.
        const taken = err.details?.seats ?? []
        const ids = seats.filter((seat) => taken.includes(label(seat))).map((seat) => seat.id)
        markTaken(ids, err.message)
        load() // show the new state of the hall
      } else {
        setNotice(err.message)
        if (err.code === 'booking_closed') load()
      }
    }
  }

  return (
    <div className={container()}>
      <PageHead
        aside={
          <Steps
            steps={[
              { label: 'Show', state: 'done' },
              { label: 'Seats', state: 'current' },
              { label: 'Confirm', state: 'todo' },
            ]}
          />
        }
      >
        <Link to={`/?theatre=${show.theatre_id}`} className="inline-flex items-center gap-1.5 text-sm text-ink-2 no-underline hover:text-ink">
          <ArrowLeft size={14} /> All shows
        </Link>
        <h1 className={pageTitle}>{show.movie_title}</h1>
        <div className={metaRow}>
          <span>{show.theatre_name}</span>
          <span>{formatDay(show.starts_at)}</span>
          <span>{formatTimeRange(show.starts_at, show.ends_at)}</span>
        </div>
      </PageHead>

      {!show.booking_open && (
        <Alert tone="warn" className="mb-5">This show has already started, so booking is closed.</Alert>
      )}

      <div className="flex flex-wrap items-start gap-7">
        <div className={cx(panel, 'flex min-w-0 flex-[999_1_560px] animate-rise flex-col items-center gap-6 [animation-delay:80ms]')}>
          <div className="flex w-full max-w-140 flex-col items-center gap-1" aria-hidden="true">
            <svg width="100%" height="34" viewBox="0 0 560 34" preserveAspectRatio="none">
              <path
                d="M8 30 Q280 -6 552 30"
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth="4"
                strokeLinecap="round"
                className="drop-shadow-[0_0_10px_rgba(176,240,58,0.75)]"
              />
            </svg>
            <span className="text-xs font-semibold tracking-[0.45em] text-muted">SCREEN</span>
          </div>

          <div className="flex w-full justify-center overflow-x-auto">
            <div className="flex flex-col gap-2.5 p-1">
              {Object.entries(rows).map(([row, rowSeats], rowIndex) => (
                <div key={row} className="flex items-center gap-2">
                  <RowLabel>{row}</RowLabel>
                  {rowSeats.map((seat, i) => (
                    <SeatButton
                      key={flash.ids.includes(seat.id) ? `${seat.id}-${flash.n}` : seat.id}
                      seat={seat}
                      aisle={seat.number === Math.floor(rowSeats.length / 2) + 1}
                      selected={selected.includes(seat.id)}
                      taken={flash.ids.includes(seat.id)}
                      disabled={!show.booking_open}
                      delay={rowIndex * 45 + i * 12}
                      onToggle={() => toggle(seat)}
                    />
                  ))}
                  <RowLabel>{row}</RowLabel>
                </div>
              ))}
            </div>
          </div>

          <ul className="flex flex-wrap justify-center gap-x-6 gap-y-3 text-[13px] text-ink-2">
            <LegendItem look="available">Available</LegendItem>
            <LegendItem look="selected">Your pick</LegendItem>
            <LegendItem look="held">Held by someone</LegendItem>
            <LegendItem look="booked">Booked</LegendItem>
          </ul>
        </div>

        <aside className={cx(card, 'flex min-w-0 flex-[1_1_320px] animate-rise flex-col gap-5.5 [animation-delay:160ms]')}>
          <div className="flex items-center justify-between">
            <h2 className="text-[22px] tracking-[-0.02em]">Your seats</h2>
            <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-accent px-2 text-sm font-bold text-bg">
              {selected.length}
            </span>
          </div>

          <div className="flex min-h-10 flex-wrap items-center gap-2" aria-live="polite">
            {selectedLabels.length === 0 ? (
              <span className="text-sm text-muted">Tap a free seat to pick it.</span>
            ) : (
              selectedLabels.map((name) => <Chip key={name}>{name}</Chip>)
            )}
          </div>

          {notice && (
            <Alert key={notice + flash.n} className="animate-shake" role="alert">{notice}</Alert>
          )}

          <button
            type="button"
            className={button({ size: 'lg', block: true })}
            disabled={selected.length === 0 || holding || !show.booking_open}
            onClick={hold}
          >
            {holding ? (
              <><Spinner /> Holding seats…</>
            ) : selected.length === 0 ? (
              'Pick at least one seat'
            ) : (
              <>Hold {plural(selected.length, 'seat')} <ArrowRight /></>
            )}
          </button>

          <p className="flex gap-2.5 text-[13px] leading-normal text-muted">
            <span className="mt-px flex-none text-accent"><Lock size={16} /></span>
            Your seats are held for 5 minutes while you enter your name and phone.
            Up to {MAX_SEATS} seats per booking.
          </p>
        </aside>
      </div>
    </div>
  )
}

function RowLabel({ children }) {
  return <span className="w-5 text-center text-xs font-semibold text-muted">{children}</span>
}

function LegendItem({ look, children }) {
  return (
    <li className="flex items-center gap-2">
      <span className={cx('h-4 w-4.5 rounded-[5px_5px_3px_3px] border-[1.5px]', seatColors[look])} />
      {children}
    </li>
  )
}

function SeatButton({ seat, aisle, selected, taken, disabled, delay, onToggle }) {
  const free = seat.status === 'available'
  const look = selected ? 'selected' : free ? 'available' : seat.status
  const state = selected ? 'selected' : free ? 'available' : seat.status

  return (
    <button
      type="button"
      className={cx(
        'h-8.5 w-9 rounded-[10px_10px_6px_6px] border-[1.5px] p-0 text-[11px] font-semibold transition duration-200 ease-soft disabled:cursor-not-allowed',
        seatColors[look],
        seatEffects[look],
        aisle && 'ml-5.5',
        // A seat someone just took shakes once with a red ring.
        taken ? 'animate-shake shadow-[0_0_0_3px_rgba(255,107,91,0.6)]' : 'animate-seat-in',
      )}
      style={{ animationDelay: taken ? '0ms' : `${delay}ms` }}
      disabled={!free || disabled}
      aria-pressed={selected}
      aria-label={`Seat ${label(seat)}, ${state}`}
      title={`${label(seat)} · ${state}`}
      onClick={onToggle}
    >
      {seat.number}
    </button>
  )
}
