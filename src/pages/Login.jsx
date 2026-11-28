import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, CircleDot, Eye, EyeOff, LockKeyhole } from 'lucide-react'
import { useAuth } from '../auth/AuthContext.jsx'

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [status, setStatus] = useState('idle')
  const [message, setMessage] = useState('')
  const { role, session, loading, signIn } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (loading || !session || !role) return
    if (role === 'super_admin') navigate('/super-admin', { replace: true })
    else if (role === 'admin') navigate('/admin', { replace: true })
    else if (role === 'coordinator') navigate('/coordinator', { replace: true })
  }, [loading, session, role, navigate])

  async function handleSubmit(event) {
    event.preventDefault()
    setStatus('saving')
    setMessage('Signing in...')

    try {
      await signIn(email, password)
      setStatus('success')
      setMessage('Sign-in confirmed.')
    } catch (error) {
      setStatus('error')
      setMessage(error.message || 'Sign-in failed.')
    }
  }

  return (
    <main className="login-shell">
      <section className="login-panel">
        <Link className="login-brand" to="/">
          <span className="brand-mark"><CircleDot size={21} /></span>
          <span>LIVE<span className="brand-accent">SCORE</span></span>
        </Link>

        <div className="login-card">
          <Link className="back-link" to="/"><ArrowLeft size={16} />View public scores</Link>
          <div className="login-heading">
            <span className="lock-mark"><LockKeyhole size={20} /></span>
            <div>
              <p>Staff access</p>
              <h1>Sign in</h1>
            </div>
          </div>

          <form onSubmit={handleSubmit}>
            <label htmlFor="email">Email or login ID</label>
            <input
              id="email"
              name="email"
              type="text"
              autoComplete="username"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Enter login credentials"
              required
            />

            <label htmlFor="password">Password</label>
            <div className="password-field">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter password"
                required
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((visible) => !visible)}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>

            {message && <p className={`login-message ${status}`}>{message}</p>}

            <button className="signin-button" type="submit" disabled={status === 'saving'}>
              {status === 'saving' ? 'Signing in...' : 'Sign in'}
            </button>
          </form>
        </div>
      </section>
      <aside className="login-visual" aria-hidden="true">
        <div className="visual-score">
          <span>LIVE EVENT OPERATIONS</span>
          <strong>Scores that stay in sync.</strong>
        </div>
      </aside>
    </main>
  )
}
