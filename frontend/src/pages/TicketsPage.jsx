import { ArrowRight, CalendarDays, Ticket } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { api } from '../lib/api.js'

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return date.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
}

export default function TicketsPage() {
  const { token, signOut } = useAuth()
  const [orders, setOrders] = useState([])
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true
    api('/my-orders/', { token })
      .then(({ response, data }) => {
        if (!active) return
        if (response.status === 401) {
          signOut()
          return
        }
        if (!response.ok) {
          setStatus('error')
          return
        }
        setOrders(Array.isArray(data) ? data : [])
        setStatus('ready')
      })
      .catch(() => {
        if (active) setStatus('error')
      })
    return () => { active = false }
  }, [signOut, token])

  if (status === 'loading') return <div className="page-width state-panel"><span className="loading-spinner" />Finding your tickets...</div>
  if (status === 'error') return <div className="page-width state-panel state-error">We could not load your tickets. Please try again later.</div>

  return (
    <section className="tickets-page page-width">
      <div className="tickets-heading">
        <span className="eyebrow">ALL YOUR LIVE PLANS</span>
        <h1>Your <em>tickets.</em></h1>
        <p>Every good night starts somewhere.</p>
      </div>
      {orders.length === 0 ? (
        <div className="empty-tickets">
          <span className="empty-ticket-icon"><Ticket size={29} /></span>
          <h2>Nothing on the calendar. Yet.</h2>
          <p>Your next story is out there waiting.</p>
          <Link to="/" className="button button-dark">Discover events <ArrowRight size={17} /></Link>
        </div>
      ) : (
        <div className="ticket-list">
          {orders.map((order, index) => (
            <article className="ticket-card" key={order.id}>
              <div className="ticket-card-main">
                <span className="eyebrow">TICKETHUB · {order.category || 'EVENT'} PASS</span>
                <h2>{order.event_title}</h2>
                <span className="ticket-number">Ticket #{String(order.id).padStart(5, '0')}</span>
                <span className={`ticket-checkin-status${order.checked_in_at ? ' is-used' : ''}`}>
                  {order.checked_in_at ? 'Already checked in' : 'Ready for entry'}
                </span>
              </div>
              <div className="ticket-card-stub">
                <div className="ticket-qr">
                  <QRCodeSVG value={order.ticket_code} size={88} level="M" title={`Entry QR code for ${order.event_title}`} />
                </div>
                <Ticket size={22} />
                <span>{order.ticket_kind === 'reserved' ? 'RESERVED SEAT' : 'TICKET TYPE'}</span>
                <strong>{order.ticket_kind === 'reserved' ? `${order.section} · ${order.row}-${order.number}` : order.ticket_name}</strong>
                <span>{Number(order.price).toLocaleString('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 })}</span>
                <span className="ticket-date"><CalendarDays size={14} />{formatDate(order.created_at)}</span>
              </div>
              <span className="ticket-index">{String(index + 1).padStart(2, '0')}</span>
            </article>
          ))}
        </div>
      )}
      <button className="text-button tickets-signout" type="button" onClick={signOut}>Sign out</button>
    </section>
  )
}
