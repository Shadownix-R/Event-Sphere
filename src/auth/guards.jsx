import { Navigate } from 'react-router-dom'
import { useAuth } from './AuthContext.jsx'

export function ProtectedRoute({ children, roles }) {
  const { loading, session, role } = useAuth()

  if (loading) return <main className="route-loading">Loading account...</main>
  if (!session || !role) return <Navigate to="/login" replace />
  if (roles && !roles.includes(role)) {
    return <Navigate to={role === 'coordinator' ? '/coordinator' : '/admin'} replace />
  }

  return children
}

export function RoleGuard({ children, roles }) {
  const { role, loading } = useAuth()
  if (loading) return null
  if (!roles.includes(role)) return null
  return children
}
