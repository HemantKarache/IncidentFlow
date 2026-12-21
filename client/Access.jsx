import { useEffect, useRef, useState } from 'react'
import {
  ArrowRight,
  ChevronDown,
  Eye,
  EyeOff,
  LockKeyhole,
  LogOut,
  Mail,
  ShieldCheck,
  Wrench,
} from 'lucide-react'
import { getSession, message } from './api.js'
import { Dialog } from './ui.jsx'
import './access.css'

const roleIcons = { Admin: ShieldCheck, Engineer: Wrench, Viewer: Eye }

function Login({ accounts, signedIn }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function login(event) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      const { user } = await getSession('POST', { email, password })
      signedIn(user)
    } catch (err) {
      setError(message(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <div className="login-panel">
        <div className="login-intro">
          <div className="brand">
            <img src="/mark.svg" alt="" width="38" height="38" />
            IncidentFlow
          </div>
          <div className="login-copy">
            <h2>
              Pick up where
              <br />
              <span>your team left off.</span>
            </h2>
            <p>Check incident owners, upcoming deadlines and the latest updates from your team.</p>
          </div>
        </div>
        <section className="login-content">
          <h1>Sign in</h1>
          <p>Access your incident board.</p>
          <form className="stack" onSubmit={login}>
            <label htmlFor="email">Email address</label>
            <div className="login-field">
              <Mail size={17} aria-hidden="true" />
              <input
                id="email"
                type="email"
                required
                autoComplete="username"
                placeholder="you@company.com"
                value={email}
                maxLength={254}
                disabled={busy}
                onChange={e => setEmail(e.target.value)}
              />
            </div>
            <label htmlFor="password">Password</label>
            <div className="login-field">
              <LockKeyhole size={17} aria-hidden="true" />
              <input
                id="password"
                type={show ? 'text' : 'password'}
                required
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                maxLength={256}
                disabled={busy}
                onChange={e => setPassword(e.target.value)}
              />
              <button
                className="icon"
                type="button"
                aria-label={show ? 'Hide password' : 'Show password'}
                onClick={() => setShow(!show)}
              >
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {error && (
              <div role="alert" className="warning">
                {error}
              </div>
            )}
            <button className="btn primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
              <ArrowRight size={17} />
            </button>
          </form>
          {accounts.length > 0 && (
            <div className="demo-options">
              <h3>Demo accounts</h3>
              <p>Pick a role to autofill, then sign in.</p>
              <div>
                {accounts.map(account => {
                  const Icon = roleIcons[account.role]
                  return (
                    <button
                      key={account.role}
                      className="btn"
                      disabled={busy}
                      aria-pressed={email === account.email && password === account.password}
                      onClick={() => {
                        setError('')
                        setShow(false)
                        setEmail(account.email)
                        setPassword(account.password)
                      }}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {account.role}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  )
}

export function AccountButton({ user, onClick }) {
  const initials = user.name
    .split(/\s+/)
    .slice(0, 2)
    .map(word => word[0])
    .join('')
    .toUpperCase()
  return (
    <button
      className="account-menu"
      onClick={onClick}
      aria-label="Account"
      aria-haspopup="dialog"
      title={user.name + ' · ' + user.role}
    >
      <span>{initials}</span>
      {user.role}
      <ChevronDown size={14} />
    </button>
  )
}

export function AccountDialog({ user, close, signedOut }) {
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function logout() {
    setBusy(true)
    try {
      await getSession('DELETE')
      signedOut()
    } catch (err) {
      setError(message(err))
      setBusy(false)
    }
  }
  return (
    <Dialog title="Your account" close={close} busy={busy}>
      <div className="account-info">
        <h3>
          {user.name} · {user.role}
        </h3>
        <p>{user.email}</p>
        <p>
          {user.role === 'Viewer'
            ? 'You can view incidents, explore insights and copy shift handoffs. Only engineers and admins can change incidents.'
            : 'You can report, edit, resolve and reopen incidents.'}
        </p>
        {error && (
          <div className="warning" role="alert">
            {error}
          </div>
        )}
        <button className="btn" disabled={busy} onClick={logout}>
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </Dialog>
  )
}

export function Access({ children }) {
  const [session, setSession] = useState(null)
  const [failure, setFailure] = useState('')
  const channel = useRef(null)
  useEffect(() => {
    let active = true
    async function restore() {
      try {
        const result = await getSession()
        if (active) setSession(result)
      } catch (error) {
        if (active) setFailure(message(error))
      }
    }
    restore()
    const reload = () => window.location.reload()
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('incidentflow-account')
      channel.current.onmessage = reload
    }
    window.addEventListener('session-ended', reload)
    return () => {
      active = false
      channel.current?.close()
      window.removeEventListener('session-ended', reload)
    }
  }, [])
  function change(user) {
    setSession({ ...session, user })
    channel.current?.postMessage('account-changed')
  }

  if (failure)
    return (
      <main className="wrap">
        <div className="warning" role="alert">
          {failure}
          <button className="link" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </main>
    )
  if (!session)
    return (
      <main className="wrap" role="status">
        Checking session…
      </main>
    )
  if (!session.user) return <Login accounts={session.demoAccounts} signedIn={change} />
  return children(session.user, () => change(null))
}
