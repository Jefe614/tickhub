import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'

export default function NotFoundPage() {
  return (
    <section className="not-found page-width">
      <span className="eyebrow">WRONG TURN</span>
      <h1>That page<br /><em>isn’t here.</em></h1>
      <p>But there’s plenty happening out there.</p>
      <Link to="/" className="button button-dark"><ArrowLeft size={17} /> Back to discover</Link>
    </section>
  )
}
