import { ArrowDown, ArrowRight, CalendarDays, MapPin, Search, Sparkles } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api.js'

function formatDate(value) {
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

function initials(title) {
  return title.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function EventArtwork({ event, index }) {
  return (
    <div className={`event-artwork artwork-${index % 3} category-${event.category}`}>
      {event.image ? (
        <img className="event-artwork-image" src={event.image} alt="" />
      ) : (
        <>
          <div className="artwork-orbit" />
          <div className="artwork-grid" />
          <span className="artwork-monogram">{initials(event.title)}</span>
          <span className="artwork-caption">{event.category}</span>
        </>
      )}
    </div>
  )
}

function EventCard({ event, index }) {
  return (
    <Link className="event-card" to={`/events/${event.id}`}>
      <EventArtwork event={event} index={index} />
      <div className="event-card-content">
        <span className="eyebrow event-type">{event.category} · LIVE</span>
        <h3>{event.title}</h3>
        <div className="event-meta">
          <span><CalendarDays size={15} />{formatDate(event.starts_at)}</span>
          <span><MapPin size={15} />{event.venue || 'Venue to be announced'}</span>
        </div>
        <div className="event-card-link">Explore event <ArrowRight size={16} /></div>
      </div>
    </Link>
  )
}

export default function HomePage() {
  const [events, setEvents] = useState([])
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    api('/events/')
      .then(({ response, data }) => {
        if (!active) return
        if (!response.ok) throw new Error('Unable to load events')
        setEvents(Array.isArray(data) ? data : [])
        setStatus('ready')
      })
      .catch(() => {
        if (!active) return
        setError('We could not reach TickHub. Check that the backend is running and try again.')
        setStatus('error')
      })
    return () => { active = false }
  }, [])

  const filteredEvents = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return events
    return events.filter((event) =>
      [event.title, event.category, event.venue].some((value) => String(value || '').toLowerCase().includes(term)),
    )
  }, [events, query])
  const featuredEvent = events[0]

  return (
    <>
      <section className="hero">
        <div className="hero-noise" />
        <div className="hero-copy">
          <span className="eyebrow hero-eyebrow"><Sparkles size={14} /> YOUR CITY, LIVE</span>
          <h1>Life happens<br />when you <em>show up.</em></h1>
          <p>Music, sport, culture, and everything in between.<br className="desktop-break" /> Find your next reason to be there.</p>
          <a className="button button-lime" href="#events">Explore events <ArrowDown size={17} /></a>
          <div className="hero-note"><span className="hero-note-line" /> GOOD TIMES, RIGHT THIS WAY</div>
        </div>
        <div className="hero-visual event-hero-visual" aria-hidden="true">
          <div className="event-hero-glow" />
          <div className="event-hero-orbit" />
          <div className="event-pass"><span>YOUR NEXT</span><strong>LIVE<br />MOMENT</strong><i>✳</i><small>TICKHUB · ADMIT ONE</small></div>
          <span className="hero-vertical-label">EXPERIENCE IT TOGETHER</span>
        </div>
        <div className="hero-bottom">
          <span>THE NEXT GREAT STORY STARTS HERE</span>
          <span className="hero-bottom-mark">TH / 01</span>
        </div>
      </section>

      <section className="event-section page-width" id="events">
        <div className="section-heading">
          <div><span className="eyebrow section-eyebrow">OUT THERE, HAPPENING</span><h2>Find your <em>thing.</em></h2></div>
          <p>Pick a date, find your people,<br />make a memory.</p>
        </div>
        <div className="event-toolbar">
          <span className="event-tab is-active">All events <span>{events.length}</span></span>
          <label className="search-field">
            <Search size={17} aria-hidden="true" />
            <input type="search" placeholder="Search events or venue" aria-label="Search events or venue" value={query} onChange={(event) => setQuery(event.target.value)} />
          </label>
        </div>
        {status === 'loading' && <div className="state-panel"><span className="loading-spinner" />Finding live events...</div>}
        {status === 'error' && <div className="state-panel state-error"><p>{error}</p><button type="button" className="text-button" onClick={() => window.location.reload()}>Try again</button></div>}
        {status === 'ready' && filteredEvents.length > 0 && <div className="event-grid">{filteredEvents.map((event, index) => <EventCard key={event.id} event={event} index={index} />)}</div>}
        {status === 'ready' && filteredEvents.length === 0 && <div className="state-panel">{events.length ? 'No events match that search. Try another title or venue.' : 'No events are listed yet. Check back soon.'}</div>}
      </section>
      <section className="experience-strip">
        <div className="experience-inner page-width">
          <span className="eyebrow">THE GOOD STUFF IS LIVE</span>
          <p>Less scrolling.<br /><em>More stories.</em></p>
          <Link className="button button-dark" to={featuredEvent ? `/events/${featuredEvent.id}` : '/'}>Let’s go <ArrowRight size={16} /></Link>
          <span className="strip-decoration" aria-hidden="true">✳</span>
        </div>
      </section>
    </>
  )
}
