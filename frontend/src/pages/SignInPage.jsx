import { ArrowRight, Eye, EyeOff, Ticket } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { api } from '../lib/api.js'

export default function SignInPage() {
  const { isAuthenticated, isStaff, authLoading, signIn } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const destination = location.state?.from?.pathname || location.state?.from || '/tickets'

  if (isAuthenticated && authLoading) {
    return <section className="page-width py-20 text-center text-sm text-[#69756b]">Checking your account...</section>
  }
  if (isAuthenticated) return <Navigate to={isStaff ? '/admin' : destination} replace />

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)
    const form = new FormData(event.currentTarget)
    try {
      const { response, data } = await api('/token/', {
        method: 'POST',
        body: { username: form.get('username'), password: form.get('password') },
      })
      if (!response.ok || !data?.token) {
        setError('Those details didn’t match. Check your username and password.')
        return
      }
      const account = await api('/me/', { token: data.token })
      if (!account.response.ok || !account.data) {
        setError('We could not verify this account. Please try again.')
        return
      }
      signIn(data.token, account.data)
      navigate(account.data.is_staff ? '/admin' : destination, { replace: true })
    } catch {
      setError('Could not reach TickHub. Check that the server is running and try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <section className="auth-page page-width">
      <div className="auth-art">
        <span className="eyebrow">GOOD THINGS HAPPEN LIVE</span>
        <div className="auth-art-shape">TH</div>
        <p>Your people.<br /><em>Your place.</em></p>
        <span className="auth-art-footer">WE’LL SAVE YOU A SEAT.</span>
      </div>
      <div className="auth-panel">
        <span className="eyebrow">WELCOME BACK</span>
        <h1>Get back<br />to <em>the good stuff.</em></h1>
        <p className="auth-description">Sign in to pick up where the good times start.</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor="username">Username</label>
          <input id="username" name="username" autoComplete="username" placeholder="Your username" required />
          <div className="password-label"><label htmlFor="password">Password</label></div>
          <div className="password-input">
            <input
              id="password"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Your password"
              required
            />
            <button type="button" aria-label={showPassword ? 'Hide password' : 'Show password'} onClick={() => setShowPassword((shown) => !shown)}>
              {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button-dark auth-submit" type="submit" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'} <ArrowRight size={17} />
          </button>
        </form>
        <div className="auth-footnote"><Ticket size={16} /> Tickets, right where you left them.</div>
        <p className="auth-account-note">Account registration is not available yet. Ask your event organizer for access.</p>
        <Link className="auth-back-link" to="/">Back to discover</Link>
      </div>
    </section>
  )
}
