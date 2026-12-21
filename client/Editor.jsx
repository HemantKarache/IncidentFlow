import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowLeft, History, Pencil, Send } from 'lucide-react'
import { actionLabel, priorities, services, ticket, transitions } from '../shared/workflow.js'
import { dateTime } from './metrics.js'
import { request, message } from './api.js'
import { Dialog, Owner, Priority, Service, Status } from './ui.jsx'

function Fields({ item, busy, cancel, save }) {
  return (
    <form
      className="stack"
      onSubmit={event => {
        event.preventDefault()
        save(Object.fromEntries(new FormData(event.currentTarget)))
      }}
    >
      <label>
        Incident title
        <input
          data-focus
          required
          minLength="5"
          maxLength="100"
          name="title"
          placeholder="e.g. Customers cannot complete checkout"
          defaultValue={item?.title}
        />
      </label>
      <div className="pair-fields">
        <label>
          Service
          <select name="service" defaultValue={item?.service}>
            {services.map(s => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <label>
          Priority
          <select name="priority" defaultValue={item?.priority || 'P3'}>
            {Object.entries(priorities).map(([key, value]) => (
              <option key={key} value={key}>
                {key} · {value}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Owner
        <input name="owner" maxLength="50" defaultValue={item?.owner} placeholder="Unassigned" />
      </label>
      <label>
        Impact and context
        <textarea
          rows="4"
          name="description"
          maxLength="1500"
          defaultValue={item?.description}
          placeholder="Who is affected? What changed?"
        />
      </label>
      <div className="actions">
        <button type="button" className="btn" onClick={cancel} disabled={busy}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy}>
          {item ? 'Save changes' : 'Create incident'}
        </button>
      </div>
    </form>
  )
}

function TransitionForm({ item, to, cancel, save, busy }) {
  return (
    <form
      className="stack"
      onSubmit={event => {
        event.preventDefault()
        save({ kind: 'transition', to, ...Object.fromEntries(new FormData(event.currentTarget)) })
      }}
    >
      <div className="inline">
        <Status value={item.status} />
        <ArrowRight size={16} />
        <Status value={to} />
      </div>
      {to === 'Resolved' && (
        <label>
          Root cause
          <textarea
            name="rootCause"
            required
            rows="3"
            maxLength={1000}
            placeholder="What caused the incident?"
          />
        </label>
      )}
      <label>
        {to === 'Resolved'
          ? 'Resolution'
          : item.status === 'Resolved'
            ? 'Reason for reopening'
            : 'Status update'}
        <textarea
          name="text"
          required
          rows="3"
          maxLength={1000}
          placeholder={
            to === 'Resolved'
              ? 'What fixed the issue, and how did you confirm it?'
              : 'What changed? What should the next responder check?'
          }
        />
      </label>
      <div className="actions">
        <button type="button" className="btn" disabled={busy} onClick={cancel}>
          Cancel
        </button>
        <button className="btn primary" disabled={busy}>
          {actionLabel(item.status, to)}
        </button>
      </div>
    </form>
  )
}

function Detail({ item, select, save, busy, note, setNote, readOnly }) {
  const resolved = item.status === 'Resolved'
  return (
    <>
      <div className="detail-top">
        <div>
          <div className="inline">
            <Status value={item.status} />
            <Priority value={item.priority} />
          </div>
          <h2>{item.title}</h2>
        </div>
        {!readOnly && !resolved && (
          <button className="btn" disabled={busy} onClick={() => select('edit')}>
            <Pencil size={14} />
            Edit
          </button>
        )}
      </div>
      <div className="inline info">
        <Service value={item.service} />
        <Owner name={item.owner} />
      </div>
      <p className="copy">{item.description || 'No description provided.'}</p>
      {resolved && (
        <div className="resolution">
          <strong>Root cause</strong>
          <p>{item.rootCause}</p>
          <strong>Resolution</strong>
          <p>{item.resolution}</p>
        </div>
      )}
      {!readOnly && (
        <div className="inline">
          {transitions[item.status].map((to, index) => (
            <button
              key={to}
              className={index ? 'btn' : 'btn primary'}
              disabled={busy}
              onClick={() => select(to)}
            >
              {actionLabel(item.status, to)}
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
      )}
      <hr />
      <h3 className="inline">
        <History size={17} />
        Activity timeline
      </h3>
      {!readOnly && !resolved && (
        <form
          className="note"
          onSubmit={e => {
            e.preventDefault()
            save({ kind: 'note', text: note })
          }}
        >
          <textarea
            rows="2"
            aria-label="Update"
            placeholder="Add an update…"
            maxLength="1000"
            value={note}
            onChange={e => setNote(e.target.value)}
            disabled={busy}
          />
          <button
            aria-label="Post update"
            title="Post update"
            className="icon"
            disabled={!note.trim() || busy}
          >
            <Send size={17} />
          </button>
        </form>
      )}
      <ol className="timeline">
        {item.history
          .slice()
          .reverse()
          .map((event, i) => (
            <li key={item.version - i}>
              <div>
                <strong>
                  {event.title}
                  {event.actor && <span className="actor"> · {event.actor}</span>}
                </strong>
                <time>{dateTime(event.at)}</time>
              </div>
              {event.rootCause && <p>Root cause · {event.rootCause}</p>}
              <p>{event.text}</p>
            </li>
          ))}
      </ol>
    </>
  )
}

export function Editor({ id, close, onSaved, readOnly }) {
  const [item, setItem] = useState(null)
  const [page, setPage] = useState(id ? 'detail' : 'new')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState('')
  const [revision, reload] = useState(0)
  const top = useRef(null)
  useEffect(() => {
    if (!id || item) return
    let live = true
    request('/' + id)
      .then(row => {
        if (live) setItem(row)
      })
      .catch(err => {
        if (live) setError(err)
      })
    return () => {
      live = false
    }
  }, [id, revision, item])
  function select(next) {
    setPage(next)
    setError(null)
    top.current.closest('dialog').scrollTop = 0
  }
  async function save(payload) {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      const next = item
        ? await request('/' + item._id, 'PATCH', { ...payload, version: item.version })
        : await request('', 'POST', payload)
      if (payload.kind === 'note') setNote('')
      setItem(next)
      select('detail')
      onSaved(next, !item)
    } catch (err) {
      setError(err)
      if (top.current) top.current.closest('dialog').scrollTop = 0
    } finally {
      setBusy(false)
    }
  }

  const back = () => select('detail')
  const title =
    page === 'new'
      ? 'New incident'
      : page === 'edit'
        ? 'Edit incident'
        : page === 'detail'
          ? ticket(id || item?._id)
          : actionLabel(item.status, page)
  return (
    <Dialog title={title} close={close} busy={busy} wide>
      <div ref={top}>
        {error && (
          <div className="warning" role="alert">
            {message(error)}
            {(error.status === 409 || (!item && id)) && (
              <>
                {page !== 'detail' && (
                  <p>Copy your form text before reloading. This discards these fields.</p>
                )}
                <button
                  className="link"
                  onClick={() => {
                    setItem(null)
                    select('detail')
                    reload(n => n + 1)
                  }}
                >
                  Load latest version
                </button>
              </>
            )}
          </div>
        )}
        {!item && id && !error && <p>Loading incident…</p>}
        {page === 'new' && <Fields save={save} cancel={close} busy={busy} />}
        {page === 'edit' && (
          <Fields
            item={item}
            save={fields => save({ kind: 'edit', fields })}
            cancel={back}
            busy={busy}
          />
        )}
        {page === 'detail' && item && (
          <Detail {...{ item, select, save, busy, note, setNote, readOnly }} />
        )}
        {item && !['new', 'edit', 'detail'].includes(page) && (
          <>
            <button className="link back" disabled={busy} onClick={back}>
              <ArrowLeft size={14} />
              {item.title}
            </button>
            <TransitionForm item={item} to={page} save={save} cancel={back} busy={busy} />
          </>
        )}
      </div>
    </Dialog>
  )
}
