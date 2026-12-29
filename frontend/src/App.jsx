import { Route, Routes } from 'react-router-dom'
import SiteLayout from './components/SiteLayout.jsx'
import ProtectedRoute from './components/ProtectedRoute.jsx'
import StaffRoute from './components/StaffRoute.jsx'
import HomePage from './pages/HomePage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import EventPage from './pages/EventPage.jsx'
import NotFoundPage from './pages/NotFoundPage.jsx'
import SignInPage from './pages/SignInPage.jsx'
import TicketsPage from './pages/TicketsPage.jsx'
import CartPage from './pages/CartPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<StaffRoute />}>
        <Route path="admin" element={<AdminPage />} />
      </Route>
      <Route element={<SiteLayout />}>
        <Route index element={<HomePage />} />
        <Route path="events/:eventId" element={<EventPage />} />
        <Route path="matches/:eventId" element={<EventPage />} />
        <Route path="login" element={<SignInPage />} />
        <Route element={<ProtectedRoute />}>
          <Route path="cart" element={<CartPage />} />
          <Route path="tickets" element={<TicketsPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}