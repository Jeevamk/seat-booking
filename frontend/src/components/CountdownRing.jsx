import { cx } from './ui'

// The circular hold timer on the checkout page.
// The ring is an SVG circle whose visible length shrinks as time runs out:
// strokeDasharray = full length, strokeDashoffset = the part hidden.

const RADIUS = 34
const CIRCUMFERENCE = 2 * Math.PI * RADIUS // about 213.6

export function ringColor(secondsLeft) {
  if (secondsLeft > 120) return 'var(--color-accent)'
  if (secondsLeft > 60) return 'var(--color-warn)'
  return 'var(--color-danger)'
}

export function formatClock(secondsLeft) {
  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export default function CountdownRing({ remainingMs, totalMs }) {
  const secondsLeft = Math.max(0, Math.ceil(remainingMs / 1000))
  const fraction = totalMs > 0 ? Math.min(1, Math.max(0, remainingMs / totalMs)) : 0
  const color = ringColor(secondsLeft)

  return (
    <div className={cx('relative size-21 flex-none', secondsLeft <= 60 && 'animate-throb')}>
      <svg width="84" height="84" viewBox="0 0 84 84" className="-rotate-90" aria-hidden="true">
        <circle cx="42" cy="42" r={RADIUS} fill="none" stroke="var(--color-line)" strokeWidth="6" />
        <circle
          cx="42"
          cy="42"
          r={RADIUS}
          fill="none"
          stroke={color}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - fraction)}
          className="transition-[stroke-dashoffset,stroke] duration-1000 ease-linear"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-[19px] font-bold" style={{ color }}>
        {formatClock(secondsLeft)}
      </span>
    </div>
  )
}
