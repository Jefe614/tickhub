import { Html5QrcodeScanner } from 'html5-qrcode'
import { useCallback, useEffect, useState } from 'react'
import { Camera, CircleAlert, CircleCheck, LoaderCircle, QrCode } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import { api } from '../lib/api.js'

function responseError(data) {
  if (typeof data?.error === 'string') return data.error
  if (typeof data?.detail === 'string') return data.detail
  if (data && typeof data === 'object') {
    const message = Object.values(data).flat().find((value) => typeof value === 'string')
    if (message) return message
  }
  return 'Ticket verification failed. Check the code and selected event.'
}

function ticketDescription(ticket) {
  if (ticket.ticket_kind === 'reserved') {
    return `${ticket.section} · ${ticket.level}, row ${ticket.row}, seat ${ticket.number}`
  }
  return ticket.ticket_name
}

function TicketQrScanner({ onScan, onError }) {
  useEffect(() => {
    let scanHandled = false
    let scanner
    try {
      scanner = new Html5QrcodeScanner(
        'ticket-check-in-reader',
        { fps: 10, qrbox: { width: 240, height: 240 }, rememberLastUsedCamera: true },
        false,
      )
      scanner.render((decodedText) => {
        if (scanHandled) return
        scanHandled = true
        onScan(decodedText)
      }, () => {})
    } catch (error) {
      onError(error)
      return undefined
    }

    return () => {
      scanner.clear().catch((error) => {
        console.error('Could not stop the ticket scanner.', error)
      })
    }
  }, [onError, onScan])

  return <div id="ticket-check-in-reader" className="admin-checkin-reader" />
}

export default function AdminCheckInPanel({ events, loading }) {
  const { token, signOut } = useAuth()
  const [selectedEventId, setSelectedEventId] = useState('')
  const [ticketCode, setTicketCode] = useState('')
  const [scannerOpen, setScannerOpen] = useState(false)
  const [checking, setChecking] = useState(false)
  const [result, setResult] = useState(null)
  const publishedEvents = events.filter((event) => event.status === 'published')
  const eventId = publishedEvents.some((event) => String(event.id) === selectedEventId)
    ? selectedEventId
    : String(publishedEvents[0]?.id || '')

  const verifyTicket = useCallback(async (value) => {
    const code = value.trim()
    if (!code || !eventId) return

    setChecking(true)
    setResult(null)
    try {
      const { response, data } = await api('/admin/check-in/', {
        token,
        method: 'POST',
        body: { ticket_code: code, event_id: Number(eventId) },
      })
      if (response.status === 401) {
        signOut()
        return
      }
      if (!response.ok) {
        setResult({
          type: 'error',
          message: responseError(data),
          checkedInAt: data?.checked_in_at,
          ticket: data?.ticket,
        })
        return
      }
      setTicketCode('')
      setResult({ type: 'success', attendee: data.attendee, ticket: data.ticket })
    } catch {
      setResult({
        type: 'error',
        message: 'Could not reach TickHub. Check the connection and try again.',
      })
    } finally {
      setChecking(false)
    }
  }, [eventId, signOut, token])

  const handleScan = useCallback((decodedText) => {
    setScannerOpen(false)
    setTicketCode(decodedText)
    verifyTicket(decodedText)
  }, [verifyTicket])

  const handleScannerError = useCallback((error) => {
    setScannerOpen(false)
    setResult({
      type: 'error',
      message: error.message || 'Could not start the camera. Enter the ticket code manually.',
    })
  }, [])

  function submitCode(event) {
    event.preventDefault()
    verifyTicket(ticketCode)
  }

  return (
    <section className="admin-panel admin-checkin-panel">
      <div className="admin-panel-heading">
        <div>
          <h2>Verify a ticket</h2>
          <p>Scan the customer&apos;s QR code or enter its ticket code manually.</p>
        </div>
      </div>

      {loading ? (
        <div className="admin-panel-loading">Loading events...</div>
      ) : publishedEvents.length === 0 ? (
        <div className="admin-empty">
          <span className="admin-empty-icon"><QrCode size={20} /></span>
          <strong>No published events</strong>
          <p>Publish an event before checking in attendees.</p>
        </div>
      ) : (
        <div className="admin-checkin-content">
          <label className="admin-checkin-event">
            Event
            <select value={eventId} onChange={(change) => {
              setSelectedEventId(change.target.value)
              setResult(null)
              setScannerOpen(false)
            }}>
              {publishedEvents.map((event) => (
                <option key={event.id} value={event.id}>{event.title}</option>
              ))}
            </select>
          </label>

          <div className="admin-checkin-actions">
            <form className="admin-checkin-form" onSubmit={submitCode}>
              <label htmlFor="ticket-code">Ticket code</label>
              <input
                id="ticket-code"
                autoComplete="off"
                value={ticketCode}
                onChange={(change) => setTicketCode(change.target.value)}
                placeholder="Paste or type the UUID from the ticket"
                required
              />
              <button className="admin-primary-button" type="submit" disabled={checking || !eventId}>
                {checking ? <LoaderCircle className="spin" size={16} /> : <CircleCheck size={16} />}
                {checking ? 'Checking...' : 'Check in attendee'}
              </button>
            </form>

            <div className="admin-checkin-camera">
              <button
                className="admin-secondary-button"
                type="button"
                disabled={checking}
                onClick={() => {
                  setResult(null)
                  setScannerOpen((open) => !open)
                }}
              >
                <Camera size={16} />{scannerOpen ? 'Stop camera' : 'Scan QR code'}
              </button>
              <p>Camera access requires permission. You can always enter the code manually.</p>
            </div>
          </div>

          {scannerOpen && <TicketQrScanner onScan={handleScan} onError={handleScannerError} />}

          {result && (
            <div className={`admin-checkin-result is-${result.type}`} role={result.type === 'error' ? 'alert' : 'status'}>
              {result.type === 'success' ? <CircleCheck size={20} /> : <CircleAlert size={20} />}
              <div>
                <strong>{result.type === 'success' ? 'Attendee checked in' : result.message}</strong>
                {result.ticket && (
                  <p>
                    {result.ticket.event_title} · {ticketDescription(result.ticket)}
                    {result.attendee ? ` · ${result.attendee}` : ''}
                  </p>
                )}
                {result.checkedInAt && <p>This ticket was already checked in.</p>}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
