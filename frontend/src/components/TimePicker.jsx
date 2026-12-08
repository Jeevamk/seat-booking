import { useEffect, useRef, useState } from 'react'
import { Clock } from './icons'
import { cx, inputClass } from './ui'

// A time picker in the app's own style, used instead of <input type="time">,
// whose pop-up list is drawn by the browser and cannot be styled.
//
// value / onChange use "HH:MM" (24-hour), the same as <input type="time">.
// Hours 00-23 on the left, minutes in 5-minute steps on the right: shows
// start on round times, and 12 choices are quicker to scan than 60.
// Picking a minute closes the picker; Escape or a click outside closes it too.

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

// "relative" makes each cell's offsetTop count from the top of its column.
const column = 'relative flex max-h-60 flex-col gap-0.5 overflow-y-auto pr-0.5 [scrollbar-width:thin]'

/**
 * Scrolls only the cell's own column (not the page, as scrollIntoView
 * would): to the middle when opening, or just enough to show it.
 */
function scrollInColumn(cell, center) {
  const col = cell.parentElement
  const top = cell.offsetTop
  const bottom = top + cell.offsetHeight
  if (center) col.scrollTop = top - (col.clientHeight - cell.offsetHeight) / 2
  else if (top < col.scrollTop) col.scrollTop = top
  else if (bottom > col.scrollTop + col.clientHeight) col.scrollTop = bottom - col.clientHeight
}

export default function TimePicker({ id, value, onChange, hasError }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const [hour = '', minute = ''] = (value || '').split(':')

  // Close on a click outside.
  useEffect(() => {
    if (!open) return
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // On open, scroll both columns so the chosen hour and minute are in view,
  // and move keyboard focus to the chosen hour.
  useEffect(() => {
    if (!open) return
    const root = rootRef.current
    root.querySelectorAll('[aria-pressed="true"]').forEach((el) => scrollInColumn(el, true))
    root.querySelector('[data-column="hour"][aria-pressed="true"]')?.focus({ preventScroll: true })
  }, [open])

  function close() {
    setOpen(false)
    buttonRef.current?.focus()
  }

  function pickHour(h) {
    onChange(`${h}:${minute || '00'}`)
  }

  function pickMinute(m) {
    onChange(`${hour || '00'}:${m}`)
    close()
  }

  // ↑ ↓ move inside a column, ← → jump between the columns.
  function onKeyDown(event) {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    const current = event.target.closest('[data-column]')
    if (!current) return
    const columnName = current.dataset.column
    const cells = [...rootRef.current.querySelectorAll(`[data-column="${columnName}"]`)]
    const index = cells.indexOf(current)
    let next = null
    if (event.key === 'ArrowDown') next = cells[Math.min(index + 1, cells.length - 1)]
    if (event.key === 'ArrowUp') next = cells[Math.max(index - 1, 0)]
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
      const other = columnName === 'hour' ? 'minute' : 'hour'
      next = rootRef.current.querySelector(`[data-column="${other}"][aria-pressed="true"]`) ??
        rootRef.current.querySelector(`[data-column="${other}"]`)
    }
    if (next) {
      event.preventDefault()
      next.focus({ preventScroll: true })
      scrollInColumn(next, false)
    }
  }

  const cell = (selected) => cx(
    'w-full cursor-pointer rounded-lg py-2 text-center font-medium tabular-nums transition-colors duration-100',
    'focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent',
    selected ? 'bg-accent font-bold text-bg' : 'text-ink-2 hover:bg-raised hover:text-ink',
  )

  return (
    <div ref={rootRef} className="relative" onKeyDown={onKeyDown}>
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-invalid={Boolean(hasError)}
        onClick={() => setOpen((o) => !o)}
        className={cx(inputClass(hasError), 'flex cursor-pointer items-center justify-between gap-3 text-left tabular-nums', open && 'border-accent')}
      >
        <span className={cx(!value && 'text-muted')}>{value || '--:--'}</span>
        <span className={cx('flex flex-none transition-colors', open ? 'text-accent' : 'text-muted')}>
          <Clock />
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Choose a time"
          className="absolute left-0 top-[calc(100%+6px)] z-30 flex w-full min-w-48 animate-open flex-col gap-2 rounded-xl border border-line-2 bg-surface-2 p-2 shadow-[0_18px_40px_rgba(0,0,0,0.55)]"
        >
          <div className="grid grid-cols-2 gap-2 px-1 text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
            <span className="text-center">Hour</span>
            <span className="text-center">Min</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div className={column}>
              {HOURS.map((h) => (
                <button key={h} type="button" data-column="hour" aria-pressed={h === hour} aria-label={`${h} hours`} className={cell(h === hour)} onClick={() => pickHour(h)}>
                  {h}
                </button>
              ))}
            </div>
            <div className={column}>
              {MINUTES.map((m) => (
                <button key={m} type="button" data-column="minute" aria-pressed={m === minute} aria-label={`${m} minutes`} className={cell(m === minute)} onClick={() => pickMinute(m)}>
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
