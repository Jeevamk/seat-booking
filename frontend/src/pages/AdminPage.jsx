import { useEffect, useState } from 'react'
import { api } from '../api'
import Header from '../components/Header'
import {
  Alert, button, card, container, cx, eyebrow, FieldError, inputClass, labelClass, PageHead, pageTitle, sidePanel, Spinner,
} from '../components/ui'
import { dayKey, formatDay, formatTime, formatTimeRange, plural } from '../lib/format'

// Admin: add a show to a theatre.
// This page is reached only by typing /admin. It is not linked from the
// customer pages, but it is NOT protected (auth is out of scope): see DECISIONS.md.

const MINUTE = 60_000
const TIMELINE_FROM = 9 // 09:00
const TIMELINE_TO = 24 // midnight
const HOURS = Array.from({ length: TIMELINE_TO - TIMELINE_FROM }, (_, i) => TIMELINE_FROM + i)

/** "2026-12-08" + "16:30" -> a Date at that moment in India. */
const istDate = (date, time) => new Date(`${date}T${time}:00+05:30`)

export default function AdminPage() {
  const [theatres, setTheatres] = useState([])
  const [form, setForm] = useState({
    theatreId: '',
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

  useEffect(() => {
    api.getTheatres()
      .then((list) => {
        setTheatres(list)
        setForm((f) => ({ ...f, theatreId: f.theatreId || String(list[0]?.id ?? '') }))
      })
      .catch((err) => setServerError(err.message))
  }, [])

  useEffect(() => {
    if (!form.theatreId) return
    let ignore = false
    api.getShows(form.theatreId)
      .then((result) => { if (!ignore) setShows(result.shows) })
      .catch((err) => { if (!ignore) setServerError(err.message) })
    return () => { ignore = true }
  }, [form.theatreId, reload])

  // One handler for every input: name="movieTitle" updates form.movieTitle.
  function update(event) {
    const { name, value } = event.target
    setForm((f) => ({ ...f, [name]: value }))
    setCreated(null)
    setServerError('')
  }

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
        theatre_id: Number(form.theatreId),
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

  return (
    <>
      <div className={container(false, false)}>
        <Header admin />
      </div>
      <main className={container()}>
        <PageHead>
          <span className={eyebrow}>Admin</span>
          <h1 className={pageTitle}>Add a show</h1>
          <p className="text-muted">Shows in the same theatre cannot overlap. The timeline below checks as you type.</p>
        </PageHead>

        <div className="flex flex-wrap items-start gap-7">
          <form
            className={cx(card, 'flex min-w-0 flex-[999_1_560px] animate-rise flex-col gap-5 [animation-delay:60ms]')}
            onSubmit={submit}
            noValidate
          >
            <div className="grid gap-3.5 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <label className={labelClass} htmlFor="theatreId">Theatre</label>
                <select id="theatreId" name="theatreId" className={inputClass()} value={form.theatreId} onChange={update}>
                  {theatres.map((t) => <option key={t.id} value={t.id}>{t.name}, {t.city}</option>)}
                </select>
              </div>
              <Field label="Movie title" name="movieTitle" value={form.movieTitle} onChange={update} error={errors.movieTitle} />
            </div>

            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Date" name="date" type="date" value={form.date} onChange={update} error={errors.start} />
              <div className="grid grid-cols-2 gap-3.5">
                <Field label="Starts (IST)" name="start" type="time" value={form.start} onChange={update} />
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
      </main>
    </>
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
