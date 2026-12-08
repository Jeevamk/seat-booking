import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { api } from '../api'
import Toast from '../components/Toast'
import { Ticket } from '../components/icons'
import {
  Alert, Badge, button, container, cx, eyebrow, FieldError, inputClass, labelClass, PageHead, pageTitle, Skeleton, Spinner,
  StateCard, stateText,
} from '../components/ui'
import { bookingRef, compareSeatLabels, dayParts, formatTime, normalizePhone, plural } from '../lib/format'

// Find bookings by phone number and cancel them.
// The searched number lives in the URL (?phone=...), like the theatre on Home.
export default function MyBookingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  // The number to search: the one in the URL, else the one used for the
  // last booking in this browser. Without that fallback the box showed the
  // saved number but no bookings until "Find bookings" was pressed.
  const phone = searchParams.get('phone') || localStorage.getItem('lastPhone') || ''

  const [input, setInput] = useState(phone)
  const [inputError, setInputError] = useState('')
  const [bookings, setBookings] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!phone) {
      setBookings(null)
      return
    }
    let ignore = false
    setBookings(null)
    setLoadError('')
    api.findBookings(phone)
      .then((result) => { if (!ignore) setBookings(result) })
      .catch((err) => { if (!ignore) setLoadError(err.message) })
    return () => { ignore = true }
  }, [phone])

  function search(event) {
    event.preventDefault()
    const normalized = normalizePhone(input)
    if (!normalized) {
      setInputError('Enter a 10-digit Indian mobile number, e.g. 98470 12345.')
      return
    }
    setInputError('')
    setSearchParams({ phone: normalized })
  }

  function onCancelled(updated) {
    setBookings((list) => list.map((b) => (b.id === updated.id ? updated : b)))
    setToast(`Booking ${bookingRef(updated.id)} cancelled. The seats are free again.`)
  }

  const upcoming = bookings?.filter((b) => b.can_cancel).length ?? 0

  return (
    <div className={container(true)}>
      <PageHead>
        <span className={eyebrow}>My bookings</span>
        <h1 className={pageTitle}>Your tickets</h1>
        <p className="text-muted">Enter the mobile number you used when booking.</p>
      </PageHead>

      <form className="mb-8 mt-2.5 flex animate-rise flex-wrap items-end gap-3 [animation-delay:60ms]" onSubmit={search} noValidate>
        <div className="flex flex-[1_1_280px] flex-col gap-2">
          <label className={labelClass} htmlFor="search-phone">Mobile number</label>
          <input
            id="search-phone"
            className={inputClass(inputError)}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            inputMode="tel"
            autoComplete="tel"
            placeholder="98470 12345"
            aria-invalid={Boolean(inputError)}
          />
        </div>
        <button type="submit" className={button({ size: 'lg' })}>Find bookings</button>
        {inputError && <div className="basis-full"><FieldError>{inputError}</FieldError></div>}
      </form>

      {loadError && <Alert>{loadError}</Alert>}

      {phone && !bookings && !loadError && (
        <div className="flex flex-col gap-4">
          {[0, 1].map((i) => <Skeleton key={i} className="h-30" />)}
        </div>
      )}

      {!phone && (
        <StateCard className="animate-rise [animation-delay:120ms]" icon={<Ticket />} title="Look up your tickets">
          <p className={stateText}>We don't use accounts: your phone number is how we find your bookings.</p>
        </StateCard>
      )}

      {bookings && bookings.length === 0 && (
        <StateCard className="animate-rise" icon={<Ticket />} title="No bookings for this number">
          <p className={stateText}>Check the number, or book a show to see it here.</p>
          <Link to="/" className={button()}>Browse shows</Link>
        </StateCard>
      )}

      {bookings && bookings.length > 0 && (
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="text-[22px]">{plural(bookings.length, 'booking')}</h2>
            <span className="text-muted">{upcoming} upcoming</span>
          </div>
          <div className="flex flex-col gap-4">
            {bookings.map((booking, i) => (
              <BookingCard key={booking.id} booking={booking} phone={phone} index={i} onCancelled={onCancelled} />
            ))}
          </div>
        </section>
      )}

      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  )
}

function StatusBadge({ booking }) {
  if (booking.status === 'cancelled') return <Badge tone="cancelled">Cancelled</Badge>
  if (booking.status === 'confirmed' && !booking.can_cancel) return <Badge tone="started">Show started</Badge>
  if (booking.status === 'confirmed') return <Badge tone="confirmed">Confirmed</Badge>
  return <Badge tone="warn">{booking.status}</Badge>
}

function BookingCard({ booking, phone, index, onCancelled }) {
  const [asking, setAsking] = useState(false) // showing "are you sure?"
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')

  const { dow, num, mon } = dayParts(booking.show_starts_at)
  const seats = [...booking.seats].sort(compareSeatLabels)
  const tileSmall = 'text-[11px] font-bold uppercase tracking-[0.08em]'

  async function cancel() {
    setCancelling(true)
    setError('')
    try {
      const updated = await api.cancelBooking(booking.id, phone)
      setAsking(false)
      onCancelled(updated)
    } catch (err) {
      setError(err.message)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <article
      style={{ animationDelay: `${index * 70}ms` }}
      className={cx(
        'flex animate-rise flex-col gap-4 rounded-[20px] border border-line bg-surface p-5 transition duration-300',
        'hover:-translate-y-0.5 hover:border-line-3',
        booking.status === 'cancelled' && 'saturate-[0.4]',
      )}
    >
      <div className="flex flex-wrap items-center gap-5">
        {/* Date tile: bright for bookings that can still be used. */}
        <div
          className={cx(
            'flex w-18 flex-none flex-col items-center rounded-[14px] py-2.5',
            booking.can_cancel ? 'bg-accent text-bg' : 'bg-[#1c2116] text-muted',
          )}
        >
          <span className={tileSmall}>{dow}</span>
          <span className="font-display text-[28px] font-bold leading-[1.1]">{num}</span>
          <span className={tileSmall}>{mon}</span>
        </div>

        <div className="flex min-w-0 flex-[1_1_260px] flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-[22px] font-semibold tracking-[-0.02em]">{booking.movie_title}</h2>
            <StatusBadge booking={booking} />
          </div>
          <div className="flex flex-wrap gap-x-4.5 gap-y-2 text-sm text-ink-2">
            <span>{booking.theatre_name}</span>
            <span>{formatTime(booking.show_starts_at)}</span>
            <span>Seats {seats.join(', ')}</span>
            <span className="text-muted">{bookingRef(booking.id)}</span>
          </div>
        </div>

        {booking.can_cancel && !asking && (
          <button type="button" className={button({ variant: 'dangerOutline', size: 'sm' })} onClick={() => setAsking(true)}>
            Cancel booking
          </button>
        )}
      </div>

      {asking && (
        <div className="flex animate-open flex-wrap items-center justify-between gap-x-4 gap-y-3 rounded-[14px] border border-[#5c2a22] bg-[#1f120e] p-4 text-sm text-[#ffd4cc]">
          <span className="flex-[1_1_260px]">
            Cancel {plural(seats.length, 'seat')} ({seats.join(', ')})? This cannot be undone.
          </span>
          <div className="flex flex-wrap gap-3">
            <button type="button" className={button({ variant: 'ghost', size: 'sm' })} onClick={() => setAsking(false)} disabled={cancelling}>
              Keep it
            </button>
            <button type="button" className={button({ variant: 'danger', size: 'sm' })} onClick={cancel} disabled={cancelling}>
              {cancelling ? <><Spinner /> Cancelling…</> : 'Yes, cancel'}
            </button>
          </div>
        </div>
      )}

      {error && <Alert className="animate-shake" role="alert">{error}</Alert>}
    </article>
  )
}
