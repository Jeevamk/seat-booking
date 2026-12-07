// Small building blocks shared by every page. With Tailwind the styles live
// in the class names, so anything used in many places (buttons, inputs,
// alerts...) is written once here instead of copy-pasting long class lists.
import { Alert as AlertIcon, Check, Warning } from './icons'

/** Joins class names, skipping false / null / undefined: cx('a', ok && 'b') */
export function cx(...classes) {
  return classes.filter(Boolean).join(' ')
}

// ---------- Layout ----------

/** The centred page column. bottomSpace=false for the header row. */
export function container(narrow = false, bottomSpace = true) {
  return cx(
    'mx-auto w-full px-4.5 sm:px-8',
    narrow ? 'max-w-240' : 'max-w-300',
    bottomSpace && 'pb-14 sm:pb-18',
  )
}

export const card = 'rounded-3xl border border-line bg-surface p-7'
export const panel = 'rounded-3xl border border-[#1f2618] bg-surface-2 px-6 py-8'
/** The narrow right-hand column on checkout and admin. */
export const sidePanel =
  'flex min-w-0 flex-[1_1_320px] animate-rise flex-col rounded-3xl border border-[#1f2618] bg-surface-2 p-7'
/** Cards that float up on hover. */
export const lift = 'transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-22px_rgba(176,240,58,0.45)]'
export const eyebrow = 'text-xs font-semibold uppercase tracking-[0.1em] text-muted'

// ---------- Buttons ----------

const buttonVariants = {
  primary: 'bg-accent font-bold text-bg',
  soft: 'border border-line-3 bg-soft font-semibold text-accent-soft',
  ghost: 'bg-transparent font-medium text-ink-2',
  dangerOutline: 'border border-[#5c2a22] bg-transparent font-semibold text-[#ff9b8c]',
  danger: 'bg-[#ff7a66] font-bold text-[#1a0905]',
}
const buttonSizes = {
  sm: 'rounded-[10px] px-4 py-2.5 text-sm',
  md: 'rounded-xl px-5.5 py-3.25 text-[15px]',
  lg: 'rounded-[14px] px-6.5 py-3.75 text-base',
}

/** Class names for a button or a link that looks like one. */
export function button({ variant = 'primary', size = 'md', block = false } = {}) {
  return cx(
    'inline-flex cursor-pointer items-center justify-center gap-2 no-underline transition duration-150',
    'hover:-translate-y-px hover:brightness-110 active:scale-[0.97]',
    'disabled:cursor-not-allowed disabled:border-transparent disabled:bg-[#1e2416] disabled:text-[#8c9580] disabled:translate-y-0 disabled:scale-100 disabled:brightness-100',
    buttonVariants[variant],
    buttonSizes[size],
    block && 'w-full',
  )
}

export function Spinner() {
  return <span className="size-4 animate-spin rounded-full border-[2.5px] border-current border-r-transparent" />
}

// ---------- Forms ----------

export function inputClass(hasError) {
  return cx(
    'w-full rounded-xl border-[1.5px] bg-bg px-4 py-3.5 text-base text-ink [color-scheme:dark] transition',
    'focus:border-accent focus:shadow-[0_0_0_4px_rgba(176,240,58,0.15)] focus:outline-none',
    hasError ? 'border-danger' : 'border-line-2',
  )
}
export const labelClass = 'text-sm font-semibold text-ink-2'

export function FieldError({ id, children }) {
  return <span id={id} className="text-[13px] text-danger-text">{children}</span>
}

// ---------- Messages ----------

const alertTones = {
  warn: 'border border-[#7a4a16] bg-[#2a1c0c] text-[#ffd49a]',
  error: 'border border-[#5c2a22] bg-[#1f120e] text-[#ffb4a8]',
  ok: 'border border-line-3 bg-[#141b0b] text-[#d9f27a]',
  success: 'bg-accent font-semibold text-bg',
}
const alertIcons = { warn: Warning, error: AlertIcon, ok: Check, success: Check }

export function Alert({ tone = 'error', className, children, ...props }) {
  const Icon = alertIcons[tone]
  return (
    <div
      className={cx('flex items-start gap-2.5 rounded-[14px] px-4 py-3 text-sm leading-normal', alertTones[tone], className)}
      {...props}
    >
      <span className="mt-px flex-none"><Icon /></span>
      <span>{children}</span>
    </div>
  )
}

const badgeTones = {
  confirmed: 'bg-[#1e2a0a] text-accent',
  cancelled: 'bg-[#22261c] text-muted',
  started: 'bg-[#1b2433] text-[#a9c8ff]',
  warn: 'bg-[#3a2a08] text-[#f5b83d]',
}
export function Badge({ tone, children }) {
  return <span className={cx('whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold', badgeTones[tone])}>{children}</span>
}

export function Chip({ children }) {
  return (
    <span className="animate-pop rounded-[10px] border border-line-3 bg-soft px-3 py-2 text-sm font-semibold text-accent-soft">
      {children}
    </span>
  )
}

/** A grey shimmering block shown while data loads. */
export function Skeleton({ className, style }) {
  return (
    <div
      className={cx('animate-shimmer rounded-[20px] bg-[linear-gradient(90deg,#12160d_0%,#1a2013_50%,#12160d_100%)] bg-size-[200%_100%]', className)}
      style={style}
    />
  )
}

/** Empty states and "not found" messages. */
export function StateCard({ icon, title, children, className }) {
  return (
    <div className={cx('flex flex-col items-center gap-3.5 rounded-3xl border-[1.5px] border-dashed border-line-2 px-6 py-14 text-center', className)}>
      {icon}
      <h2 className="text-2xl">{title}</h2>
      {children}
    </div>
  )
}
export const stateText = 'max-w-110 leading-relaxed text-muted'

// ---------- Steps (1 Theatre > 2 Show > ...) ----------

/** steps: [{ label, state: 'done' | 'current' | 'todo' }] */
export function Steps({ steps, className }) {
  return (
    <ol className={cx('flex flex-wrap gap-2.5 text-sm', className)}>
      {steps.map(({ label, state }, i) => (
        <li
          key={label}
          className={cx(
            'flex items-center gap-2.5 rounded-full border py-2.25 pl-2.25 pr-4',
            state === 'done' && 'border-accent bg-accent font-semibold text-bg',
            state === 'current' && 'border-accent font-semibold text-accent',
            state === 'todo' && 'border-line-2 text-muted',
          )}
        >
          <span
            className={cx(
              'grid size-6 place-items-center rounded-full text-xs',
              state === 'done' ? 'bg-bg text-accent' : 'bg-raised',
            )}
          >
            {state === 'done' ? <Check size={12} /> : i + 1}
          </span>
          {label}
        </li>
      ))}
    </ol>
  )
}

// ---------- Page heading ----------

export function PageHead({ children, aside }) {
  return (
    <div className="flex animate-rise flex-wrap items-end justify-between gap-4 pb-7 pt-8">
      <div className="flex flex-col gap-2.5">{children}</div>
      {aside}
    </div>
  )
}
export const pageTitle = 'text-[44px] leading-[1.05]'
export const metaRow = 'flex flex-wrap gap-x-4.5 gap-y-2 text-[15px] text-ink-2'
