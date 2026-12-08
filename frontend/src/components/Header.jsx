import { Link, useLocation } from 'react-router'
import { ArrowUpRight, SeatIcon } from './icons'
import { cx } from './ui'

const navLink = 'inline-flex items-center gap-2 rounded-full px-4 py-2.5 text-sm no-underline transition-colors'

// The top bar. Customers see "Movies" and "My bookings" only.
// The admin page passes admin={true}: it gets an "Admin" badge and a link
// back to the customer site. Admin is never linked from the customer side.
export default function Header({ admin = false }) {
  const { pathname } = useLocation()
  const onBookings = pathname.startsWith('/bookings')

  return (
    <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#1f2419] py-5.5">
      <Link to={admin ? '/admin' : '/'} className="flex items-center gap-2.5 text-ink no-underline">
        <span className="grid size-9 place-items-center rounded-[10px] bg-accent text-bg">
          <SeatIcon />
        </span>
        <span className="font-display text-[22px] font-bold tracking-tight">Seatline</span>
        {admin && (
          <span className="rounded-lg border border-accent px-2.5 py-1 text-xs font-bold uppercase tracking-[0.08em] text-accent">
            Admin
          </span>
        )}
      </Link>

      <nav className="flex flex-wrap gap-1.5" aria-label="Main">
        {admin ? (
          <Link to="/" className={cx(navLink, 'border border-line-2 font-medium text-ink-2 hover:bg-[#151a10] hover:text-ink')}>
            View customer site <ArrowUpRight />
          </Link>
        ) : (
          <>
            <NavItem to="/" active={!onBookings}>Movies</NavItem>
            <NavItem to="/bookings" active={onBookings}>My bookings</NavItem>
          </>
        )}
      </nav>
    </header>
  )
}

function NavItem({ to, active, children }) {
  return (
    <Link
      to={to}
      className={cx(
        navLink,
        active ? 'bg-raised font-semibold text-accent' : 'font-medium text-ink-2 hover:bg-[#151a10] hover:text-ink',
      )}
      aria-current={active ? 'page' : undefined}
    >
      {children}
    </Link>
  )
}
