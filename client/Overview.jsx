import { Activity, AlertTriangle, CircleCheckBig, Timer, ChevronRight } from 'lucide-react'
import { services } from '../shared/workflow.js'
import { active, summarize, resolutionTime } from './metrics.js'
import { Service } from './ui.jsx'

function Ring({ count, total }) {
  const percent = total ? (count / total) * 100 : 0
  return (
    <svg className="ring" viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="20" className="track" />
      {count > 0 && (
        <circle cx="24" cy="24" r="20" pathLength="100" strokeDasharray={percent + ' 100'} />
      )}
    </svg>
  )
}

function Trend({ items }) {
  const samples = items
    .slice()
    .sort((a, b) => Date.parse(a.resolvedAt) - Date.parse(b.resolvedAt))
    .slice(-12)
    .map(resolutionTime)
  if (samples.length < 2) return null
  const max = Math.max(1, ...samples)
  const points = samples
    .map((ms, i) => 2 + (i * 72) / (samples.length - 1) + ',' + (37 - (ms * 33) / max))
    .join(' ')
  return (
    <svg
      className="trend"
      viewBox="0 0 76 42"
      role="img"
      aria-label="Recent resolution times, oldest first"
    >
      <defs>
        <linearGradient id="fill" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity=".22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={'2,42 ' + points + ' 74,42'} fill="url(#fill)" />
      <polyline
        points={points}
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinejoin="round"
        strokeLinecap="round"
        fill="none"
      />
    </svg>
  )
}

export function Overview({ items }) {
  const { pending, critical, resolved, mean } = summarize(items)
  const cards = [
    [
      'Active incidents',
      pending.length,
      Activity,
      'blue',
      'All unresolved incidents as a share of all reports.',
    ],
    [
      'Critical',
      critical.length,
      AlertTriangle,
      'red',
      'Active P1 incidents as a share of all active incidents.',
    ],
    [
      'Resolved',
      resolved.length,
      CircleCheckBig,
      'green',
      'Currently resolved incidents as a share of all reports.',
    ],
    [
      'Avg. resolution',
      mean,
      Timer,
      'purple',
      'Mean time from report to final resolution. The line shows the last 12 resolutions.',
    ],
  ]
  return (
    <section className="metrics" aria-label="All incidents summary">
      {cards.map(([label, value, Icon, tone, tip]) => (
        <div className={'card metric ' + tone} key={label} title={tip}>
          <div>
            <div className="metric-label">
              <Icon size={17} />
              {label}
            </div>
            <strong>{value}</strong>
          </div>
          {tone === 'purple' ? (
            <Trend items={resolved} />
          ) : (
            <Ring count={value} total={tone === 'red' ? pending.length : items.length} />
          )}
        </div>
      ))}
    </section>
  )
}

export function Insights({ items, showService }) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    const sameDay = value => value && new Date(value).toDateString() === date.toDateString()
    return {
      label: date.toLocaleDateString(undefined, { weekday: 'short' }),
      reported: items.filter(i => sameDay(i.createdAt)).length,
      resolved: items.filter(i => sameDay(i.resolvedAt)).length,
    }
  })
  const max = Math.max(1, ...days.flatMap(day => [day.reported, day.resolved]))
  return (
    <section className="insights">
      <div className="card">
        <h2>Incident volume</h2>
        <p>Last seven calendar days in your time zone</p>
        <div className="chart">
          {days.map(day => (
            <div className="day" key={day.label}>
              <div className="pair">
                {['reported', 'resolved'].map(key => (
                  <div
                    key={key}
                    aria-label={day.label + ' ' + key + ' ' + day[key]}
                    className={key}
                    style={{ height: (day[key] / max) * 90 + '%' }}
                  >
                    <span>{day[key]}</span>
                  </div>
                ))}
              </div>
              {day.label}
            </div>
          ))}
        </div>
        <div className="legend">
          <span>Reported</span>
          <span>Resolved</span>
        </div>
      </div>
      <div className="card">
        <h2>Service breakdown</h2>
        <p>Open any service to view its incidents.</p>
        {services.map(service => {
          const rows = items.filter(item => item.service === service)
          return (
            <button className="service-row" key={service} onClick={() => showService(service)}>
              <Service value={service} />
              <span>
                {rows.filter(active).length} active · {rows.length} total
              </span>
              <ChevronRight size={15} />
            </button>
          )
        })}
      </div>
    </section>
  )
}
