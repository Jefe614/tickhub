import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => localStorage.getItem('token') || '')
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(Boolean(localStorage.getItem('token')))
  const [authError, setAuthError] = useState('')

  useEffect(() => {
    let active = true

    async function loadAccount() {
      try {
        const { response, data } = await api('/me/', { token })
        if (!active) return
        if (response.status === 401) {
          localStorage.removeItem('token')
          setToken('')
          setUser(null)
          setAuthLoading(false)
          return
        }
        if (!response.ok) throw new Error('Account verification failed')
        setUser(data)
        setAuthError('')
      } catch {
        if (active) setAuthError('Could not verify your account. Check the connection and try again.')
      } finally {
        if (active) setAuthLoading(false)
      }
    }

    if (!token) return undefined

    loadAccount()
    return () => {
      active = false
    }
  }, [token])

  const value = useMemo(
    () => ({
      token,
      user,
      isStaff: Boolean(user?.is_staff),
      authLoading,
      authError,
      isAuthenticated: Boolean(token),
      signIn(nextToken, nextUser) {
        localStorage.setItem('token', nextToken)
        setToken(nextToken)
        setUser(nextUser)
        setAuthLoading(true)
        setAuthError('')
      },
      signOut() {
        localStorage.removeItem('token')
        setToken('')
        setUser(null)
        setAuthLoading(false)
        setAuthError('')
      },
    }),
    [token, user, authLoading, authError],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
