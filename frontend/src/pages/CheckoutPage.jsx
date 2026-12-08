import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { api } from '../api'
import CountdownRing from '../components/CountdownRing'
import { ArrowRight, Check, Hourglass, Ticket } from '../components/icons'
import {
  Alert, button, card, Chip, container, cx, eyebrow, FieldError, inputClass, labelClass, PageHead, pageTitle, sidePanel, Spinner,
  StateCard, stateText, Steps,
} from '../components/ui'
import { bookingRef, compareSeatLabels, formatDay, formatTime, normalizePhone } from '../lib/format'
import { clearHold, loadHold } from '../lib/holdStorage'

// Step 3: the seats are held; enter name and phone before the timer ends.
// The page has three phases: 'form' -> 'done' (confirmed) or 'expired'.
export default function CheckoutPage() {
  const { bookingId } = useParams()
  // useState(() => ...) runs loadHold only on the first render.
  const [hold] = useState(() => loadHold(bookingId))

  if (!hold) {
    return (
      <div className={container(true)}>
        <StateCard className="mt-12" icon={<Ticket />} title="No seats on hold here">
          <p className={stateText}>
            This hold is finished or was started in another tab. If you completed
            the booking, you can find it under My bookings.
          </p>
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/" className={button()}>Browse shows</Link>
            <Link to="/bookings" className={button({ variant: 'soft' })}>My bookings</Link>
          </div>
        </StateCard>
      </div>
    )
  }
  return <Checkout hold={hold} />
}

function Checkout({ hold }) {
  const { booking, token } = hold
  const navigate = useNavigate()

  const [phase, setPhase] = useState('form')
  const [confirmed, setConfirmed] = useState(null)
  const [now, setNow] = useState(Date.now())

  const remainingMs = hold.deadline - now

  // Tick every second while the form is shown.
  useEffect(() => {
    if (phase !== 'form') return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [phase])

  // Time is up: the server will refuse the confirm, so say so right away.
  useEffect(() => {
    if (phase === 'form' && remainingMs <= 0) {
      clearHold(booking.id)
      setPhase('expired')
    }
  }, [phase, remainingMs, booking.id])

  if (phase === 'done') return <Confirmed booking={confirmed} />
  if (phase === 'expired') return <Expired showId={booking.show_id} />

  // Leaving checkout to an earlier step (Change seats, or a step pill).
  async function leaveTo(path) {
    // Give the seats back right away instead of blocking them for 5 minutes.
    // If this fails the hold simply expires on its own, so we go on anyway.
    try {
      await api.releaseHold(booking.id, token)
    } catch {
      /* ignore */
    }
    clearHold(booking.id)
    navigate(path)
  }

  // Back to the same seat map, with the same seat count already chosen.
  const changeSeats = () => leaveTo(`/shows/${booking.show_id}?seats=${booking.seats.length}`)

  function onConfirmed(result) {
    clearHold(booking.id)
    // Remembered for the next booking (and My bookings uses the phone).
    localStorage.setItem('lastPhone', result.customer_phone ?? '')
    localStorage.setItem('lastName', result.customer_name ?? '')
    setConfirmed(result)
    setPhase('done')
  }

  const urgent = Math.ceil(remainingMs / 1000) <= 60
  const seats = [...booking.seats].sort(compareSeatLabels)

  return (
    <div className={container()}>
      <PageHead
        aside={
          <Steps
            current="Confirm"
            links={{
              // Going back releases the hold first, so these are functions, not URLs.
              City: () => leaveTo('/?change=city'),
              Show: () => leaveTo('/'),
              Seats: changeSeats,
            }}
          />
        }
      >
        <span className={eyebrow}>Almost there</span>
        <h1 className={pageTitle}>Confirm your booking</h1>
      </PageHead>

      <div className="flex flex-wrap items-start gap-7">
        <div className={cx(card, 'flex min-w-0 flex-[999_1_560px] animate-rise flex-col gap-6 [animation-delay:80ms]')}>
          <div
            role="timer"
            aria-live="off"
            className={cx(
              'flex flex-wrap items-center gap-5 rounded-[18px] border bg-[#0e1209] p-4.5 transition-colors duration-300',
              urgent ? 'border-[#5a3e10]' : 'border-line',
            )}
          >
            <CountdownRing remainingMs={remainingMs} totalMs={hold.durationMs} />
            <div className="flex min-w-50 flex-1 flex-col gap-1">
              <strong className="font-display text-xl font-semibold">
                {urgent ? 'Less than a minute left!' : 'Your seats are held'}
              </strong>
              <span className="text-sm leading-normal text-muted">
                No one else can book {seats.join(', ')} until the timer ends.
                Fill in your details to make the booking yours.
              </span>
            </div>
          </div>

          <ConfirmForm booking={booking} token={token} onConfirmed={onConfirmed} onExpired={() => setPhase('expired')} />

          <button type="button" className={cx(button({ variant: 'ghost' }), 'self-start pl-0')} onClick={changeSeats}>
            Change seats
          </button>
        </div>

        <aside className={cx(sidePanel, 'gap-4.5 [animation-delay:160ms]')}>
          <span className={eyebrow}>Booking summary</span>
          <h2 className="text-[26px]">{booking.movie_title}</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2.5 border-t border-line py-4.5 text-sm">
            <Detail term="Theatre">{booking.theatre_name}</Detail>
            <Detail term="Date">{formatDay(booking.show_starts_at)}</Detail>
            <Detail term="Time">{formatTime(booking.show_starts_at)}</Detail>
            <Detail term="Seats">{seats.length}</Detail>
          </dl>
          <div className="flex flex-wrap gap-2">
            {seats.map((seat) => <Chip key={seat}>{seat}</Chip>)}
          </div>
        </aside>
      </div>
    </div>
  )
}

function Detail({ term, children }) {
  return (
    <>
      <dt className="text-muted">{term}</dt>
      <dd className="text-right">{children}</dd>
    </>
  )
}

function ConfirmForm({ booking, token, onConfirmed, onExpired }) {
  // Name and phone from the last booking in this browser, both or neither,
  // so the form is never half filled.
  const [saved] = useState(() => ({
    name: localStorage.getItem('lastName') ?? '',
    phone: localStorage.getItem('lastPhone') ?? '',
  }))
  const [remembered, setRemembered] = useState(Boolean(saved.name && saved.phone))
  const [name, setName] = useState(remembered ? saved.name : '')
  const [phone, setPhone] = useState(remembered ? saved.phone : '')
  const [errors, setErrors] = useState({}) // { name?, phone? }
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Someone else is booking on this browser: forget the saved details.
  function forgetMe() {
    localStorage.removeItem('lastName')
    localStorage.removeItem('lastPhone')
    setName('')
    setPhone('')
    setRemembered(false)
    document.getElementById('name')?.focus()
  }

  function validate() {
    const found = {}
    const trimmed = name.trim()
    if (trimmed.length < 2) found.name = 'Please enter your name (at least 2 letters).'
    else if (trimmed.length > 100) found.name = 'Name is too long (100 characters max).'
    if (!normalizePhone(phone)) found.phone = 'Enter a 10-digit Indian mobile number, e.g. 98470 12345.'
    return found
  }

  async function submit(event) {
    event.preventDefault() // stop the browser's own form submit (page reload)
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSubmitting(true)
    setServerError('')
    try {
      const result = await api.confirmBooking(booking.id, token, name.trim(), phone)
      onConfirmed(result)
    } catch (err) {
      setSubmitting(false)
      if (err.code === 'hold_expired') onExpired()
      else setServerError(err.message)
    }
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={submit} noValidate>
      {remembered && (
        <div className="-mb-1 flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <span>Filled in from your last booking.</span>
          <button type="button" onClick={forgetMe} className="cursor-pointer font-semibold text-accent underline-offset-4 hover:underline">
            Not you? Clear
          </button>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <label className={labelClass} htmlFor="name">Full name</label>
        <input
          id="name"
          className={inputClass(errors.name)}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          placeholder="Enter your full name"
          aria-invalid={Boolean(errors.name)}
          aria-describedby={errors.name ? 'name-error' : undefined}
        />
        {errors.name && <FieldError id="name-error">{errors.name}</FieldError>}
      </div>

      <div className="flex flex-col gap-2">
        <label className={labelClass} htmlFor="phone">Mobile number</label>
        <input
          id="phone"
          className={inputClass(errors.phone)}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          inputMode="tel"
          autoComplete="tel"
          placeholder="Enter your mobile number"
          aria-invalid={Boolean(errors.phone)}
          aria-describedby={errors.phone ? 'phone-error' : 'phone-hint'}
        />
        {errors.phone ? (
          <FieldError id="phone-error">{errors.phone}</FieldError>
        ) : (
          <span id="phone-hint" className="text-[13px] text-muted">You will use this number to find or cancel the booking.</span>
        )}
      </div>

      {serverError && <Alert className="animate-shake" role="alert">{serverError}</Alert>}

      <button type="submit" className={button({ size: 'lg', block: true })} disabled={submitting}>
        {submitting ? <><Spinner /> Confirming…</> : <>Confirm booking <ArrowRight /></>}
      </button>
    </form>
  )
}

// The big round icon on the result screens.
function ResultIcon({ ok, children }) {
  return (
    <div
      className={cx(
        'grid size-18 animate-pop place-items-center rounded-full',
        ok
          ? 'bg-accent text-bg shadow-[0_0_0_10px_rgba(176,240,58,0.12)] [&_path]:animate-draw [&_path]:[stroke-dasharray:40]'
          : 'border border-[#7a4a16] bg-[#2a1c0c] text-[#ffb86b]',
      )}
    >
      {children}
    </div>
  )
}

const resultWrap = 'flex flex-col items-center gap-6 pt-14 text-center'
const resultText = 'max-w-110 text-[15px] leading-relaxed text-muted'
const ticketLabel = 'text-xs font-bold uppercase tracking-[0.1em]'
const ticketBig = 'font-display font-bold tracking-[-0.02em]'

function Confirmed({ booking }) {
  const seats = [...booking.seats].sort(compareSeatLabels)
  return (
    <div className={container(true)}>
      <div className={resultWrap}>
        <ResultIcon ok><Check size={34} /></ResultIcon>
        <h1 className="text-4xl">You're booked!</h1>
        <p className={resultText}>
          Booking {bookingRef(booking.id)} is confirmed for {booking.customer_name}.
          Show this at the counter, or find it any time under My bookings.
        </p>

        {/* The ticket: main part, a dashed "tear" line, then the seats stub. */}
        <div className="flex w-full max-w-130 animate-ticket-in overflow-hidden rounded-[20px] bg-accent text-left text-bg">
          <div className="flex flex-1 flex-col gap-1.5 px-6 py-5.5">
            <span className={ticketLabel}>{booking.theatre_name}</span>
            <span className={cx(ticketBig, 'text-[26px]')}>{booking.movie_title}</span>
            <span className="font-semibold">
              {formatDay(booking.show_starts_at)} · {formatTime(booking.show_starts_at)}
            </span>
            <span className={cx(ticketLabel, 'mt-2')}>Ref {bookingRef(booking.id)}</span>
          </div>
          <div className="flex w-37.5 flex-col justify-center gap-1 border-l-2 border-dashed border-bg/35 px-5 py-5.5">
            <span className={ticketLabel}>Seats</span>
            <span className={cx(ticketBig, seats.length > 3 ? 'text-lg' : 'text-[26px]')}>{seats.join(' ')}</span>
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Link to={`/bookings?phone=${booking.customer_phone}`} className={button()}>My bookings</Link>
          <Link to="/" className={button({ variant: 'soft' })}>Book another show</Link>
        </div>
      </div>
    </div>
  )
}

function Expired({ showId }) {
  return (
    <div className={container(true)}>
      <div className={resultWrap}>
        <ResultIcon><Hourglass /></ResultIcon>
        <h1 className="text-4xl">Your hold expired</h1>
        <p className={resultText}>
          The hold time ran out, so the seats went back on sale. They may still be
          free: pick them again to start a new hold.
        </p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link to={`/shows/${showId}`} className={button()}>Pick seats again</Link>
          <Link to="/" className={button({ variant: 'ghost' })}>All shows</Link>
        </div>
      </div>
    </div>
  )
}
