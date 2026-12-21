import { createRoot } from 'react-dom/client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ArrowLeftRight,
  ChartNoAxesCombined,
  Check,
  CircleHelp,
  Copy,
  Layers,
  Plus,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { getSlaSettings, request, message } from './api.js'
import { handoffSnapshot } from './metrics.js'
import { Dialog } from './ui.jsx'
import { Board, defaults } from './Board.jsx'
import { Overview, Insights } from './Overview.jsx'
import { Editor } from './Editor.jsx'
import './style.css'
import { Access, AccountButton, AccountDialog } from './Access.jsx'
import { SlaSettings } from './SlaSettings.jsx'
import { canEditIncidents, canManageSla } from '../shared/access.js'

function MetricCard({ label, value, tone }) {
  return (
    <div className={`metric ${tone}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function Handoff({ items, close }) {
  // Snapshot taken once when the dialog opens. Background refreshes
  // replace items in App but never touch this component's snapshot,
  // so displayed counts and copied text always stay consistent.
  const [snapshot] = useState(() => handoffSnapshot(items))
  const { text, summary } = snapshot
  const [state, setState] = useState('')
  const area = useRef()
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('Copied')
    } catch {
      area.current.select()
      setState('Text selected. Use your keyboard to copy.')
    }
  }
  return (
    <Dialog title="Shift handoff" close={close} wide>
      <p>
        All active incidents at the time of opening, highest priority first. Board filters are
        ignored.
      </p>
      <dl className="handoff-summary">
        <MetricCard label="Active incidents" value={summary.active} tone="blue" />
        <MetricCard label="Critical (P1)" value={summary.p1} tone="red" />
        <MetricCard label="High priority (P2)" value={summary.p2} tone="orange" />
        <MetricCard label="Unassigned" value={summary.unassigned} tone="slate" />
      </dl>
      <textarea
        className="handoff"
        aria-label="Shift handoff summary"
        ref={area}
        readOnly
        rows="15"
        value={text}
      />
      <div className="actions">
        <span role="status">{state}</span>
        <button className="btn primary" onClick={copy}>
          {state === 'Copied' ? <Check size={16} /> : <Copy size={16} />}Copy handoff
        </button>
      </div>
    </Dialog>
  )
}

function Guide({ close, settings }) {
  return (
    <Dialog title="Quick guide" close={close}>
      <div className="guide">
        <h3>1. Report the impact</h3>
        <p>
          Choose New incident. Set P1 for a critical outage, P2 for major disruption, P3 for partial
          degradation or P4 for a minor issue. Use Edit to assign an owner.
        </p>
        <h3>2. Work through the incident</h3>
        <p>
          Open an incident, start investigating and add updates. After applying a fix, monitor the
          service. Resume investigation if the problem returns.
        </p>
        <h3>3. Resolve or reopen</h3>
        <p>
          Record the root cause and resolution to close the issue. Reopening keeps the earlier
          resolution in the timeline.
        </p>
        <h3>4. Hand over the shift</h3>
        <p>
          Copy the latest update for every active incident with Shift handoff. The board refreshes
          every 30 seconds. Open details stay on their original version while you work.
        </p>
        <h3>Resolution targets</h3>
        <p>
          {settings &&
            'Current targets are ' +
              Object.entries(settings.hours)
                .map(([priority, hours]) => priority + ' ' + hours + 'h')
                .join(', ') +
              '. '}
          Admins can change targets in SLA settings using the gear in the header. Age starts at the
          original report, including time closed if reopened. The current priority sets the target.
          At 80% of the target, an active incident is at risk. At 100%, it is overdue.
        </p>
        <h3>Reading the numbers</h3>
        <p>
          Metrics cover the whole board. Active and resolved rings show shares of all reports.
          Critical shows the P1 share of active reports. Average resolution runs from creation to
          final closure for currently resolved incidents. The line shows up to 12 recent durations.
        </p>
      </div>
    </Dialog>
  )
}

function App({ user, signedOut }) {
  const readOnly = !canEditIncidents(user.role)
  const [settings, setSettings] = useState(null)
  const [items, setItems] = useState(null)
  const [now, setNow] = useState(Date.now)
  const [view, setView] = useState('Incidents')
  const [modal, setModal] = useState(null)
  const [filters, setFilters] = useState(defaults)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const generation = useRef(0)
  const refresh = useCallback(async () => {
    const token = ++generation.current
    setBusy(true)
    try {
      const [rows, policy] = await Promise.all([request(), getSlaSettings()])
      if (token === generation.current) {
        setSettings(policy)
        setItems(rows)
        setError('')
      }
    } catch (err) {
      if (token === generation.current) setError(message(err))
    } finally {
      if (token === generation.current) {
        setNow(Date.now())
        setBusy(false)
      }
    }
  }, [])
  useEffect(() => {
    refresh()
    const timer = setInterval(refresh, 30000)
    return () => clearInterval(timer)
  }, [refresh])
  function onSettingsChange(policy) {
    setSettings(policy)
    // Supersede any board refresh that started before the save.
    refresh()
  }
  function onSaved(row, created) {
    if (created) {
      setView('Incidents')
      setFilters({ ...defaults })
      setModal({ type: 'editor', id: row._id })
    }
    setItems(old => [row, ...old.filter(item => item._id !== row._id)])
    refresh()
  }
  const open = id => setModal({ type: 'editor', id })
  const close = () => setModal(null)
  return (
    <>
      <header>
        <div className="wrap nav">
          <a className="brand" href="./">
            <img src="/mark.svg" alt="" width="35" height="35" />
            IncidentFlow
          </a>
          <nav>
            {[
              ['Incidents', Layers],
              ['Insights', ChartNoAxesCombined],
            ].map(([name, Icon]) => (
              <button
                key={name}
                aria-current={name === view ? 'page' : undefined}
                onClick={() => setView(name)}
              >
                <Icon size={17} />
                {name}
              </button>
            ))}
          </nav>
          <div className="utilities">
            <button
              className={'sync' + (error ? ' offline' : '')}
              disabled={busy}
              onClick={refresh}
              aria-label="Refresh incidents"
              title="Refresh now · Auto-refresh every 30 seconds"
            >
              <i />
              {error ? 'Offline' : 'Live'}
              <RefreshCw size={14} className={busy ? 'spin' : ''} />
            </button>
            <button
              className="icon"
              aria-label="Quick guide"
              title="Quick guide"
              onClick={() => setModal({ type: 'guide' })}
            >
              <CircleHelp size={20} />
            </button>
            {canManageSla(user.role) && (
              <button
                className="icon"
                aria-label="SLA settings"
                aria-haspopup="dialog"
                title="SLA settings"
                disabled={!settings}
                onClick={() => setModal({ type: 'sla' })}
              >
                <Settings size={19} />
              </button>
            )}
            <AccountButton user={user} onClick={() => setModal({ type: 'account' })} />
          </div>
        </div>
      </header>
      <main className="wrap">
        <div className="heading">
          <h1>
            {view}
            {readOnly && <span className="readonly">Read only</span>}
          </h1>
          <div className="actions">
            <button
              className="btn"
              disabled={!items || !!error}
              onClick={() => setModal({ type: 'handoff' })}
            >
              <ArrowLeftRight size={16} />
              Shift handoff
            </button>
            {!readOnly && (
              <button className="btn primary" onClick={() => open()} disabled={!items}>
                <Plus size={18} />
                New incident
              </button>
            )}
          </div>
        </div>
        {error && (
          <div role="alert" className="warning">
            {error} {items && 'Displayed data may be out of date.'}
            <button className="link" onClick={refresh}>
              Retry
            </button>
          </div>
        )}
        {!items && !error && <p role="status">Loading incidents…</p>}
        {items && (
          <>
            <Overview items={items} />
            {view === 'Incidents' ? (
              <Board targets={settings.hours} {...{ items, now, open, filters, setFilters }} />
            ) : (
              <Insights
                items={items}
                showService={service => {
                  setFilters({ ...defaults, service })
                  setView('Incidents')
                }}
              />
            )}
          </>
        )}
      </main>
      {modal?.type === 'account' && <AccountDialog {...{ user, close, signedOut }} />}
      {modal?.type === 'editor' && (
        <Editor readOnly={readOnly} id={modal.id} close={close} onSaved={onSaved} />
      )}
      {modal?.type === 'handoff' && <Handoff items={items} close={close} />}
      {modal?.type === 'guide' && <Guide settings={settings} close={close} />}
      {modal?.type === 'sla' && canManageSla(user.role) && (
        <SlaSettings settings={settings} onChange={onSettingsChange} close={close} />
      )}
    </>
  )
}

createRoot(document.getElementById('root')).render(
  <Access>{(user, signedOut) => <App {...{ user, signedOut }} />}</Access>,
)
