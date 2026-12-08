import { Navigate, useLocation } from 'react-router-dom'
import { getAdminSession } from '../lib/api'

export default function ProtectedRoute({ children }) {
  const loc = useLocation()
  if (!getAdminSession()) return <Navigate to="/admin/login" replace state={{ from: loc.pathname }} />
  return children
}
