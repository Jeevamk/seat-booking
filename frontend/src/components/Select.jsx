import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown } from './icons'
import { cx, inputClass } from './ui'

// A dropdown in the app's own style. The browser's <select> opens a
// system-drawn list (white, with a blue highlight) that CSS cannot style.
//
// options: [{ value, label, hint?, group? }]. Options with the same
// `group` are shown under one heading, in the order given.
//
// Keyboard, like a real select: Enter / Space / ↓ open it, ↑ ↓ Home End
// move, Enter picks, Escape or Tab closes. Screen readers hear a
// "listbox" with "options" through the ARIA roles.
export default function Select({ id, value, options, onChange, placeholder = 'Choose…', hasError }) {
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0) // index of the highlighted option
  const rootRef = useRef(null)
  const listRef = useRef(null)
  const listId = useId()

  const selectedIndex = options.findIndex((o) => String(o.value) === String(value))
  const selected = options[selectedIndex]

  // Close when the user clicks anywhere outside the dropdown.
  useEffect(() => {
    if (!open) return
    function onPointerDown(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open])

  // Keep the highlighted option visible while moving with the keyboard.
  useEffect(() => {
    if (open) listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [open, active])

  function openList() {
    setActive(selectedIndex >= 0 ? selectedIndex : 0)
    setOpen(true)
  }

  function choose(index) {
    onChange(String(options[index].value))
    setOpen(false)
  }

  function onKeyDown(event) {
    if (!open) {
      if (['Enter', ' ', 'ArrowDown', 'ArrowUp'].includes(event.key)) {
        event.preventDefault()
        openList()
      }
      return
    }
    const last = options.length - 1
    const moves = {
      ArrowDown: Math.min(active + 1, last),
      ArrowUp: Math.max(active - 1, 0),
      Home: 0,
      End: last,
    }
    if (event.key in moves) {
      event.preventDefault()
      setActive(moves[event.key])
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      choose(active)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      setOpen(false)
    } else if (event.key === 'Tab') {
      setOpen(false)
    }
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open ? `${listId}-${active}` : undefined}
        aria-invalid={Boolean(hasError)}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={onKeyDown}
        className={cx(inputClass(hasError), 'flex cursor-pointer items-center justify-between gap-3 text-left', open && 'border-accent')}
      >
        <span className={cx('truncate', !selected && 'text-muted')}>
          {selected ? selected.label : placeholder}
          {selected?.hint && <span className="text-muted"> · {selected.hint}</span>}
        </span>
        <span className={cx('flex flex-none text-muted transition-transform duration-200', open && 'rotate-180 text-accent')}>
          <ChevronDown />
        </span>
      </button>

      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          aria-labelledby={id}
          className="absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-72 animate-open overflow-y-auto rounded-xl border border-line-2 bg-surface-2 p-1.5 shadow-[0_18px_40px_rgba(0,0,0,0.55)]"
        >
          {options.map((option, i) => {
            const isSelected = i === selectedIndex
            const newGroup = option.group && option.group !== options[i - 1]?.group
            return (
              <li key={option.value} role="none">
                {newGroup && (
                  <div className="px-3 pb-1 pt-2.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted" aria-hidden="true">
                    {option.group}
                  </div>
                )}
                <div
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isSelected}
                  // pointerdown + preventDefault keeps focus on the button.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => choose(i)}
                  onPointerMove={() => setActive(i)}
                  className={cx(
                    'flex cursor-pointer items-center justify-between gap-3 rounded-lg px-3 py-2.5 transition-colors duration-100',
                    i === active ? 'bg-raised text-ink' : 'text-ink-2',
                    isSelected && 'font-semibold text-accent',
                  )}
                >
                  <span className="min-w-0 truncate">
                    {option.label}
                    {option.hint && <span className="font-normal text-muted"> · {option.hint}</span>}
                  </span>
                  {isSelected && <Check size={14} />}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
