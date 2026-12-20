import { useEffect, useRef } from 'react'
import {
  CircleDashed,
  CircleCheck,
  CircleDot,
  ScanEye,
  X,
  Globe,
  CreditCard,
  KeyRound,
  PanelsTopLeft,
  Database,
  Mail,
  UserRound,
} from 'lucide-react'
import { priorities } from '../shared/workflow.js'

const statusIcons = {
  Open: CircleDashed,
  Investigating: CircleDot,
  Monitoring: ScanEye,
  Resolved: CircleCheck,
}
const serviceIcons = {
  'API Gateway': Globe,
  Payments: CreditCard,
  Authentication: KeyRound,
  'Web App': PanelsTopLeft,
  Database,
  Notifications: Mail,
}

export function Status({ value }) {
  const Icon = statusIcons[value]
  return (
    <span className={'status ' + value}>
      <Icon size={13} />
      {value}
    </span>
  )
}

export function Priority({ value }) {
  return (
    <span className={'priority ' + value}>
      <span className="bars" aria-hidden="true">
        {[1, 2, 3, 4].map(n => (
          <i key={n} style={{ height: 3 + n * 3, opacity: n <= 5 - Number(value[1]) ? 1 : 0.18 }} />
        ))}
      </span>
      {value} <span className="level">{priorities[value]}</span>
    </span>
  )
}

export function Service({ value }) {
  const Icon = serviceIcons[value]
  return (
    <span className="service">
      <Icon size={13} />
      {value}
    </span>
  )
}

export function Owner({ name }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map(word => word[0])
    .join('')
    .toUpperCase()
  const shade = name ? (name.charCodeAt(0) + (name.charCodeAt(1) || 0)) % 6 : 'none'
  return (
    <span className={'owner shade-' + shade}>
      <span aria-hidden="true">{name ? initials : <UserRound size={13} />}</span>
      <span title={name}>{name || 'Unassigned'}</span>
    </span>
  )
}

export function Dialog({ title, children, close, wide = false, busy = false }) {
  const dialog = useRef()
  useEffect(() => {
    const el = dialog.current
    el.showModal()
    el.querySelector('[data-focus]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={wide ? 'wide' : ''}
      aria-labelledby="dialog-title"
      onCancel={event => {
        event.preventDefault()
        if (!busy) close()
      }}
      onClick={event => {
        if (!busy && event.target === dialog.current) close()
      }}
    >
      <div className="dialog-content">
        <div className="dialog-header">
          <h2 id="dialog-title">{title}</h2>
          <button className="icon" onClick={close} disabled={busy} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}
