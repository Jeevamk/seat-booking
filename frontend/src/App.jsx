import { Outlet, Route, Routes } from 'react-router'
import Header from './components/Header'
import { container } from './components/ui'
import AdminPage from './pages/AdminPage'
import CheckoutPage from './pages/CheckoutPage'
import HomePage from './pages/HomePage'
import MyBookingsPage from './pages/MyBookingsPage'
import NotFoundPage from './pages/NotFoundPage'
import SeatMapPage from './pages/SeatMapPage'

// Which page shows for which URL.
// Customer pages share one layout (the header with Movies / My bookings).
// /admin sits outside that layout, so customers never see a link to it.
export default function App() {
  return (
    <Routes>
      <Route element={<CustomerLayout />}>
        <Route index element={<HomePage />} />
        <Route path="shows/:showId" element={<SeatMapPage />} />
        <Route path="checkout/:bookingId" element={<CheckoutPage />} />
        <Route path="bookings" element={<MyBookingsPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
      <Route path="admin" element={<AdminPage />} />
    </Routes>
  )
}

function CustomerLayout() {
  return (
    <>
      <div className={container(false, false)}>
        <Header />
      </div>
      <main>
        {/* The matching child route's page is drawn here. */}
        <Outlet />
      </main>
    </>
  )
}
