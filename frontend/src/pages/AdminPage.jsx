import {
  ArrowRight,
  CalendarDays,
  Check,
  CircleHelp,
  ClipboardList,
  Clock3,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Pencil,
  Plus,
  QrCode,
  RefreshCw,
  Search,
  TicketCheck,
  X,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { api } from '../lib/api.js'
import { useAuth } from '../context/AuthContext.jsx'
import AdminCheckInPanel from '../components/AdminCheckInPanel.jsx'

const navigation = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'events', label: 'Events', icon: CalendarDays },
  { id: 'orders', label: 'Orders', icon: ClipboardList },
  { id: 'check-in', label: 'Check-in', icon: QrCode },
]

function emptyEvent() {
  return {
    title: '',
    category: 'other',
    description: '',
    venue: '',
    starts_at: '',
    ends_at: '',
    seating_mode: 'general',
    seat_map_type: 'none',
    status: 'draft',
    image_url: '',
    image_file: null,
    image_preview: '',
    ticket_types: [{ name: 'General', price: '500', capacity: '100' }],
    reserved_sections: [{ level: 'Floor', section: 'A', row_count: '1', seats_per_row: '50', price: '500' }],
    stadium_layout: {
      rows_per_section: '1',
      seats_per_row: '10',
      lower_price: '500',
      middle_price: '350',
      upper_price: '250',
    },
  }
}

function formatDate(value, options = {}) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return date.toLocaleString('en-KE', {
    day: 'numeric',
    month: 'short',
    year: options.year ? 'numeric' : undefined,
    hour: 'numeric',
    minute: '2-digit',
  })
}

function toLocalDateTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}

function formatPrice(value) {
  const amount = Number(value)
  return Number.isFinite(amount)
    ? amount.toLocaleString('en-KE', { style: 'currency', currency: 'KES', maximumFractionDigits: 0 })
    : `KES ${value}`
}

function initials(value = '') {
  return value.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()
}

function matchesSearch(values, query) {
  return values.some((value) => String(value || '').toLowerCase().includes(query))
}

function responseError(data, fallback) {
  if (typeof data?.detail === 'string') return data.detail
  if (data && typeof data === 'object') {
    const messages = Object.values(data).flat().filter((value) => typeof value === 'string')
    if (messages.length) return messages.join(' ')
  }
  return fallback
}

function EventStatus({ event }) {
  const published = event.status === 'published'
  return (
    <span className={`admin-status ${published ? 'is-upcoming' : 'is-past'}`}>
      <span />
      {published ? 'Published' : 'Draft'}
    </span>
  )
}

function EventRows({ events, orders, onEdit, search }) {
  if (!events.length) {
    return (
      <div className="admin-empty">
        <span className="admin-empty-icon"><CalendarDays size={20} /></span>
        <strong>{search ? 'No matching events' : 'No events yet'}</strong>
        <p>{search ? 'Try another search term.' : 'Create an event to start selling tickets.'}</p>
      </div>
    )
  }

  const ordersByEvent = orders.reduce((counts, order) => {
    counts[order.event_id] = (counts[order.event_id] || 0) + 1
    return counts
  }, {})

  return (
    <div className="admin-table-scroll">
      <table className="admin-table">
        <thead>
          <tr><th>Event</th><th>Venue</th><th>Date &amp; time</th><th>Tickets sold</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr>
        </thead>
        <tbody>
          {events.map((event) => (
            <tr key={event.id}>
              <td>
                <div className="admin-event-name">
                  <span className="admin-event-mark">{initials(event.title)}</span>
                  <span><strong>{event.title}</strong><small>{event.category} · Event #{event.id}</small></span>
                </div>
              </td>
              <td><span className="admin-table-muted"><MapPin size={14} />{event.venue || 'Venue TBD'}</span></td>
              <td><span className="admin-date-cell">{formatDate(event.starts_at, { year: true })}</span></td>
              <td><strong className="admin-count">{ordersByEvent[event.id] || 0}</strong></td>
              <td><EventStatus event={event} /></td>
              <td className="admin-action-cell">
                <button className="admin-icon-button" type="button" aria-label={`Edit ${event.title}`} onClick={() => onEdit(event)}><Pencil size={15} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function OrderRows({ orders, search }) {
  if (!orders.length) {
    return (
      <div className="admin-empty">
        <span className="admin-empty-icon"><TicketCheck size={20} /></span>
        <strong>{search ? 'No matching orders' : 'No orders yet'}</strong>
        <p>{search ? 'Try another search term.' : 'Ticket purchases will appear here.'}</p>
      </div>
    )
  }

  return (
    <div className="admin-table-scroll">
      <table className="admin-table admin-orders-table">
        <thead><tr><th>Customer</th><th>Event</th><th>Ticket</th><th>Amount</th><th>Order date</th></tr></thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td>
                <div className="admin-customer">
                  <span className="admin-avatar">{initials(order.username)}</span>
                  <span><strong>{order.username}</strong><small>{order.email || 'No email provided'}</small></span>
                </div>
              </td>
              <td><span className="admin-event-order"><strong>{order.event_title}</strong><small>{order.venue || 'Venue TBD'}</small></span></td>
              <td>
                <span className="admin-seat-label">
                  {order.ticket_kind === 'reserved'
                    ? `${order.section} · ${order.row}-${order.number}`
                    : `${order.ticket_name} · General admission`}
                </span>
              </td>
              <td><strong>{formatPrice(order.price)}</strong></td>
              <td><span className="admin-date-cell">{formatDate(order.created_at, { year: true })}</span></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function TicketTypeFields({ form, setForm }) {
  function updateTicket(index, key, value) {
    setForm((current) => ({
      ...current,
      ticket_types: current.ticket_types.map((ticket, ticketIndex) =>
        ticketIndex === index ? { ...ticket, [key]: value } : ticket,
      ),
    }))
  }

  return (
    <div className="admin-inventory-editor">
      <div className="admin-inventory-heading"><strong>Ticket types</strong><button className="admin-text-link" type="button" onClick={() => setForm((current) => ({ ...current, ticket_types: [...current.ticket_types, { name: '', price: '', capacity: '' }] }))}><Plus size={14} />Add type</button></div>
      {form.ticket_types.map((ticket, index) => (
        <div className="admin-inventory-row" key={`ticket-${index}`}>
          <label>Type name<input required maxLength={100} value={ticket.name} onChange={(event) => updateTicket(index, 'name', event.target.value)} placeholder="e.g. VIP" /></label>
          <label>Price (KES)<input required type="number" min="0" step="0.01" value={ticket.price} onChange={(event) => updateTicket(index, 'price', event.target.value)} /></label>
          <label>Capacity<input required type="number" min="1" value={ticket.capacity} onChange={(event) => updateTicket(index, 'capacity', event.target.value)} /></label>
          {form.ticket_types.length > 1 && <button className="admin-icon-button" type="button" aria-label={`Remove ticket type ${index + 1}`} onClick={() => setForm((current) => ({ ...current, ticket_types: current.ticket_types.filter((_, ticketIndex) => ticketIndex !== index) }))}><X size={15} /></button>}
        </div>
      ))}
    </div>
  )
}

function ReservedSectionFields({ form, setForm }) {
  function updateSection(index, key, value) {
    setForm((current) => ({
      ...current,
      reserved_sections: current.reserved_sections.map((section, sectionIndex) =>
        sectionIndex === index ? { ...section, [key]: value } : section,
      ),
    }))
  }

  return (
    <div className="admin-inventory-editor">
      <div className="admin-inventory-heading"><strong>Reserved-seat sections</strong><button className="admin-text-link" type="button" onClick={() => setForm((current) => ({ ...current, reserved_sections: [...current.reserved_sections, { level: '', section: '', row_count: '1', seats_per_row: '10', price: '500' }] }))}><Plus size={14} />Add section</button></div>
      {form.reserved_sections.map((section, index) => (
        <div className="admin-inventory-row admin-section-row" key={`section-${index}`}>
          <label>Level<input required maxLength={30} value={section.level} onChange={(event) => updateSection(index, 'level', event.target.value)} placeholder="e.g. Balcony" /></label>
          <label>Section<input required maxLength={20} value={section.section} onChange={(event) => updateSection(index, 'section', event.target.value)} placeholder="e.g. A" /></label>
          <label>Rows<input required type="number" min="1" value={section.row_count} onChange={(event) => updateSection(index, 'row_count', event.target.value)} /></label>
          <label>Seats / row<input required type="number" min="1" value={section.seats_per_row} onChange={(event) => updateSection(index, 'seats_per_row', event.target.value)} /></label>
          <label>Price (KES)<input required type="number" min="0" step="0.01" value={section.price} onChange={(event) => updateSection(index, 'price', event.target.value)} /></label>
          {form.reserved_sections.length > 1 && <button className="admin-icon-button" type="button" aria-label={`Remove section ${index + 1}`} onClick={() => setForm((current) => ({ ...current, reserved_sections: current.reserved_sections.filter((_, sectionIndex) => sectionIndex !== index) }))}><X size={15} /></button>}
        </div>
      ))}
    </div>
  )
}

export default function AdminPage() {
  const { token, user, signOut } = useAuth()
  const [activeTab, setActiveTab] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [events, setEvents] = useState([])
  const [orders, setOrders] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [search, setSearch] = useState('')
  const [formOpen, setFormOpen] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyEvent)
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => () => {
    if (form.image_preview.startsWith('blob:')) URL.revokeObjectURL(form.image_preview)
  }, [form.image_preview])

  useEffect(() => {
    let active = true
    async function loadDashboard() {
      try {
        const [eventResult, orderResult] = await Promise.all([
          api('/admin/events/', { token }),
          api('/admin/orders/', { token }),
        ])
        if (!eventResult.response.ok || !orderResult.response.ok) {
          if (eventResult.response.status === 403 || orderResult.response.status === 403) {
            throw new Error('Your account does not have permission to view admin data.')
          }
          throw new Error('Could not load events and orders.')
        }
        if (active) {
          setEvents(eventResult.data)
          setOrders(orderResult.data)
          setLoadError('')
        }
      } catch (error) {
        if (active) setLoadError(error.message || 'Could not load the admin dashboard.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadDashboard()
    return () => { active = false }
  }, [token, refreshKey])

  const filteredEvents = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return events
    return events.filter((event) => matchesSearch([event.title, event.category, event.venue], query))
  }, [events, search])

  const filteredOrders = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return orders
    return orders.filter((order) => matchesSearch(
      [order.username, order.email, order.event_title, order.venue, order.section, order.ticket_name],
      query,
    ))
  }, [orders, search])

  const publishedEvents = events.filter((event) => event.status === 'published')
  const visiblePublishedEvents = filteredEvents.filter((event) => event.status === 'published')

  function startCreate() {
    setEditingId(null)
    setForm(emptyEvent())
    setFormError('')
    setNotice('')
    setFormOpen(true)
  }

  function startEdit(event) {
    setEditingId(event.id)
    setForm({
      ...emptyEvent(),
      title: event.title,
      category: event.category,
      description: event.description || '',
      venue: event.venue || '',
      starts_at: toLocalDateTime(event.starts_at),
      ends_at: toLocalDateTime(event.ends_at),
      status: event.status,
      image_url: event.image || '',
      seating_mode: event.seating_mode,
      seat_map_type: event.seat_map_type,
      ticket_types: event.ticket_types || [],
    })
    setFormError('')
    setNotice('')
    setFormOpen(true)
  }

  async function saveEvent(event) {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    setNotice('')
    try {
      const payload = {
        title: form.title,
        category: form.category,
        description: form.description,
        venue: form.venue,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
        status: form.status,
      }
      if (editingId === null) {
        payload.seating_mode = form.seating_mode
        payload.seat_map_type = form.seating_mode === 'reserved' ? form.seat_map_type : 'none'
        if (form.seating_mode === 'general') {
          payload.ticket_types = form.ticket_types.map((ticket) => ({
            ...ticket,
            price: Number(ticket.price).toFixed(2),
            capacity: Number(ticket.capacity),
          }))
        } else if (form.seat_map_type === 'stadium') {
          payload.stadium_layout = {
            ...form.stadium_layout,
            rows_per_section: Number(form.stadium_layout.rows_per_section),
            seats_per_row: Number(form.stadium_layout.seats_per_row),
          }
        } else {
          payload.reserved_sections = form.reserved_sections.map((section) => ({
            ...section,
            row_count: Number(section.row_count),
            seats_per_row: Number(section.seats_per_row),
            price: Number(section.price).toFixed(2),
          }))
        }
      }
      let requestBody = payload
      if (form.image_file) {
        requestBody = new FormData()
        Object.entries(payload).forEach(([key, value]) => {
          if (value === undefined) return
          if (value === null) {
            requestBody.append(key, '')
            return
          }
          requestBody.append(key, typeof value === 'object' ? JSON.stringify(value) : String(value))
        })
        requestBody.append('image', form.image_file)
      }
      const isEditing = editingId !== null
      const { response, data } = await api(
        isEditing ? `/admin/events/${editingId}/` : '/admin/events/',
        { token, method: isEditing ? 'PATCH' : 'POST', body: requestBody },
      )
      if (!response.ok) {
        setFormError(responseError(data, 'Could not save this event.'))
        return
      }
      setEvents((current) => {
        const updated = isEditing
          ? current.map((item) => item.id === data.id ? data : item)
          : [...current, data]
        return updated.sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at))
      })
      setNotice(isEditing ? 'Event updated successfully.' : 'Event created successfully.')
      setFormOpen(false)
      setEditingId(null)
      setForm(emptyEvent())
    } catch {
      setFormError('Could not reach TickHub. Check the connection and try again.')
    } finally {
      setSaving(false)
    }
  }

  function refreshDashboard() {
    setLoading(true)
    setLoadError('')
    setRefreshKey((current) => current + 1)
  }

  const activeLabel = navigation.find((item) => item.id === activeTab)?.label || 'Overview'
  const pageTitle = activeTab === 'overview' ? 'Overview' : activeLabel
  const pageDescription = activeTab === 'overview'
    ? 'Here’s what’s happening across your events.'
    : activeTab === 'events'
      ? 'Create events for any category and manage their inventory.'
      : activeTab === 'orders'
        ? 'Track every ticket order across your events.'
        : 'Scan and validate tickets at the event entrance.'

  return (
    <div className="admin-console">
      {sidebarOpen && <button className="admin-sidebar-backdrop" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}
      <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ''}`}>
        <div className="admin-brand-row">
          <span className="admin-brand-mark">T<span>H</span></span>
          <span className="admin-brand-name">tickhub<small>EVENT OPERATIONS</small></span>
          <button className="admin-mobile-close" type="button" aria-label="Close navigation" onClick={() => setSidebarOpen(false)}><X size={18} /></button>
        </div>
        <span className="admin-nav-caption">WORKSPACE</span>
        <nav className="admin-nav" aria-label="Admin navigation">
          {navigation.map(({ id, label, icon: Icon }) => (
            <button className={`admin-nav-item${activeTab === id ? ' is-active' : ''}`} type="button" key={id} onClick={() => { setActiveTab(id); setSearch(''); setSidebarOpen(false) }}>
              <Icon size={17} /><span>{label}</span>
              {id === 'events' && <small>{events.length}</small>}
              {id === 'orders' && <small>{orders.length}</small>}
            </button>
          ))}
        </nav>
        <div className="admin-sidebar-bottom">
          <div className="admin-help-card"><span className="admin-help-icon"><CircleHelp size={17} /></span><strong>Need a hand?</strong><p>Your event workspace, all in one place.</p></div>
          <div className="admin-profile">
            <span className="admin-avatar admin-profile-avatar">{initials(user?.username || 'Admin')}</span>
            <span className="admin-profile-copy"><strong>{user?.username || 'Admin'}</strong><small>Administrator</small></span>
            <button className="admin-profile-logout" type="button" aria-label="Sign out" onClick={signOut}><LogOut size={16} /></button>
          </div>
        </div>
      </aside>

      <div className="admin-workspace">
        <header className="admin-topbar">
          <button className="admin-menu-toggle" type="button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={19} /></button>
          <div className="admin-breadcrumb"><span>Workspace</span><span>/</span><strong>{pageTitle}</strong></div>
          <div className="admin-topbar-right">
            {activeTab !== 'check-in' && (
              <label className="admin-search"><Search size={16} /><input type="search" placeholder={activeTab === 'orders' ? 'Search orders' : 'Search events'} aria-label={activeTab === 'orders' ? 'Search orders' : 'Search events'} value={search} onChange={(event) => setSearch(event.target.value)} /></label>
            )}
            {activeTab !== 'check-in' && <span className="admin-topbar-divider" />}
            <span className="admin-topbar-date"><Clock3 size={15} />{new Date().toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          </div>
        </header>

        <main className="admin-content">
          <div className="admin-page-heading">
            <div><span className="admin-eyebrow">YOUR EVENT BUSINESS</span><h1>{activeTab === 'overview' ? `Welcome back, ${user?.username || 'Admin'}` : pageTitle}</h1><p>{pageDescription}</p></div>
            <div className="admin-heading-actions">
              <button className="admin-refresh-button" type="button" aria-label="Refresh dashboard" onClick={refreshDashboard} disabled={loading}><RefreshCw size={16} className={loading ? 'is-spinning' : ''} /></button>
              {!['orders', 'check-in'].includes(activeTab) && <button className="admin-primary-button" type="button" onClick={startCreate}><Plus size={17} />Create event</button>}
            </div>
          </div>
          {notice && <div className="admin-toast" role="status"><Check size={16} />{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} /></button></div>}
          {loadError && <div className="admin-alert" role="alert"><span>{loadError}</span><button type="button" onClick={refreshDashboard}><RefreshCw size={15} /> Retry</button></div>}

          {activeTab !== 'check-in' && <section className="admin-stat-grid" aria-label="Event statistics">
            <article className="admin-stat-card"><div className="admin-stat-top"><span className="admin-stat-icon icon-green"><CalendarDays size={19} /></span><span className="admin-stat-label">Total events</span></div><strong className="admin-stat-value">{loading ? '—' : events.length}</strong><span className="admin-stat-foot">Events in your workspace</span></article>
            <article className="admin-stat-card"><div className="admin-stat-top"><span className="admin-stat-icon icon-lime"><Clock3 size={19} /></span><span className="admin-stat-label">Published</span></div><strong className="admin-stat-value">{loading ? '—' : publishedEvents.length}</strong><span className="admin-stat-foot">Visible on the site</span></article>
            <article className="admin-stat-card"><div className="admin-stat-top"><span className="admin-stat-icon icon-peach"><TicketCheck size={19} /></span><span className="admin-stat-label">Ticket orders</span></div><strong className="admin-stat-value">{loading ? '—' : orders.length}</strong><span className="admin-stat-foot">Orders across all events</span></article>
          </section>}

          {activeTab === 'overview' && (
            <section className="admin-overview-grid">
              <article className="admin-panel">
                <div className="admin-panel-heading"><div><h2>Published events</h2><p>Events currently visible to customers.</p></div><button className="admin-text-link" type="button" onClick={() => setActiveTab('events')}>All events <ArrowRight size={15} /></button></div>
                {loading ? <div className="admin-panel-loading">Loading your events...</div> : publishedEvents.length ? (
                  <div className="admin-upcoming-list">{visiblePublishedEvents.slice(0, 4).map((event) => (
                    <div className="admin-upcoming-item" key={event.id}>
                      <div className="admin-date-tile"><strong>{new Date(event.starts_at).toLocaleDateString('en-KE', { day: '2-digit' })}</strong><span>{new Date(event.starts_at).toLocaleDateString('en-KE', { month: 'short' })}</span></div>
                      <div className="admin-upcoming-copy"><strong>{event.title}</strong><small><MapPin size={13} />{event.venue || 'Venue TBD'} <i /> {formatDate(event.starts_at)}</small></div>
                      <button className="admin-icon-button" type="button" aria-label={`Edit ${event.title}`} onClick={() => startEdit(event)}><Pencil size={15} /></button>
                    </div>
                  ))}</div>
                ) : <div className="admin-empty admin-empty-compact"><span className="admin-empty-icon"><CalendarDays size={20} /></span><strong>No published events</strong><p>{search ? 'Try another search term.' : 'Create and publish an event to get started.'}</p></div>}
              </article>
              <article className="admin-panel">
                <div className="admin-panel-heading"><div><h2>Recent orders</h2><p>Latest ticket activity.</p></div><button className="admin-text-link" type="button" onClick={() => setActiveTab('orders')}>All orders <ArrowRight size={15} /></button></div>
                {loading ? <div className="admin-panel-loading">Loading your orders...</div> : orders.length ? (
                  <div className="admin-recent-orders">{filteredOrders.slice(0, 5).map((order) => (
                    <div className="admin-recent-order" key={order.id}><span className="admin-avatar">{initials(order.username)}</span><span className="admin-recent-copy"><strong>{order.username}</strong><small>{order.event_title}</small></span><span className="admin-recent-value">{formatPrice(order.price)}<small>#{order.id}</small></span></div>
                  ))}</div>
                ) : <div className="admin-empty admin-empty-compact"><span className="admin-empty-icon"><TicketCheck size={20} /></span><strong>No orders yet</strong><p>Orders will appear here.</p></div>}
              </article>
            </section>
          )}

          {activeTab === 'events' && <section className="admin-panel admin-list-panel"><div className="admin-panel-heading"><div><h2>All events <span className="admin-heading-count">{events.length}</span></h2><p>Manage events, inventory, and publication status.</p></div></div>{loading ? <div className="admin-panel-loading">Loading events...</div> : <EventRows events={filteredEvents} orders={orders} onEdit={startEdit} search={search} />}</section>}
          {activeTab === 'orders' && <section className="admin-panel admin-list-panel"><div className="admin-panel-heading"><div><h2>All orders <span className="admin-heading-count">{orders.length}</span></h2><p>Ticket sales across every event.</p></div></div>{loading ? <div className="admin-panel-loading">Loading orders...</div> : <OrderRows orders={filteredOrders} search={search} />}</section>}
          {activeTab === 'check-in' && <AdminCheckInPanel events={events} loading={loading} />}
          <footer className="admin-footer"><span>TickHub Operations</span><span>Make the moment.</span></footer>
        </main>
      </div>

      {formOpen && (
        <div className="admin-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setFormOpen(false) }}>
          <section className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="event-form-title">
            <div className="admin-modal-heading">
              <span className="admin-modal-icon"><CalendarDays size={19} /></span>
              <div><span className="admin-eyebrow">EVENT DETAILS</span><h2 id="event-form-title">{editingId === null ? 'Create a new event' : 'Edit event'}</h2><p>Set up an event and its ticket inventory.</p></div>
              <button className="admin-icon-button" type="button" aria-label="Close form" onClick={() => setFormOpen(false)}><X size={18} /></button>
            </div>
            <form className="admin-event-form" onSubmit={saveEvent}>
              <label>Event title<input autoFocus maxLength={200} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="e.g. Nairobi Summer Festival" /></label>
              <label>Cover image (optional)<input type="file" accept="image/*" onChange={(event) => {
                const imageFile = event.target.files?.[0]
                if (!imageFile) return
                setForm((current) => ({
                  ...current,
                  image_file: imageFile,
                  image_preview: URL.createObjectURL(imageFile),
                }))
              }} /></label>
              {(form.image_preview || form.image_url) && (
                <div className="admin-image-preview-wrap">
                  <img className="admin-image-preview" src={form.image_preview || form.image_url} alt="Event cover preview" />
                  <span>{form.image_file ? form.image_file.name : 'Current event image'}</span>
                </div>
              )}
              <div className="admin-form-row">
                <label>Category<select value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}><option value="sports">Sports</option><option value="music">Music</option><option value="theatre">Theatre</option><option value="comedy">Comedy</option><option value="festival">Festival</option><option value="conference">Conference</option><option value="other">Other</option></select></label>
                <label>Publication<select value={form.status} onChange={(event) => setForm({ ...form, status: event.target.value })}><option value="draft">Draft</option><option value="published">Published</option></select></label>
              </div>
              <label>Description<textarea rows="3" maxLength={2000} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Tell people what to expect." /></label>
              <label>Venue<input maxLength={150} value={form.venue} onChange={(event) => setForm({ ...form, venue: event.target.value })} placeholder="Where is it happening?" /></label>
              <div className="admin-form-row">
                <label>Starts<input type="datetime-local" required value={form.starts_at} onChange={(event) => setForm({ ...form, starts_at: event.target.value })} /></label>
                <label>Ends (optional)<input type="datetime-local" value={form.ends_at} onChange={(event) => setForm({ ...form, ends_at: event.target.value })} /></label>
              </div>
              {editingId === null ? (
                <>
                  <label>Ticketing mode<select value={form.seating_mode} onChange={(event) => setForm({ ...form, seating_mode: event.target.value })}><option value="general">General admission</option><option value="reserved">Reserved seats</option></select></label>
                  {form.seating_mode === 'general' ? <TicketTypeFields form={form} setForm={setForm} /> : (
                    <>
                      <label>Reserved seating layout<select value={form.seat_map_type} onChange={(event) => setForm({ ...form, seat_map_type: event.target.value })}><option value="none">Sections without stadium map</option><option value="stadium">Standard stadium map</option></select></label>
                      {form.seat_map_type === 'stadium' ? (
                        <div className="admin-inventory-editor">
                          <strong>Stadium layout</strong>
                          <p>Creates 20 sections across lower, middle, and upper levels.</p>
                          <div className="admin-form-row">
                            <label>Rows per section<input required type="number" min="1" value={form.stadium_layout.rows_per_section} onChange={(event) => setForm({ ...form, stadium_layout: { ...form.stadium_layout, rows_per_section: event.target.value } })} /></label>
                            <label>Seats per row<input required type="number" min="1" value={form.stadium_layout.seats_per_row} onChange={(event) => setForm({ ...form, stadium_layout: { ...form.stadium_layout, seats_per_row: event.target.value } })} /></label>
                          </div>
                          <div className="admin-form-row">
                            <label>Lower price<input required type="number" min="0" step="0.01" value={form.stadium_layout.lower_price} onChange={(event) => setForm({ ...form, stadium_layout: { ...form.stadium_layout, lower_price: event.target.value } })} /></label>
                            <label>Middle price<input required type="number" min="0" step="0.01" value={form.stadium_layout.middle_price} onChange={(event) => setForm({ ...form, stadium_layout: { ...form.stadium_layout, middle_price: event.target.value } })} /></label>
                          </div>
                          <label>Upper price<input required type="number" min="0" step="0.01" value={form.stadium_layout.upper_price} onChange={(event) => setForm({ ...form, stadium_layout: { ...form.stadium_layout, upper_price: event.target.value } })} /></label>
                        </div>
                      ) : <ReservedSectionFields form={form} setForm={setForm} />}
                    </>
                  )}
                </>
              ) : (
                <div className="admin-inventory-readonly">
                  <strong>Inventory setup is locked after event creation.</strong>
                  <span>{form.seating_mode === 'general' ? `General admission · ${(form.ticket_types || []).map((ticket) => ticket.name).join(', ') || 'ticket types'}` : form.seat_map_type === 'stadium' ? 'Reserved seats · stadium map' : 'Reserved seats · section picker'}</span>
                </div>
              )}
              {formError && <p className="admin-form-error" role="alert">{formError}</p>}
              <div className="admin-modal-actions"><button className="admin-secondary-button" type="button" onClick={() => setFormOpen(false)}>Cancel</button><button className="admin-primary-button" type="submit" disabled={saving}>{saving ? 'Saving...' : editingId === null ? 'Create event' : 'Save changes'}<ArrowRight size={16} /></button></div>
            </form>
          </section>
        </div>
      )}
    </div>
  )
}
