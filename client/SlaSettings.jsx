import { useState } from 'react'
import { CheckCircle2, RotateCcw, Timer } from 'lucide-react'
import { defaultHours, maxHours, targetError } from '../shared/sla.js'
import { priorities } from '../shared/workflow.js'
import { getSlaSettings, message, saveSlaSettings } from './api.js'
import { dateTime, duration, warningTime } from './metrics.js'
import { Dialog, Priority } from './ui.jsx'
import './sla.css'

const codes = Object.keys(priorities)

export function SlaSettings({ settings, onChange, close }) {
  // Keep the draft tied to the version that was open when editing began.
  const [base, setBase] = useState(settings)
  const [draft, setDraft] = useState(settings.hours)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [conflict, setConflict] = useState(false)
  const [saved, setSaved] = useState(false)
  const hours = Object.fromEntries(codes.map(code => [code, Number(draft[code])]))
  const problem = targetError(hours)
  const changed = codes.some(code => hours[code] !== base.hours[code])
  const stale = conflict || settings.version > base.version

  function edit(values) {
    setDraft(values)
    setError('')
    setSaved(false)
  }

  const canSave = changed && !problem && !stale && !busy

  function submit(event) {
    event.preventDefault()
    if (canSave) sync('save')
  }

  async function sync(action) {
    const save = action === 'save'
    setBusy(true)
    setError('')
    try {
      const result = save ? await saveSlaSettings(base.version, hours) : await getSlaSettings()
      setBase(result)
      setDraft(result.hours)
      setConflict(false)
      setSaved(save)
      onChange(result)
    } catch (err) {
      if (err.status === 409) setConflict(true)
      else setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title="SLA settings" close={close} busy={busy}>
      <form className="sla-form" noValidate onSubmit={submit}>
        <div>
          <h3>Resolution targets</h3>
          <p>Set 1 to {maxHours} whole hours per priority. Targets apply to all services.</p>
        </div>
        <div className="sla-grid">
          <div className="sla-columns" aria-hidden="true">
            <span>Priority</span>
            <span>Target</span>
            <span>At risk from</span>
          </div>
          {codes.map(code => {
            const value = hours[code]
            const valid = Number.isInteger(value) && value >= 1 && value <= maxHours
            return (
              <div className="sla-row" key={code}>
                <Priority value={code} />
                <label>
                  <input
                    aria-label={code + ' target in hours'}
                    aria-describedby={code + '-warning'}
                    aria-invalid={!valid}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={maxHours}
                    step={1}
                    required
                    disabled={busy}
                    value={draft[code]}
                    onChange={event => edit({ ...draft, [code]: event.target.value })}
                  />
                  <span>h</span>
                </label>
                <span id={code + '-warning'} aria-live="polite">
                  <span className="sla-sr">At risk from </span>
                  {valid ? duration(warningTime(value)) : '—'}
                </span>
              </div>
            )
          })}
        </div>
        <div className="sla-note">
          <Timer size={18} aria-hidden="true" />
          <p>
            Incident age stays the same. <strong>At risk</strong> starts at 80% of the target and{' '}
            <strong>overdue</strong> at 100%.
          </p>
        </div>
        {stale ? (
          <div className="warning" role="alert">
            SLA targets changed in another window. Loading them will replace your draft.
            <button type="button" className="link" disabled={busy} onClick={() => sync('reload')}>
              Load latest settings
            </button>
          </div>
        ) : (
          <>
            {problem && (
              <div className="warning" role="alert">
                {problem}
              </div>
            )}
            {saved ? (
              <div className="sla-saved" role="status">
                <CheckCircle2 size={16} /> SLA targets saved.
              </div>
            ) : (
              base.updatedAt && (
                <p className="sla-updated">
                  Last saved by {base.updatedBy} · {dateTime(base.updatedAt)}
                </p>
              )
            )}
          </>
        )}
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}
        <div className="actions">
          <button
            type="button"
            className="link"
            disabled={busy || stale}
            onClick={() => edit(defaultHours)}
          >
            <RotateCcw size={14} /> Restore defaults
          </button>
          <button type="button" className="btn" disabled={busy} onClick={close}>
            {saved ? 'Done' : 'Cancel'}
          </button>
          <button className="btn primary" disabled={!canSave}>
            {busy ? 'Please wait…' : 'Save changes'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
