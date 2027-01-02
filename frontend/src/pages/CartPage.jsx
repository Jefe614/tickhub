import { ArrowLeft, CalendarDays, Clock3, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { useCart } from '../context/CartContext.jsx'
import { api } from '../lib/api.js'

function formatPrice(value) {
  return Number(value).toLocaleString('en-KE', {
    style: 'currency',
    currency: 'KES',
    maximumFractionDigits: 0,
  })
}

function formatEventDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date to be announced'
  return date.toLocaleString('en-KE', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatTimeLeft(expiresAt, now) {
  const secondsLeft = Math.max(0, Math.ceil((new Date(expiresAt).getTime() - now) / 1000))
  const minutes = Math.floor(secondsLeft / 60)
  const seconds = secondsLeft % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
}

export default function CartPage() {
  const { token, signOut } = useAuth()
  const { refreshCartCount } = useCart()
  const [cart, setCart] = useState({ items: [], total: '0.00' })
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyHoldId, setBusyHoldId] = useState(null)
  const [checkoutPending, setCheckoutPending] = useState(false)
  const [checkoutResult, setCheckoutResult] = useState(null)
  const [now, setNow] = useState(() => Date.now())

  const fetchCart = useCallback(() => api('/cart/', { token }), [token])

  useEffect(() => {
    let active = true
    fetchCart()
      .then(({ response, data }) => {
        if (!active) return
        if (response.status === 401) {
          signOut()
          return
        }
        if (!response.ok) throw new Error('Could not load your cart.')
        setCart(data)
        setStatus('ready')
        setError('')
      })
      .catch((loadError) => {
        if (!active) return
        setError(loadError.message || 'Could not load your cart.')
        setStatus('error')
      })
    return () => { active = false }
  }, [fetchCart, signOut])

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(intervalId)
  }, [])

  const expiredIds = useMemo(
    () => cart.items
      .filter((item) => new Date(item.expires_at).getTime() <= now)
      .map((item) => item.id)
      .join(','),
    [cart.items, now],
  )

  useEffect(() => {
    if (!expiredIds) return
    let active = true
    fetchCart()
      .then(async ({ response, data }) => {
        if (!active) return
        if (response.status === 401) {
          signOut()
          return
        }
        if (!response.ok) throw new Error('Could not refresh your cart.')
        setCart(data)
        await refreshCartCount()
        setNotice('A reservation expired and its tickets are no longer held.')
      })
      .catch((loadError) => {
        if (active) setError(loadError.message || 'Could not refresh your cart.')
      })
    return () => { active = false }
  }, [expiredIds, fetchCart, refreshCartCount, signOut])

  async function releaseHold(holdId) {
    setBusyHoldId(holdId)
    setError('')
    try {
      const { response } = await api(`/holds/${holdId}/`, {
        token,
        method: 'DELETE',
      })
      if (response.status === 401) {
        signOut()
        return
      }
      if (!response.ok) throw new Error('Could not remove this reservation.')
      setCart((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== holdId),
      }))
      await refreshCartCount()
      setNotice('Reservation removed. The tickets are available again.')
    } catch (releaseError) {
      setError(releaseError.message || 'Could not remove this reservation.')
    } finally {
      setBusyHoldId(null)
    }
  }

  async function confirmCheckout() {
    setCheckoutPending(true)
    setError('')
    try {
      const { response, data } = await api('/checkout/', {
        token,
        method: 'POST',
        body: { hold_ids: activeItems.map((item) => item.id) },
      })
      if (response.status === 401) {
        signOut()
        return
      }
      if (!response.ok) {
        if (response.status === 409) {
          const refreshed = await fetchCart()
          if (refreshed.response.ok) setCart(refreshed.data)
        }
        throw new Error(
          data?.error
            || data?.detail
            || data?.hold_ids?.[0]
            || 'Could not confirm your reservations.',
        )
      }
      setCheckoutResult(data)
      await refreshCartCount()
    } catch (checkoutError) {
      setError(checkoutError.message || 'Could not confirm your reservations.')
    } finally {
      setCheckoutPending(false)
    }
  }

  const total = cart.items.reduce((sum, item) => {
    if (new Date(item.expires_at).getTime() <= now) return sum
    return sum + Number(item.subtotal)
  }, 0)

  if (status === 'loading') {
    return <div className="page-width state-panel"><span className="loading-spinner" />Loading your cart...</div>
  }
  if (status === 'error') {
    return <div className="page-width state-panel state-error">{error}</div>
  }

  const activeItems = cart.items.filter((item) => new Date(item.expires_at).getTime() > now)

  if (checkoutResult) {
    return (
      <section className="cart-page page-width">
        <div className="checkout-success">
          <span className="eyebrow">ORDER CONFIRMED</span>
          <h1>You&apos;re <em>all set.</em></h1>
          <p>
            {checkoutResult.orders.length} {checkoutResult.orders.length === 1 ? 'ticket is' : 'tickets are'} confirmed
            {' '}for {formatPrice(checkoutResult.total)}. This demo checkout does not process a payment.
          </p>
          <Link to="/tickets" className="button button-dark">View my tickets</Link>
        </div>
      </section>
    )
  }

  return (
    <section className="cart-page page-width">
      <Link to="/" className="back-link"><ArrowLeft size={16} /> Discover events</Link>
      <div className="cart-heading">
        <div>
          <span className="eyebrow">YOUR RESERVED INVENTORY</span>
          <h1>Your <em>cart.</em></h1>
          <p>These tickets are held temporarily while you decide.</p>
        </div>
        <span className="cart-item-count">{activeItems.length} {activeItems.length === 1 ? 'reservation' : 'reservations'}</span>
      </div>

      {notice && <div className="cart-notice" role="status">{notice}</div>}
      {error && <div className="cart-notice cart-notice-error" role="alert">{error}</div>}

      {activeItems.length === 0 ? (
        <div className="empty-tickets">
          <span className="empty-ticket-icon"><Clock3 size={27} /></span>
          <h2>Your cart is empty.</h2>
          <p>Choose an event and reserve a seat or ticket to get started.</p>
          <Link to="/" className="button button-dark">Discover events <ArrowLeft className="arrow-down-icon" size={16} /></Link>
        </div>
      ) : (
        <>
          <div className="cart-list">
            {activeItems.map((item) => (
              <article className="cart-item" key={item.id}>
                <div className="cart-item-main">
                  <span className="eyebrow">{item.ticket_kind === 'reserved' ? 'RESERVED SEAT' : 'GENERAL ADMISSION'}</span>
                  <h2><Link to={`/events/${item.event_id}`}>{item.event_title}</Link></h2>
                  <div className="cart-item-meta">
                    <span><CalendarDays size={15} />{formatEventDate(item.starts_at)}</span>
                    <span>
                      {item.ticket_kind === 'reserved'
                        ? `${item.section} · ${item.level}, row ${item.row}, seat ${item.number}`
                        : item.ticket_name}
                    </span>
                  </div>
                </div>
                <div className="cart-item-total">
                  <span>{formatPrice(item.price)} × {item.quantity}</span>
                  <strong>{formatPrice(item.subtotal)}</strong>
                </div>
                <div className="cart-item-actions">
                  <span className={`hold-countdown${new Date(item.expires_at).getTime() - now < 60000 ? ' is-urgent' : ''}`}>
                    <Clock3 size={15} />Held for {formatTimeLeft(item.expires_at, now)}
                  </span>
                  <button
                    className="cart-remove-button"
                    type="button"
                    disabled={busyHoldId !== null || checkoutPending}
                    onClick={() => releaseHold(item.id)}
                  >
                    <Trash2 size={15} />{busyHoldId === item.id ? 'Releasing...' : 'Remove'}
                  </button>
                </div>
              </article>
            ))}
          </div>

          <aside className="cart-summary">
            <div className="cart-summary-total"><span>Reserved total</span><strong>{formatPrice(total)}</strong></div>
            <p>Your reservations expire when the timer runs out. This demo confirms orders without processing payment.</p>
            <button
              className="button button-dark"
              type="button"
              disabled={checkoutPending || busyHoldId !== null}
              onClick={confirmCheckout}
            >
              {checkoutPending ? 'Confirming...' : 'Confirm tickets'}
            </button>
          </aside>
        </>
      )}
    </section>
  )
}
