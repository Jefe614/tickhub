const LEVELS = [
  { id: 'lower', label: 'Level 1 · Lower' },
  { id: 'middle', label: 'Level 2 · Middle' },
  { id: 'upper', label: 'Level 3 · Upper' },
]

const STANDS = [
  { id: 'N', name: 'North stand' },
  { id: 'E', name: 'East stand' },
  { id: 'S', name: 'South stand' },
  { id: 'W', name: 'West stand' },
]

const SECTIONS = [
  { id: 'N01', stand: 'N', path: 'M168 54 L235 42 L256 134 L195 145 Z', x: 209, y: 93 },
  { id: 'N02', stand: 'N', path: 'M236 42 L298 33 L313 128 L257 134 Z', x: 276, y: 82 },
  { id: 'N03', stand: 'N', path: 'M299 33 L350 29 L350 125 L314 128 Z', x: 330, y: 74 },
  { id: 'N04', stand: 'N', path: 'M351 29 L402 33 L386 128 L351 125 Z', x: 370, y: 74 },
  { id: 'N05', stand: 'N', path: 'M403 33 L465 42 L443 134 L387 128 Z', x: 424, y: 82 },
  { id: 'E01', stand: 'E', path: 'M500 55 L552 68 L528 150 L467 132 Z', x: 515, y: 105 },
  { id: 'E02', stand: 'E', path: 'M552 69 L599 105 L550 180 L528 151 Z', x: 558, y: 125 },
  { id: 'E03', stand: 'E', path: 'M599 106 L624 195 L548 225 L550 181 Z', x: 580, y: 170 },
  { id: 'E04', stand: 'E', path: 'M624 196 L624 324 L548 295 L548 226 Z', x: 585, y: 252 },
  { id: 'E05', stand: 'E', path: 'M624 325 L599 414 L550 339 L548 296 Z', x: 580, y: 345 },
  { id: 'S01', stand: 'S', path: 'M195 375 L256 386 L235 478 L168 466 Z', x: 209, y: 430 },
  { id: 'S02', stand: 'S', path: 'M256 386 L313 392 L298 487 L235 478 Z', x: 276, y: 444 },
  { id: 'S03', stand: 'S', path: 'M314 392 L350 395 L350 491 L299 487 Z', x: 330, y: 452 },
  { id: 'S04', stand: 'S', path: 'M351 395 L386 392 L402 487 L351 491 Z', x: 370, y: 452 },
  { id: 'S05', stand: 'S', path: 'M387 392 L443 386 L465 478 L403 487 Z', x: 424, y: 444 },
  { id: 'W01', stand: 'W', path: 'M200 55 L148 68 L172 150 L233 132 Z', x: 185, y: 105 },
  { id: 'W02', stand: 'W', path: 'M148 69 L101 105 L150 180 L172 151 Z', x: 142, y: 125 },
  { id: 'W03', stand: 'W', path: 'M101 106 L76 195 L152 225 L150 181 Z', x: 120, y: 170 },
  { id: 'W04', stand: 'W', path: 'M76 196 L76 324 L152 295 L152 226 Z', x: 115, y: 252 },
  { id: 'W05', stand: 'W', path: 'M76 325 L101 414 L150 339 L152 296 Z', x: 120, y: 345 },
]

function getAvailability(seats, level, section) {
  const sectionSeats = seats.filter(
    (seat) => seat.level === level && (!section || seat.section === section),
  )

  return {
    total: sectionSeats.length,
    available: sectionSeats.filter((seat) => !seat.is_sold && !seat.is_held).length,
    prices: sectionSeats
      .filter((seat) => !seat.is_sold && !seat.is_held)
      .map((seat) => Number(seat.price)),
  }
}

function getSectionFill(stats, selected) {
  if (selected) return '#f5a623'
  if (!stats.total || !stats.available) return 'url(#sold-out-pattern)'
  if (stats.available < stats.total) return 'url(#partially-available-pattern)'
  return '#7fa8ed'
}

function StadiumSection({ section, stats, selected, onSelect }) {
  function onKeyDown(event) {
    if (!stats.total) return
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      onSelect(section.id)
    }
  }

  return (
    <g
      className={`map-section${selected ? ' is-selected' : ''}${stats.total ? '' : ' is-empty'}`}
      role="button"
      tabIndex={stats.total ? 0 : -1}
      aria-label={`Section ${section.id}: ${stats.available} of ${stats.total} seats available`}
      aria-pressed={selected}
      aria-disabled={!stats.total}
      onClick={() => {
        if (stats.total) onSelect(section.id)
      }}
      onKeyDown={onKeyDown}
    >
      <title>{`Section ${section.id}: ${stats.available} available, ${stats.total - stats.available} taken`}</title>
      <path d={section.path} style={{ fill: getSectionFill(stats, selected) }} />
      <text className="map-section-name" x={section.x} y={section.y}>{section.id}</text>
      <text className="map-section-count" x={section.x} y={section.y + 13}>
        {stats.available}/{stats.total}
      </text>
    </g>
  )
}

export default function StadiumMap({
  seats,
  venue,
  activeLevel,
  onLevelChange,
  activeSection,
  onSectionChange,
}) {
  const levels = Object.fromEntries(
    LEVELS.map(({ id }) => [id, getAvailability(seats, id)]),
  )
  const sectionAvailability = Object.fromEntries(
    SECTIONS.map((section) => [
      section.id,
      getAvailability(seats, activeLevel, section.id),
    ]),
  )
  const activeSectionData = SECTIONS.find((section) => section.id === activeSection)
  const activeStand = STANDS.find((stand) => stand.id === activeSectionData?.stand)
  const visibleSections = activeStand
    ? SECTIONS.filter((section) => section.stand === activeStand.id)
    : SECTIONS

  return (
    <section className="stadium-map-panel" aria-label="Interactive stadium seat map">
      <div className="stadium-map-main">
        <div className="stadium-map-heading">
          <div>
            <span className="eyebrow">{venue.toUpperCase()} · SEATING MAP</span>
            <p>Choose a colored section to check its seats</p>
          </div>
          <span className="map-view-label">2D · LIVE AVAILABILITY</span>
        </div>
        <div className="stadium-map-graphic">
          <svg viewBox="0 0 700 520" role="img" aria-labelledby="stadium-map-title">
            <title id="stadium-map-title">{venue} football stadium seating map</title>
            <defs>
              <pattern id="sold-out-pattern" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="7" height="7" fill="#c6c9ce" />
                <path d="M0 0 V7" stroke="#e0e2e5" strokeWidth="2" />
              </pattern>
              <pattern id="partially-available-pattern" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="8" height="8" fill="#7fa8ed" />
                <path d="M0 0 V8" stroke="#c6c9ce" strokeWidth="2" />
              </pattern>
            </defs>
            <ellipse className="stadium-outline" cx="350" cy="260" rx="310" ry="237" />
            {SECTIONS.map((section) => (
              <StadiumSection
                key={section.id}
                section={section}
                stats={sectionAvailability[section.id]}
                selected={activeSection === section.id}
                onSelect={onSectionChange}
              />
            ))}
            <text className="stadium-compass" x="350" y="19">NORTH</text>
            <text className="stadium-compass" x="350" y="512">SOUTH</text>
            <text className="stadium-compass side-label" x="26" y="265">WEST</text>
            <text className="stadium-compass side-label" x="674" y="265">EAST</text>
            <rect className="stadium-pitch" x="244" y="160" width="212" height="200" rx="2" />
            <path className="pitch-markings" d="M350 160 V360 M244 210 H278 V310 H244 M456 210 H422 V310 H456 M350 231 A29 29 0 1 0 350 289 A29 29 0 1 0 350 231" />
          </svg>
        </div>
        <div className="stadium-map-legend">
          <span><i className="legend-available" />Available</span>
          <span><i className="legend-selected" />Selected section</span>
          <span><i className="legend-sold" />Taken / sold out</span>
        </div>
      </div>
      <aside className="stadium-inventory">
        <div className="inventory-title">
          <span className="eyebrow">CHOOSE LEVEL</span>
          <strong>{levels[activeLevel].available} <small>seats available</small></strong>
        </div>
        <div className="level-picker" aria-label="Select stadium level">
          {LEVELS.map(({ id, label }) => (
            <button
              type="button"
              className={`level-option${activeLevel === id ? ' is-selected' : ''}`}
              key={id}
              onClick={() => onLevelChange(id)}
              aria-pressed={activeLevel === id}
            >
              <span>{label}</span>
              <small>{levels[id].available} of {levels[id].total} seats</small>
            </button>
          ))}
        </div>
        <div className="stand-picker">
          <div className="stand-picker-heading">
            <strong>{activeStand ? activeStand.name : 'Sections'}</strong>
            <button type="button" onClick={() => onSectionChange('ALL')}>View all</button>
          </div>
          {visibleSections.map((section) => {
            const stats = sectionAvailability[section.id]
            const lowestPrice = stats.prices.length ? Math.min(...stats.prices) : null
            return (
              <button
                type="button"
                className={`stand-option${activeSection === section.id ? ' is-selected' : ''}`}
                key={section.id}
                onClick={() => onSectionChange(section.id)}
                disabled={!stats.total}
              >
                <span>
                  <strong>Section {section.id}</strong>
                  <small>
                    {stats.available} of {stats.total} available
                    {lowestPrice !== null && ` · From KSh ${lowestPrice}`}
                  </small>
                </span>
                <span className="stand-option-arrow">›</span>
              </button>
            )
          })}
        </div>
      </aside>
    </section>
  )
}
