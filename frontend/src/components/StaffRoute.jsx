import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'

export default function StaffRoute() {
  const { isAuthenticated, isStaff, authLoading, authError } = useAuth()
  const location = useLocation()

  if (!isAuthenticated) {
    return <Navigate to="/login" replace state={{ from: location }} />
  }
  if (authLoading) {
    return <section className="page-width py-20 text-center text-sm text-[#69756b]">Verifying staff access...</section>
  }
  if (authError) {
    return <section className="page-width py-20 text-center text-sm text-[#8a4532]" role="alert">{authError}</section>
  }

  return isStaff ? <Outlet /> : <Navigate to="/" replace />
}
