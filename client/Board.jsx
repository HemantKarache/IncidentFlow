import { useEffect, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Inbox,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react'
import { priorities, services, ticket, transitions } from '../shared/workflow.js'
import { active, dateTime, incidentSla, relative } from './metrics.js'
import { Owner, Priority, Service, Status } from './ui.jsx'

const pageSize = 8
export const defaults = { search: '', tab: 'All', service: '', priority: '', owner: '', status: '' }

const slaLabels = { onTrack: 'On track', atRisk: 'At risk', overdue: 'Overdue' }

function IncidentAge({ item, now, targets }) {
  const sla = incidentSla(item, now, targets)
  if (!sla) return null
  return (
    <span className="incident-age" title={'Resolution target ' + sla.hours + 'h'}>
      <Clock3 size={12} aria-hidden="true" />
      Age {sla.age} · <span data-sla={sla.state}>{slaLabels[sla.state]}</span>
    </span>
  )
}

export function Board({ items, now, targets, open, filters, setFilters }) {
  const [expanded, expand] = useState(false)
  const [page, setPage] = useState(0)
  const [ascending, reverse] = useState(false)
  const { search, tab, service, priority, owner, status } = filters
  const count = [service, priority, owner, status].filter(Boolean).length
  const filter = patch => {
    setFilters(old => ({ ...old, ...patch }))
    setPage(0)
  }
  const clear = () => {
    filter(defaults)
    expand(false)
  }
  useEffect(() => {
    setPage(0)
  }, [filters])
  const owners = [...new Set(items.map(item => item.owner).filter(Boolean))].sort()
  const totalActive = items.filter(active).length
  const tabs = { All: items.length, Active: totalActive, Resolved: items.length - totalActive }
  const filtered = items.filter(item => {
    if (tab === 'Active' && !active(item)) return false
    if (tab === 'Resolved' && active(item)) return false
    if (service && item.service !== service) return false
    if (priority && item.priority !== priority) return false
    if (status && item.status !== status) return false
    if (owner && (owner === ':empty' ? !!item.owner : 'user:' + item.owner !== owner)) return false
    return [item.title, ticket(item._id), item.service, item.owner]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase())
  })
  if (ascending) filtered.reverse()
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const current = Math.min(page, lastPage)
  const start = current * pageSize
  const shown = filtered.slice(start, start + pageSize)
  const SortIcon = ascending ? ArrowUp : ArrowDown

  return (
    <section className="card board" aria-label="Incident list">
      <div className="toolbar">
        <div className="tabs">
          {Object.entries(tabs).map(([label, value]) => (
            <button
              key={label}
              aria-pressed={label === tab}
              onClick={() => filter({ tab: label, status: '' })}
            >
              {label}
              <span>{value}</span>
            </button>
          ))}
        </div>
        <div className="tools">
          <label className="search">
            <Search size={17} />
            <input
              type="search"
              aria-label="Search incidents"
              value={search}
              placeholder="Search incidents…"
              onChange={e => filter({ search: e.target.value })}
            />
          </label>
          <button className="btn" onClick={() => expand(!expanded)} aria-expanded={expanded}>
            <SlidersHorizontal size={15} />
            Filters{count > 0 && ' (' + count + ')'}
          </button>
        </div>
      </div>
      {(expanded || count > 0) && (
        <div className="filters">
          {expanded && (
            <>
              <select
                aria-label="Priority filter"
                value={priority}
                onChange={e => filter({ priority: e.target.value })}
              >
                <option value="">All priorities</option>
                {Object.entries(priorities).map(([code, label]) => (
                  <option key={code} value={code}>
                    {code} · {label}
                  </option>
                ))}
              </select>
              <select
                aria-label="Service filter"
                value={service}
                onChange={e => filter({ service: e.target.value })}
              >
                <option value="">All services</option>
                {services.map(s => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label="Status filter"
                value={status}
                onChange={e => filter({ tab: 'All', status: e.target.value })}
              >
                <option value="">All statuses</option>
                {Object.keys(transitions).map(s => (
                  <option key={s}>{s}</option>
                ))}
              </select>
              <select
                aria-label="Owner filter"
                value={owner}
                onChange={e => filter({ owner: e.target.value })}
              >
                <option value="">All owners</option>
                <option value=":empty">Unassigned</option>
                {owners.map(s => (
                  <option key={s} value={'user:' + s}>
                    {s}
                  </option>
                ))}
              </select>
            </>
          )}
          {!expanded && (
            <span>
              {[priority, service, status, owner === ':empty' ? 'Unassigned' : owner.slice(5)]
                .filter(Boolean)
                .join(' · ')}
            </span>
          )}
          <button className="link" onClick={clear}>
            <X size={14} />
            Clear filters
          </button>
        </div>
      )}
      <table>
        <thead>
          <tr>
            <th>Incident</th>
            <th>Priority</th>
            <th>Status</th>
            <th>Owner</th>
            <th aria-sort={ascending ? 'ascending' : 'descending'}>
              <button
                className="sort"
                onClick={() => {
                  reverse(!ascending)
                  setPage(0)
                }}
              >
                Updated <SortIcon size={13} />
              </button>
            </th>
            <th aria-label="Details" />
          </tr>
        </thead>
        <tbody>
          {shown.map(item => (
            <tr key={item._id} onClick={() => open(item._id)}>
              <td>
                <button
                  className="row-title"
                  onClick={e => {
                    e.stopPropagation()
                    open(item._id)
                  }}
                >
                  {item.title}
                </button>
                <div className="meta">
                  <span>{ticket(item._id)}</span>
                  <i />
                  <Service value={item.service} />
                  <IncidentAge item={item} now={now} targets={targets} />
                </div>
              </td>
              <td>
                <Priority value={item.priority} />
              </td>
              <td>
                <Status value={item.status} />
              </td>
              <td>
                <Owner name={item.owner} />
              </td>
              <td className="time">
                <time title={dateTime(item.updatedAt)}>{relative(item.updatedAt, now)}</time>
              </td>
              <td>
                <ChevronRight className="chevron" size={16} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!shown.length && (
        <div className="empty">
          <Inbox size={30} />
          <h3>{items.length ? 'No matching incidents' : 'No incidents yet'}</h3>
          {items.length ? (
            <button onClick={clear} className="link">
              Reset search and filters
            </button>
          ) : (
            <p>Use New incident to report the first issue.</p>
          )}
        </div>
      )}
      {shown.length > 0 && (
        <footer>
          <span>
            {start + 1}–{start + shown.length} of {filtered.length} incidents
          </span>
          <div>
            <button
              className="btn"
              aria-label="Previous page"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              Page {current + 1} of {lastPage + 1}
            </span>
            <button
              className="btn"
              aria-label="Next page"
              disabled={current === lastPage}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </footer>
      )}
    </section>
  )
}
