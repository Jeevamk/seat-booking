import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { api } from '../api'
import Header from '../components/Header'
import { ArrowRight, Crosshair, MapPin, Plus } from '../components/icons'
import Select from '../components/Select'
import TimePicker from '../components/TimePicker'
import {
  Alert, button, card, container, cx, eyebrow, FieldError, inputClass, labelClass, PageHead, pageTitle, sidePanel, Spinner,
} from '../components/ui'
import { dayKey, formatDay, formatTime, formatTimeRange, plural } from '../lib/format'
import { detectPosition } from '../lib/location'
import { aisleStart } from '../lib/seatPicker'

// Admin: add theatres, and add shows to them.
// This page is reached only by typing /admin. It is not linked from the
// customer pages, but it is NOT protected (auth is out of scope): see DECISIONS.md.
// The open tab and the chosen theatre live in the URL:
// /admin (add show), /admin?tab=theatre, /admin?theatre=7.

const MINUTE = 60_000
const TIMELINE_FROM = 9 // 09:00
const TIMELINE_TO = 24 // midnight
const HOURS = Array.from({ length: TIMELINE_TO - TIMELINE_FROM }, (_, i) => TIMELINE_FROM + i)

/** "2026-12-08" + "16:30" -> a Date at that moment in India. */
const istDate = (date, time) => new Date(`${date}T${time}:00+05:30`)

export default function AdminPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tab = searchParams.get('tab') === 'theatre' ? 'theatre' : 'show'

  const [theatres, setTheatres] = useState(null) // null = still loading
  const [loadError, setLoadError] = useState('')
  const [reloadTheatres, setReloadTheatres] = useState(0)

  useEffect(() => {
    api.getTheatres()
      .then(setTheatres)
      .catch((err) => setLoadError(err.message))
  }, [reloadTheatres])

  function openTab(next, extra = {}) {
    setSearchParams(next === 'theatre' ? { tab: 'theatre' } : extra)
  }

  return (
    <>
      <div className={container(false, false)}>
        <Header admin />
      </div>
      <main className={container()}>
        <PageHead aside={<TabSwitch tab={tab} onChange={openTab} />}>
          <span className={eyebrow}>Admin</span>
          <h1 className={pageTitle}>{tab === 'theatre' ? 'Add a theatre' : 'Add a show'}</h1>
          <p className="text-muted">
            {tab === 'theatre'
              ? 'A new theatre gets its seats right away, and appears for customers in its city.'
              : 'Shows in the same theatre cannot overlap. The timeline below checks as you type.'}
          </p>
        </PageHead>

        {loadError && <Alert className="mb-5">{loadError}</Alert>}

        {tab === 'theatre' ? (
          <AddTheatre
            theatres={theatres ?? []}
            onCreated={() => setReloadTheatres((n) => n + 1)}
            onAddShow={(id) => openTab('show', { theatre: String(id) })}
          />
        ) : (
          // key: a theatre picked in the URL (after "Add a show to it")
          // starts a fresh form with that theatre chosen.
          <AddShow key={searchParams.get('theatre') ?? ''} theatres={theatres ?? []} initialTheatreId={searchParams.get('theatre')} />
        )}
      </main>
    </>
  )
}

// Two buttons that work like tabs: "Add show" | "Add theatre".
function TabSwitch({ tab, onChange }) {
  const item = (value, label) => (
    <button
      type="button"
      role="tab"
      aria-selected={tab === value}
      onClick={() => onChange(value)}
      className={cx(
        'cursor-pointer rounded-full px-4.5 py-2.25 text-sm font-semibold transition',
        tab === value ? 'bg-accent text-bg' : 'text-ink-2 hover:text-ink',
      )}
    >
      {label}
    </button>
  )
  return (
    <div role="tablist" aria-label="What to add" className="flex gap-1 rounded-full border border-line-2 bg-surface p-1">
      {item('show', 'Add show')}
      {item('theatre', 'Add theatre')}
    </div>
  )
}

// ---------- Add show ----------

function AddShow({ theatres, initialTheatreId }) {
  const [form, setForm] = useState({
    theatreId: initialTheatreId ?? '',
    movieTitle: '',
    date: dayKey(new Date(Date.now() + 24 * 60 * MINUTE).toISOString()), // tomorrow, IST
    start: '16:30',
    duration: '120',
  })
  const [shows, setShows] = useState([]) // existing shows of the chosen theatre
  const [reload, setReload] = useState(0) // bump to fetch the shows again
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [created, setCreated] = useState(null)
  const [saving, setSaving] = useState(false)

  // The chosen theatre, or the first one until the admin picks one.
  const theatreId = theatres.some((t) => String(t.id) === form.theatreId) ? form.theatreId : String(theatres[0]?.id ?? '')

  useEffect(() => {
    if (!theatreId) return
    let ignore = false
    api.getShows(theatreId)
      .then((result) => { if (!ignore) setShows(result.shows) })
      .catch((err) => { if (!ignore) setServerError(err.message) })
    return () => { ignore = true }
  }, [theatreId, reload])

  function setField(name, value) {
    setForm((f) => ({ ...f, [name]: value }))
    setCreated(null)
    setServerError('')
  }

  // One handler for every input: name="movieTitle" updates form.movieTitle.
  const update = (event) => setField(event.target.name, event.target.value)

  // The new show as the admin has typed it so far.
  const duration = Number(form.duration)
  const newStart = form.date && form.start ? istDate(form.date, form.start) : null
  const validStart = newStart && !Number.isNaN(newStart.getTime())
  const newEnd = validStart ? new Date(newStart.getTime() + duration * MINUTE) : null

  // The same rule as the database's exclusion constraint: two shows overlap
  // when each one starts before the other ends.
  const clash = validStart
    ? shows.find((s) => new Date(s.starts_at) < newEnd && new Date(s.ends_at) > newStart)
    : null

  // Shows that appear on the chosen day's timeline.
  const dayStart = form.date ? istDate(form.date, '09:00') : null
  const dayEnd = dayStart ? new Date(dayStart.getTime() + (TIMELINE_TO - TIMELINE_FROM) * 60 * MINUTE) : null
  const showsOfDay = dayStart
    ? shows.filter((s) => new Date(s.starts_at) < dayEnd && new Date(s.ends_at) > dayStart)
    : []

  function validate() {
    const found = {}
    const title = form.movieTitle.trim()
    if (!theatreId) found.theatre = 'Add a theatre first.'
    if (!title) found.movieTitle = 'Enter the movie title.'
    else if (title.length > 200) found.movieTitle = 'Title is too long (200 characters max).'
    if (!Number.isInteger(duration) || duration < 30 || duration > 300) {
      found.duration = 'Duration must be 30 to 300 minutes.'
    }
    if (!validStart) found.start = 'Choose a date and start time.'
    else if (newStart <= new Date()) found.start = 'The show must start in the future.'
    return found
  }

  async function submit(event) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    setServerError('')
    try {
      const show = await api.createShow({
        theatre_id: Number(theatreId),
        movie_title: form.movieTitle.trim(),
        starts_at: `${form.date}T${form.start}:00+05:30`,
        duration_minutes: duration,
      })
      setCreated(show)
      setForm((f) => ({ ...f, movieTitle: '' }))
      setReload((n) => n + 1)
    } catch (err) {
      // show_overlap from the server: someone else may have added a show
      // since we loaded the list, so reload it.
      setServerError(err.message)
      if (err.code === 'show_overlap') setReload((n) => n + 1)
    } finally {
      setSaving(false)
    }
  }

  // Grouped by city in the dropdown (the API already sorts by city, name).
  const theatreOptions = theatres.map((t) => ({
    value: t.id,
    label: t.name,
    hint: plural(t.total_seats, 'seat'),
    group: t.city,
  }))

  return (
    <div className="flex flex-wrap items-start gap-7">
      <form
        className={cx(card, 'flex min-w-0 flex-[999_1_560px] animate-rise flex-col gap-5 [animation-delay:60ms]')}
        onSubmit={submit}
        noValidate
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label className={labelClass} htmlFor="theatreId">Theatre</label>
            <Select
              id="theatreId"
              value={theatreId}
              options={theatreOptions}
              onChange={(value) => setField('theatreId', value)}
              placeholder={theatres.length ? 'Choose a theatre' : 'No theatres yet'}
              hasError={errors.theatre}
            />
            {errors.theatre && <FieldError>{errors.theatre}</FieldError>}
          </div>
          <Field label="Movie title" name="movieTitle" value={form.movieTitle} onChange={update} error={errors.movieTitle} />
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Date" name="date" type="date" value={form.date} onChange={update} error={errors.start} />
          <div className="grid grid-cols-2 gap-3.5">
            <div className="flex flex-col gap-2">
              <label className={labelClass} htmlFor="start">Starts (IST)</label>
              <TimePicker id="start" value={form.start} onChange={(value) => setField('start', value)} />
            </div>
            <Field label="Minutes" name="duration" type="number" min="30" max="300" step="5" value={form.duration} onChange={update} error={errors.duration} />
          </div>
        </div>

        {validStart && (
          <div className="flex flex-col gap-2">
            <span className={labelClass}>
              {formatDay(newStart.toISOString())} · new show {formatTimeRange(newStart.toISOString(), newEnd.toISOString())}
            </span>
            <Timeline
              showsOfDay={showsOfDay}
              dayStart={dayStart}
              dayEnd={dayEnd}
              newStart={newStart}
              newEnd={newEnd}
              title={form.movieTitle.trim() || 'New show'}
              clash={Boolean(clash)}
            />
          </div>
        )}

        {clash ? (
          <Alert tone="warn">
            Overlaps “{clash.movie_title}” ({formatTimeRange(clash.starts_at, clash.ends_at)}). Pick another time.
          </Alert>
        ) : validStart && (
          <Alert tone="ok">This slot is free.</Alert>
        )}

        {serverError && <Alert className="animate-shake" role="alert">{serverError}</Alert>}
        {created && (
          <Alert tone="success" className="animate-open" role="status">
            Added “{created.movie_title}” on {formatDay(created.starts_at)} at {formatTime(created.starts_at)} with {plural(created.total_seats, 'seat')}.
          </Alert>
        )}

        <button type="submit" className={cx(button({ size: 'lg' }), 'self-start')} disabled={saving || Boolean(clash)}>
          {saving ? <><Spinner /> Saving…</> : 'Add show'}
        </button>
      </form>

      <aside className={cx(sidePanel, 'gap-3.5 [animation-delay:120ms]')}>
        <span className={eyebrow}>Upcoming at this theatre</span>
        {shows.length === 0 && <p className="text-muted">No upcoming shows.</p>}
        {shows.slice(0, 12).map((s) => (
          <div key={s.id} className="flex justify-between gap-3 text-sm">
            <span>{s.movie_title}</span>
            <span className="whitespace-nowrap text-muted">{formatDay(s.starts_at)} {formatTime(s.starts_at)}</span>
          </div>
        ))}
        {shows.length > 12 && <span className="text-[13px] text-muted">and {shows.length - 12} more</span>}
      </aside>
    </div>
  )
}

// ---------- Add theatre ----------

const EMPTY_THEATRE = { name: '', city: '', latitude: '', longitude: '', rows: '8', seatsPerRow: '12' }

function AddTheatre({ theatres, onCreated, onAddShow }) {
  const [form, setForm] = useState(EMPTY_THEATRE)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [created, setCreated] = useState(null)
  const [saving, setSaving] = useState(false)
  const [locating, setLocating] = useState(false)

  // Cities that already have theatres, each with the middle of its
  // theatres' positions: picking one fills a sensible location.
  const cities = Object.values(
    theatres.reduce((acc, t) => {
      const c = (acc[t.city] ??= { name: t.city, lat: 0, lng: 0, count: 0 })
      c.lat += t.latitude
      c.lng += t.longitude
      c.count += 1
      return acc
    }, {}),
  )

  function setFields(changes) {
    setForm((f) => ({ ...f, ...changes }))
    setCreated(null)
    setServerError('')
  }
  const update = (event) => setFields({ [event.target.name]: event.target.value })

  function pickCity(city) {
    // Fill the location only if the admin has not typed one.
    const fillLocation = form.latitude === '' && form.longitude === ''
    setFields({
      city: city.name,
      ...(fillLocation && {
        latitude: (city.lat / city.count).toFixed(4),
        longitude: (city.lng / city.count).toFixed(4),
      }),
    })
  }

  async function useMyLocation() {
    setLocating(true)
    try {
      const { lat, lng } = await detectPosition()
      setFields({ latitude: lat.toFixed(4), longitude: lng.toFixed(4) })
      setErrors((e) => ({ ...e, location: undefined }))
    } catch {
      setErrors((e) => ({ ...e, location: 'Could not get your location. Type the latitude and longitude instead.' }))
    } finally {
      setLocating(false)
    }
  }

  const rows = Number(form.rows)
  const seatsPerRow = Number(form.seatsPerRow)
  const layoutOk = Number.isInteger(rows) && rows >= 1 && rows <= 26 &&
    Number.isInteger(seatsPerRow) && seatsPerRow >= 2 && seatsPerRow <= 30

  // The same limits as the server, so most mistakes show up before sending.
  function validate() {
    const found = {}
    const name = form.name.trim()
    const city = form.city.trim()
    const lat = Number(form.latitude)
    const lng = Number(form.longitude)
    if (name.length < 2 || name.length > 100) found.name = 'Enter a name (2 to 100 characters).'
    if (city.length < 2 || city.length > 60) found.city = 'Enter a city (2 to 60 characters).'
    if (form.latitude === '' || form.longitude === '') found.location = 'Enter the location, or pick a city or use your location.'
    else if (!(lat >= -90 && lat <= 90) || !(lng >= -180 && lng <= 180)) {
      found.location = 'Latitude must be -90 to 90 and longitude -180 to 180.'
    }
    if (!Number.isInteger(rows) || rows < 1 || rows > 26) found.rows = 'Rows must be 1 to 26 (A to Z).'
    if (!Number.isInteger(seatsPerRow) || seatsPerRow < 2 || seatsPerRow > 30) found.seatsPerRow = 'Seats per row must be 2 to 30.'
    return found
  }

  async function submit(event) {
    event.preventDefault()
    const found = validate()
    setErrors(found)
    if (Object.keys(found).length > 0) return

    setSaving(true)
    setServerError('')
    try {
      const theatre = await api.createTheatre({
        name: form.name.trim(),
        city: form.city.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        rows,
        seats_per_row: seatsPerRow,
      })
      setCreated(theatre)
      setForm(EMPTY_THEATRE)
      onCreated()
    } catch (err) {
      setServerError(err.message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-7">
      <form
        className={cx(card, 'flex min-w-0 flex-[999_1_560px] animate-rise flex-col gap-5 [animation-delay:60ms]')}
        onSubmit={submit}
        noValidate
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Theatre name" name="name" value={form.name} onChange={update} error={errors.name} placeholder="Aura Cinemas" />
          <Field label="City" name="city" value={form.city} onChange={update} error={errors.city} placeholder="Kochi" />
        </div>

        {cities.length > 0 && (
          <div className="-mt-1.5 flex flex-wrap items-center gap-2 text-sm">
            <span className="text-muted">Existing cities:</span>
            {cities.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => pickCity(c)}
                aria-pressed={form.city.trim().toLowerCase() === c.name.toLowerCase()}
                className={cx(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 transition',
                  form.city.trim().toLowerCase() === c.name.toLowerCase()
                    ? 'border-accent text-accent'
                    : 'border-line-2 text-ink-2 hover:border-line-3 hover:text-ink',
                )}
              >
                <MapPin size={13} /> {c.name}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-col gap-2">
          <div className="grid gap-3.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
            <Field label="Latitude" name="latitude" type="number" step="0.0001" value={form.latitude} onChange={update} placeholder="9.9816" />
            <Field label="Longitude" name="longitude" type="number" step="0.0001" value={form.longitude} onChange={update} placeholder="76.2756" />
            <button type="button" className={cx(button({ variant: 'soft' }), 'py-3.5')} onClick={useMyLocation} disabled={locating}>
              {locating ? <><Spinner /> Locating…</> : <><Crosshair /> Use my location</>}
            </button>
          </div>
          {errors.location
            ? <FieldError>{errors.location}</FieldError>
            : <span className="text-[13px] text-muted">Used to show customers the nearest theatres. Picking a city above fills its centre.</span>}
        </div>

        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Rows (A–Z)" name="rows" type="number" min="1" max="26" value={form.rows} onChange={update} error={errors.rows} />
          <Field label="Seats per row" name="seatsPerRow" type="number" min="2" max="30" value={form.seatsPerRow} onChange={update} error={errors.seatsPerRow} />
        </div>

        {serverError && <Alert className="animate-shake" role="alert">{serverError}</Alert>}
        {created && (
          <Alert tone="success" className="animate-open" role="status">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-2">
              Added {created.name} in {created.city} with {plural(created.total_seats, 'seat')}.
              <button type="button" className="inline-flex cursor-pointer items-center gap-1 font-semibold underline-offset-4 hover:underline" onClick={() => onAddShow(created.id)}>
                Add a show to it <ArrowRight size={14} />
              </button>
            </span>
          </Alert>
        )}

        <button type="submit" className={cx(button({ size: 'lg' }), 'self-start')} disabled={saving}>
          {saving ? <><Spinner /> Saving…</> : <><Plus /> Add theatre</>}
        </button>
      </form>

      <aside className={cx(sidePanel, 'gap-4 [animation-delay:120ms]')}>
        <div className="flex items-center justify-between gap-3">
          <span className={eyebrow}>Seat layout</span>
          {layoutOk && <span className="text-sm font-semibold text-accent">{plural(rows * seatsPerRow, 'seat')}</span>}
        </div>
        {layoutOk ? <LayoutPreview rows={rows} seatsPerRow={seatsPerRow} /> : <p className="text-muted">Enter rows and seats per row to see the layout.</p>}
        <p className="text-[13px] leading-relaxed text-muted">
          Customers see the same aisle in the middle. Every row has the same number of seats.
        </p>
      </aside>
    </div>
  )
}

// A small drawing of the seat map: screen on top, rows below, aisle in the middle.
function LayoutPreview({ rows, seatsPerRow }) {
  const aisle = aisleStart(seatsPerRow)
  const letters = Array.from({ length: rows }, (_, i) => String.fromCharCode(65 + i))
  const seats = Array.from({ length: seatsPerRow }, (_, i) => i + 1)
  return (
    <div className="flex flex-col items-center gap-1 overflow-x-auto py-1" aria-label={`${rows} rows of ${seatsPerRow} seats`}>
      <div className="mb-2 h-1 w-4/5 rounded-full bg-accent/70 shadow-[0_0_12px_var(--color-accent)]" />
      {letters.map((letter) => (
        <div key={letter} className="flex items-center gap-0.75">
          <span className="w-3 text-[10px] text-muted">{letter}</span>
          {seats.map((n) => (
            <span key={n} className={cx('size-2 rounded-xs bg-[#55623a]', n === aisle && 'ml-2')} />
          ))}
        </div>
      ))}
    </div>
  )
}

function Field({ label, name, error, ...inputProps }) {
  return (
    <div className="flex flex-col gap-2">
      <label className={labelClass} htmlFor={name}>{label}</label>
      <input id={name} name={name} className={inputClass(error)} aria-invalid={Boolean(error)} {...inputProps} />
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}

// 09:00 to midnight. Existing shows on the top lane, the new show below.
// Positions come from time, so they go in `style` (Tailwind classes are
// fixed at build time; values computed at runtime belong in style).
function Timeline({ showsOfDay, dayStart, dayEnd, newStart, newEnd, title, clash }) {
  const block = 'absolute overflow-hidden whitespace-nowrap rounded-[10px] transition-all duration-300 ease-soft'
  return (
    <div className="overflow-x-auto">
      <div className="relative h-33 min-w-140 rounded-[14px] border border-[#1f2618] bg-bg">
        {HOURS.map((hour) => (
          <div
            key={hour}
            className="absolute inset-y-0 border-l border-dashed border-line"
            style={{ left: `${pct(hour * 60 - TIMELINE_FROM * 60)}%` }}
          >
            <span className="absolute bottom-1.5 left-1 text-[11px] text-[#8c9580]">{String(hour).padStart(2, '0')}</span>
          </div>
        ))}

        {showsOfDay.map((s) => (
          <div
            key={s.id}
            className={cx(block, 'top-3.5 h-13 border border-line-3 bg-soft px-2.5 py-2 text-xs font-semibold')}
            style={place(new Date(s.starts_at), new Date(s.ends_at), dayStart, dayEnd)}
          >
            {s.movie_title}
            <small className="block text-[11px] font-normal text-muted">{formatTimeRange(s.starts_at, s.ends_at)}</small>
          </div>
        ))}

        {newStart < dayEnd && newEnd > dayStart && (
          <div
            className={cx(
              block,
              'top-18 flex h-8.5 items-center border-2 border-dashed px-2.5 text-xs font-bold',
              clash ? 'border-[#ff7a66] bg-[#ff7a66]/12 text-[#ff7a66]' : 'border-accent bg-accent/10 text-accent',
            )}
            style={place(newStart, newEnd, dayStart, dayEnd)}
          >
            {title}
          </div>
        )}
      </div>
    </div>
  )
}

/** Minutes since 09:00 -> percent of the timeline width. */
function pct(minutes) {
  return (minutes / ((TIMELINE_TO - TIMELINE_FROM) * 60)) * 100
}

/** CSS left/width for a block from start to end, clipped to the visible day. */
function place(start, end, dayStart, dayEnd) {
  const from = Math.max(start.getTime(), dayStart.getTime())
  const to = Math.min(end.getTime(), dayEnd.getTime())
  return {
    left: `${pct((from - dayStart.getTime()) / MINUTE)}%`,
    width: `${pct((to - from) / MINUTE)}%`,
  }
}
