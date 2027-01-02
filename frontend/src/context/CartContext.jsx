import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from './AuthContext.jsx'
import { api } from '../lib/api.js'

const CartContext = createContext(null)

export function CartProvider({ children }) {
  const { token, isAuthenticated, signOut } = useAuth()
  const [items, setItems] = useState([])
  const [countError, setCountError] = useState('')
  const [notification, setNotification] = useState('')
  const [now, setNow] = useState(() => Date.now())
  const notificationTimer = useRef(null)

  const refreshCartCount = useCallback(async () => {
    if (!isAuthenticated) {
      setItems([])
      setCountError('')
      return
    }

    try {
      const { response, data } = await api('/cart/', { token })
      if (response.status === 401) {
        setItems([])
        setCountError('')
        signOut()
        return
      }
      if (!response.ok || !Array.isArray(data?.items)) {
        throw new Error('Could not update the cart count.')
      }
      setItems(data.items)
      setCountError('')
    } catch (error) {
      setItems([])
      setCountError(error.message || 'Could not update the cart count.')
    }
  }, [isAuthenticated, signOut, token])

  const showCartNotification = useCallback((message) => {
    setNotification(message)
    if (notificationTimer.current !== null) {
      window.clearTimeout(notificationTimer.current)
    }
    notificationTimer.current = window.setTimeout(() => {
      setNotification('')
      notificationTimer.current = null
    }, 3500)
  }, [])

  useEffect(() => {
    refreshCartCount()
  }, [refreshCartCount])

  useEffect(() => {
    const nextExpiry = items.reduce((soonest, item) => {
      const expiresAt = new Date(item.expires_at).getTime()
      if (expiresAt <= now) return soonest
      return soonest === null ? expiresAt : Math.min(soonest, expiresAt)
    }, null)
    if (nextExpiry === null) return undefined
    const timeoutId = window.setTimeout(
      () => setNow(Date.now()),
      Math.max(nextExpiry - now, 0) + 10,
    )
    return () => window.clearTimeout(timeoutId)
  }, [items, now])

  useEffect(() => () => {
    if (notificationTimer.current !== null) {
      window.clearTimeout(notificationTimer.current)
    }
  }, [])

  const cartCount = useMemo(
    () => items.reduce((count, item) => {
      if (new Date(item.expires_at).getTime() <= now) return count
      return count + Number(item.quantity || 0)
    }, 0),
    [items, now],
  )

  const value = useMemo(
    () => ({
      cartCount,
      countError,
      notification,
      refreshCartCount,
      showCartNotification,
    }),
    [cartCount, countError, notification, refreshCartCount, showCartNotification],
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart() {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart must be used within CartProvider')
  return context
}
