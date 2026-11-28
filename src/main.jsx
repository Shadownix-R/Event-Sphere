import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import App from './App.jsx'
import Login from './pages/Login.jsx'
import { SuperAdminDashboard, AdminDashboard, CoordinatorDashboard } from './pages/Dashboards.jsx'
import { AuthProvider, useAuth } from './auth/AuthContext.jsx'
import { ProtectedRoute } from './auth/guards.jsx'
import './styles.css'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<App />} />
          <Route path="/login" element={<Login />} />
          <Route path="/super-admin" element={<ProtectedRoute roles={['super_admin']}><SuperAdminDashboard /></ProtectedRoute>} />
          <Route path="/admin" element={<ProtectedRoute roles={['super_admin', 'admin']}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/coordinator" element={<ProtectedRoute roles={['coordinator']}><CoordinatorDashboard /></ProtectedRoute>} />
          <Route path="/dashboard" element={<RoleRedirect />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)

function RoleRedirect() {
  const { role } = useAuth()
  if (role === 'super_admin') return <Navigate to="/super-admin" replace />
  if (role === 'admin') return <Navigate to="/admin" replace />
  if (role === 'coordinator') return <Navigate to="/coordinator" replace />
  return <Navigate to="/" replace />
}
