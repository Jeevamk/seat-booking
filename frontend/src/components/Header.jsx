import { Link, useLocation } from 'react-router'
import { ArrowUpRight, SeatIcon } from './icons'

// The top bar. Customers see "Movies" and "My bookings" only.
// The admin page passes admin={true}: it gets an "Admin" badge and a link
// back to the customer site. Admin is never linked from the customer side.
export default function Header({ admin = false }) {
  const { pathname } = useLocation()
  const onBookings = pathname.startsWith('/bookings')

  return (
    <header className="header">
      <Link to={admin ? '/admin' : '/'} className="logo">
        <span className="logo__mark">
          <SeatIcon />
        </span>
        <span className="logo__name">Seatline</span>
        {admin && <span className="logo__badge">Admin</span>}
      </Link>

      <nav className="nav" aria-label="Main">
        {admin ? (
          <Link to="/" className="nav__link nav__link--outlined">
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
      className={active ? 'nav__link nav__link--active' : 'nav__link'}
      aria-current={active ? 'page' : undefined}
    >
      {children}
    </Link>
  )
}
