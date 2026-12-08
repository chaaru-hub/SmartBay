import { Navigate, useLocation } from 'react-router-dom'
import { useCustomer } from '../hooks/useCustomer'

/** Sends logged-out visitors to /login, then back here afterwards. */
export default function RequireCustomer({ children }) {
  const customer = useCustomer()
  const loc = useLocation()
  // just deleted their account → go home, not to the login page
  // (the home page clears the flag once it opens)
  if (!customer && sessionStorage.getItem('parkflow_account_deleted')) return <Navigate to="/" replace />
  if (!customer) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />
  if (!customer.full_name) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search, needName: true }} />
  return children
}
