import { ArrowLeft, Armchair, CalendarDays, CircleAlert, LoaderCircle, MapPin, ShieldCheck, Ticket } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import StadiumMap from '../components/StadiumMap.jsx'
import { useAuth } from '../context/AuthContext.jsx'
import { useCart } from '../context/CartContext.jsx'
import { api } from '../lib/api.js'

function formatDate(value) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date to be announced'
  return date.toLocaleString('en-KE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: 'numeric',
    minute: '2-digit',
  })
}

function formatPrice(value) {
  return Number(value).toLocaleString('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 })
}

export default function EventPage() {
  const { eventId } = useParams()
  const navigate = useNavigate()
  const { token, isAuthenticated, signOut } = useAuth()
  const { refreshCartCount, showCartNotification } = useCart()
  const [event, setEvent] = useState(null)
  const [seats, setSeats] = useState([])
  const [status, setStatus] = useState('loading')
  const [loadedEventId, setLoadedEventId] = useState(null)
  const [busyItem, setBusyItem] = useState(null)
  const [notice, setNotice] = useState(null)
  const [cartItems, setCartItems] = useState([])
  const [ticketQuantities, setTicketQuantities] = useState({})
  const [activeLevel, setActiveLevel] = useState('lower')
  const [activeSection, setActiveSection] = useState('ALL')

  const refreshCart = useCallback(async () => {
    if (!isAuthenticated) return
    const { response, data } = await api('/cart/', { token })
    if (response.status === 401) {
      signOut()
      return
    }
    if (!response.ok) throw new Error('Could not refresh your cart.')
    setCartItems(Array.isArray(data.items) ? data.items : [])
  }, [isAuthenticated, signOut, token])

  const loadEvent = useCallback(async () => {
    const eventResult = await api(`/events/${eventId}/`)
    if (!eventResult.response.ok) return { response: eventResult.response, event: null, seats: [] }
    const selectedEvent = eventResult.data
    if (selectedEvent.seating_mode !== 'reserved') {
      return { response: eventResult.response, event: selectedEvent, seats: [] }
    }
    const seatsResult = await api(`/events/${eventId}/seats/`)
    if (!seatsResult.response.ok) return { response: seatsResult.response, event: selectedEvent, seats: null }
    return {
      response: eventResult.response,
      event: selectedEvent,
      seats: Array.isArray(seatsResult.data) ? seatsResult.data : [],
    }
  }, [eventId])

  useEffect(() => {
    let active = true
    loadEvent()
      .then(({ response, event: loadedEvent, seats: loadedSeats }) => {
        if (!active) return
        if (response.status === 404) {
          setLoadedEventId(eventId)
          setStatus('not-found')
          return
        }
        if (!response.ok || loadedSeats === null) {
          setLoadedEventId(eventId)
          setStatus('error')
          return
        }
        setEvent(loadedEvent)
        setSeats(loadedSeats)
        setLoadedEventId(eventId)
        setStatus('ready')
      })
      .catch(() => {
        if (active) {
          setLoadedEventId(eventId)
          setStatus('error')
        }
      })
    return () => { active = false }
  }, [eventId, loadEvent])

  useEffect(() => {
    let active = true
    if (!isAuthenticated) return () => { active = false }
    api('/cart/', { token })
      .then(({ response, data }) => {
        if (!active) return
        if (response.status === 401) {
          signOut()
          return
        }
        if (!response.ok) throw new Error('Could not load your current reservations.')
        setCartItems(Array.isArray(data.items) ? data.items : [])
      })
      .catch(() => {
        if (active) setNotice({ type: 'error', text: 'Could not load your current reservations.' })
      })
    return () => { active = false }
  }, [isAuthenticated, signOut, token])

  const levels = useMemo(() => [...new Set(seats.map((seat) => seat.level))], [seats])
  const selectedLevel = levels.includes(activeLevel) ? activeLevel : levels[0] || ''
  const ownedSeatIds = useMemo(
    () => new Set((isAuthenticated ? cartItems : [])
      .filter((item) => item.ticket_kind === 'reserved')
      .map((item) => item.seat_id)),
    [cartItems, isAuthenticated],
  )

  const availableSeats = useMemo(() => seats.filter((seat) => !seat.is_sold && !seat.is_held).length, [seats])
  const visibleSeats = useMemo(
    () => seats.filter((seat) => {
      if (seat.level !== selectedLevel) return false
      return activeSection === 'ALL' || seat.section === activeSection
    }),
    [selectedLevel, activeSection, seats],
  )
  const seatRows = useMemo(() => {
    const rows = new Map()
    for (const seat of visibleSeats) {
      const key = `${seat.section}-${seat.row}`
      if (!rows.has(key)) rows.set(key, { section: seat.section, row: seat.row, seats: [] })
      rows.get(key).seats.push(seat)
    }
    return [...rows.values()]
  }, [visibleSeats])
  const sections = useMemo(() => [...new Set(seats.filter((seat) => seat.level === selectedLevel).map((seat) => seat.section))], [seats, selectedLevel])

  async function refreshInventory() {
    const result = await loadEvent()
    if (result.response.ok && result.seats !== null) {
      setEvent(result.event)
      setSeats(result.seats)
    }
    await refreshCart()
    await refreshCartCount()
  }

  async function holdSeat(seat) {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/events/${eventId}` } })
      return
    }
    setBusyItem(seat.id)
    setNotice(null)
    try {
      const { response, data } = await api(`/seats/${seat.id}/hold/`, { token, method: 'POST' })
      if (response.status === 201) {
        showCartNotification('Added to cart. Your seat is held for 10 minutes.')
        await refreshInventory()
      } else if (response.status === 409) {
        setNotice({ type: 'error', text: data?.error || 'That seat is no longer available.' })
        await refreshInventory()
      } else if (response.status === 401) {
        signOut()
      } else if (response.status === 429) {
        setNotice({ type: 'error', text: 'Too many attempts. Wait a moment, then try again.' })
      } else {
        setNotice({ type: 'error', text: `Could not complete the purchase (error ${response.status}).` })
      }
    } catch {
      setNotice({ type: 'error', text: 'Could not reach the server. Please try again.' })
    } finally {
      setBusyItem(null)
    }
  }

  async function holdTicketType(ticketType) {
    if (!isAuthenticated) {
      navigate('/login', { state: { from: `/events/${eventId}` } })
      return
    }
    setBusyItem(ticketType.id)
    setNotice(null)
    try {
      const quantity = Math.max(1, Number(ticketQuantities[ticketType.id]) || 1)
      const { response, data } = await api(`/ticket-types/${ticketType.id}/hold/`, {
        token,
        method: 'POST',
        body: { quantity },
      })
      if (response.status === 201) {
        showCartNotification(`Added ${quantity} ticket${quantity === 1 ? '' : 's'} to cart. Held for 10 minutes.`)
        await refreshInventory()
      } else if (response.status === 409) {
        setNotice({ type: 'error', text: data?.error || 'Not enough tickets are available.' })
        await refreshInventory()
      } else if (response.status === 401) {
        signOut()
      } else if (response.status === 429) {
        setNotice({ type: 'error', text: 'Too many attempts. Wait a moment, then try again.' })
      } else {
        setNotice({ type: 'error', text: `Could not complete the purchase (error ${response.status}).` })
      }
    } catch {
      setNotice({ type: 'error', text: 'Could not reach the server. Please try again.' })
    } finally {
      setBusyItem(null)
    }
  }

  if (status === 'loading' || loadedEventId !== eventId) return <div className="page-width state-panel"><span className="loading-spinner" />Loading event...</div>
  if (status === 'error') return <div className="page-width state-panel state-error">We could not load this event. Check your connection and try again.</div>
  if (status === 'not-found') return <div className="page-width state-panel">This event could not be found. <Link to="/">Browse events</Link></div>

  const reserved = event.seating_mode === 'reserved'

  return (
    <div className="match-page page-width">
      <Link to="/" className="back-link"><ArrowLeft size={16} /> All events</Link>
      <section className="match-hero">
        <div className="match-hero-copy">
          <span className="eyebrow">{event.category.toUpperCase()} · LIVE EVENT</span>
          <h1>{event.title}</h1>
          <div className="match-details-list">
            <span><CalendarDays size={17} />{formatDate(event.starts_at)}</span>
            <span><MapPin size={17} />{event.venue || 'Venue to be announced'}</span>
          </div>
          {event.description && <p className="event-description">{event.description}</p>}
          <a className="button button-lime" href="#inventory">{reserved ? 'Choose your seat' : 'Choose a ticket'} <ArrowLeft className="arrow-down-icon" size={16} /></a>
        </div>
        {event.image ? (
          <div className="match-hero-photo">
            <img src={event.image} alt={`${event.title} event cover`} />
          </div>
        ) : event.seat_map_type === 'stadium' ? (
          <div className="match-hero-photo">
            <img src="https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&w=1400&q=85" alt="Football match taking place in a packed stadium" />
            <span className="photo-caption">A MATCHDAY VIEW</span>
          </div>
        ) : (
          <div className={`event-detail-art category-${event.category}`} aria-hidden="true"><span>{event.category}</span><strong>{event.title}</strong><i>✳</i></div>
        )}
      </section>

      <section className="seat-section" id="inventory">
        <div className="seat-heading">
          <div><span className="eyebrow">{reserved ? 'YOUR NIGHT, YOUR VIEW' : 'PICK YOUR WAY IN'}</span><h2>{reserved ? <>Pick your <em>seat.</em></> : <>Choose a <em>ticket.</em></>}</h2></div>
          {reserved && <div className="availability-pill"><span />{availableSeats} seats left</div>}
        </div>
        {notice && <div className={`notice notice-${notice.type}`}><CircleAlert size={18} /><span>{notice.text}</span></div>}

        {!reserved ? (
          <div className="ticket-type-grid">
            {event.ticket_types.map((ticketType) => {
              const ownHold = isAuthenticated
                ? cartItems.find((item) => item.ticket_type_id === ticketType.id)
                : null
              const availableToYou = ticketType.available + (ownHold?.quantity || 0)
              const displayPrice = ownHold?.price ?? ticketType.price
              const quantity = Math.max(1, Number(ticketQuantities[ticketType.id]) || 1)
              return (
                <article className="ticket-type-card" key={ticketType.id}>
                  <span className="eyebrow">GENERAL ADMISSION</span>
                  <h3>{ticketType.name}</h3>
                  <strong className="ticket-type-price">{formatPrice(displayPrice)}</strong>
                  <span className="ticket-type-availability">{availableToYou} available to you</span>
                  <label className="ticket-quantity">
                    Quantity
                    <input
                      type="number"
                      min="1"
                      max={Math.max(availableToYou, 1)}
                      value={ticketQuantities[ticketType.id] ?? 1}
                      onChange={(change) => setTicketQuantities((current) => ({
                        ...current,
                        [ticketType.id]: change.target.value,
                      }))}
                    />
                  </label>
                  <button
                    className="button button-dark"
                    type="button"
                    disabled={!availableToYou || quantity > availableToYou || busyItem !== null}
                    onClick={() => holdTicketType(ticketType)}
                  >
                    {busyItem === ticketType.id ? <LoaderCircle className="spin" size={17} /> : <Ticket size={17} />}
                    {ownHold ? 'Update cart hold' : 'Add to cart'}
                  </button>
                </article>
              )
            })}
          </div>
        ) : (
          <>
            {event.seat_map_type === 'stadium' && (
              <StadiumMap seats={seats} venue={event.venue || 'Event venue'} activeLevel={selectedLevel} onLevelChange={setActiveLevel} activeSection={activeSection} onSectionChange={setActiveSection} />
            )}
            {event.seat_map_type !== 'stadium' && (
              <div className="reserved-picker">
                <div className="reserved-picker-controls">
                  <label>Level<select value={selectedLevel} onChange={(change) => setActiveLevel(change.target.value)}>{levels.map((level) => <option key={level} value={level}>{level}</option>)}</select></label>
                  <label>Section<select value={activeSection} onChange={(change) => setActiveSection(change.target.value)}><option value="ALL">All sections</option>{sections.map((section) => <option key={section} value={section}>{section}</option>)}</select></label>
                </div>
              </div>
            )}
            <div className="seat-legend"><span><i className="legend-seat legend-available" />Available</span><span><i className="legend-seat legend-sold" />Taken</span></div>
            {seatRows.length === 0 ? <div className="state-panel">No seats are listed for this level yet.</div> : seatRows.map(({ section, row, seats: rowSeats }) => (
              <div className="section-block" key={`${section}-${row}`}>
                <div className="section-label"><span>SECTION {section} · ROW {row}</span><span>{rowSeats.filter((seat) => !seat.is_sold && !seat.is_held).length} available</span></div>
                <div className="seat-grid">{rowSeats.map((seat) => (
                  <button
                    type="button"
                    className={`seat-button${seat.is_sold ? ' is-sold' : seat.is_held ? ownedSeatIds.has(seat.id) ? ' is-yours' : ' is-held' : ''}`}
                    disabled={seat.is_sold || (seat.is_held && !ownedSeatIds.has(seat.id)) || busyItem !== null}
                    key={seat.id}
                    onClick={() => holdSeat(seat)}
                    aria-label={`Section ${seat.section}, row ${seat.row}, seat ${seat.number}, ${seat.is_sold ? 'sold' : seat.is_held ? ownedSeatIds.has(seat.id) ? 'held in your cart' : 'temporarily held' : `${seat.price} shillings`}`}
                    title={seat.is_held && ownedSeatIds.has(seat.id) ? 'Held in your cart' : `KSh ${seat.price}`}
                  >
                    {busyItem === seat.id ? <LoaderCircle className="spin" size={17} /> : <Armchair size={17} />}
                    <span>{seat.number}</span>
                    {seat.is_held
                      ? <small>{ownedSeatIds.has(seat.id) ? 'Held' : 'On hold'}</small>
                      : !seat.is_sold && <small>KSh {seat.price}</small>}
                  </button>
                ))}</div>
              </div>
            ))}
          </>
        )}

        {!isAuthenticated && <div className="sign-in-prompt"><ShieldCheck size={18} /><span>Sign in before choosing a ticket.</span><Link to="/login" state={{ from: `/events/${eventId}` }}>Sign in</Link></div>}
      </section>
    </div>
  )
}
