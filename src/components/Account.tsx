// Sync status in the sidebar, the sign-in dialog (email + password),
// and the Google Calendar connection.
import { useEffect, useState } from 'react'
import {
  connectCalendar,
  disconnectCalendar,
  getCalendarStatus,
  resyncCalendar,
  signIn,
  signOut,
  signUp,
  sync,
  useSync,
  type CalendarStatus,
} from '../lib/sync'
import { useStore } from '../lib/store'
import { loadEvents, useCalendars, useEvents } from '../lib/events'
import { Icon } from './ui'

const LABELS = {
  'signed-out': '',
  syncing: 'Syncing…',
  synced: 'Synced',
  offline: 'Offline · will sync later',
  error: 'Sync problem · tap to retry',
}
const DOTS = {
  'signed-out': '',
  syncing: 'bg-warn',
  synced: 'bg-success',
  offline: 'bg-ink-3',
  error: 'bg-danger',
}

export function AccountPanel() {
  const { status, email, error } = useSync()
  const [dialog, setDialog] = useState(false)

  if (status === 'signed-out') {
    return (
      <>
        <button
          type="button"
          onClick={() => setDialog(true)}
          className="w-full rounded-xl bg-accent px-3 py-2 text-sm font-medium text-accent-ink hover:opacity-90"
        >
          Sign in to sync devices
        </button>
        {dialog && <SignInDialog onClose={() => setDialog(false)} />}
      </>
    )
  }

  return (
    <>
      <CalendarPanel />
      <SyncStatus status={status} email={email} error={error} />
    </>
  )
}

function CalendarPanel() {
  const showToast = useStore((s) => s.showToast)
  const [status, setStatus] = useState<CalendarStatus | undefined>(undefined)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getCalendarStatus()
      .then(setStatus)
      .catch(() => setStatus(null))
  }, [])

  async function run(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } catch (e) {
      showToast(`Calendar: ${e instanceof Error ? e.message : 'something went wrong'}`)
    } finally {
      setBusy(false)
    }
  }

  if (status === undefined) return null
  const link = 'text-xs text-ink-3 hover:text-ink-2 disabled:opacity-50'

  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
      <div className="flex items-center gap-2 text-ink">
        <Icon name="calendar" className="size-4 shrink-0 text-ink-3" />
        <span className="flex-1">Google Calendar</span>
        {status === 'connected' && <span className="text-xs text-success">On</span>}
      </div>
      {status === 'connected' ? (
        <>
        <div className="mt-1 flex gap-3">
          <button
            type="button"
            disabled={busy}
            className={link}
            onClick={() =>
              run(async () => {
                const r = (await resyncCalendar()) as { synced: number; removedCalendars?: number }
                showToast(
                  `Calendar up to date (${r.synced} tasks)${r.removedCalendars ? ` · removed ${r.removedCalendars} duplicate calendar${r.removedCalendars === 1 ? '' : 's'}` : ''}`,
                )
                loadEvents()
              })
            }
          >
            {busy ? 'Working…' : 'Resync'}
          </button>
          <button
            type="button"
            disabled={busy}
            className={link}
            onClick={() =>
              confirm('Stop copying tasks to Google Calendar? (The calendar stays in Google; delete it there if you like.)') &&
              run(async () => {
                await disconnectCalendar()
                setStatus(null)
              })
            }
          >
            Disconnect
          </button>
        </div>
        <EventsSettings />
        </>
      ) : (
        <>
          {status === 'needs_reconnect' && (
            <p className="mt-1 text-xs text-danger">Google access expired. Reconnect to keep syncing.</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => run(connectCalendar)}
            className="mt-1.5 w-full rounded-md bg-surface px-2 py-1.5 text-xs font-medium text-accent-text ring-1 ring-line hover:bg-accent-soft disabled:opacity-50"
          >
            {busy ? 'Opening Google…' : status === 'needs_reconnect' ? 'Reconnect' : 'Connect'}
          </button>
        </>
      )}
    </div>
  )
}

function SyncStatus({ status, email, error }: { status: keyof typeof LABELS; email: string | null; error: string | null }) {
  return (
    <div className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">
      <button
        type="button"
        onClick={() => sync()}
        title={error ?? 'Sync now'}
        className="flex w-full items-center gap-2 text-left text-ink"
      >
        <span className={`size-2 shrink-0 rounded-full ${DOTS[status]}`} />
        {LABELS[status]}
      </button>
      <div className="mt-1 flex items-center gap-2 text-xs text-ink-3">
        <span className="min-w-0 flex-1 truncate">{email}</span>
        <button type="button" onClick={() => signOut()} className="shrink-0 hover:text-ink-2">
          Sign out
        </button>
      </div>
    </div>
  )
}

function SignInDialog({ onClose }: { onClose: () => void }) {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [checkEmail, setCheckEmail] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      if (mode === 'in') {
        await signIn(email.trim(), password)
        onClose()
      } else if (await signUp(email.trim(), password)) {
        setCheckEmail(true)
        setMode('in')
      } else {
        onClose()
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  const field =
    'w-full rounded-xl border border-transparent bg-surface-2 px-3 py-2.5 text-ink outline-none focus:border-accent focus:bg-surface focus:ring-2 focus:ring-accent'

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-overlay" onClick={onClose} />
      <div className="anim-rise relative w-full max-w-sm rounded-2xl border border-line bg-surface p-5 shadow-pop">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{mode === 'in' ? 'Sign in to sync' : 'Create your account'}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2"
            aria-label="Close"
          >
            <Icon name="x" />
          </button>
        </div>

        {checkEmail && (
          <p className="mb-3 rounded-lg bg-accent-soft p-3 text-sm text-accent-text">
            Check your email and click the confirmation link. Then sign in here.
          </p>
        )}

        <form onSubmit={submit} className="space-y-3">
          <input
            type="email"
            required
            autoFocus
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={field}
          />
          <input
            type="password"
            required
            minLength={mode === 'up' ? 8 : undefined}
            autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
            placeholder={mode === 'in' ? 'Password' : 'Choose a password (8+ characters)'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={field}
          />
          {error && <p className="text-sm text-danger">{error}</p>}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-accent py-2.5 font-medium text-accent-ink disabled:opacity-50"
          >
            {busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => {
            setMode(mode === 'in' ? 'up' : 'in')
            setError('')
          }}
          className="mt-3 w-full text-sm text-ink-3 hover:text-ink"
        >
          {mode === 'in' ? 'First time? Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  )
}

/** Show your Google Calendar events in the app or not, and which calendars. */
function EventsSettings() {
  const show = useStore((s) => s.showEvents)
  const setShow = useStore((s) => s.setShowEvents)
  const hidden = useStore((s) => s.hiddenCalendars)
  const toggleCalendar = useStore((s) => s.toggleCalendar)
  const status = useEvents((s) => s.status)
  const calendars = useCalendars()
  const [open, setOpen] = useState(false)

  return (
    <div className="mt-2 border-t border-line pt-2">
      <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2">
        <span className="flex-1">Show my calendar events</span>
        <button
          type="button"
          role="switch"
          aria-checked={show}
          onClick={() => {
            setShow(!show)
            if (!show) loadEvents()
          }}
          className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${show ? 'bg-accent' : 'bg-surface-3'}`}
        >
          <span
            className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${show ? 'left-[18px]' : 'left-0.5'}`}
          />
        </button>
      </label>
      {show && status === 'ok' && calendars.length > 0 && (
        <>
          <button type="button" onClick={() => setOpen(!open)} className="mt-1.5 text-xs text-ink-3 hover:text-ink-2">
            {open ? 'Hide calendar list' : `Choose calendars (${calendars.length - calendars.filter((c) => hidden.includes(c.id)).length} of ${calendars.length} shown)`}
          </button>
          {open && (
            <ul className="mt-1.5 space-y-1">
              {calendars.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-ink-2">
                    <input
                      type="checkbox"
                      checked={!hidden.includes(c.id)}
                      onChange={() => toggleCalendar(c.id)}
                      className="size-3.5"
                      style={{ accentColor: c.color }}
                    />
                    <span className="size-2 shrink-0 rounded-full" style={{ background: c.color }} />
                    <span className="truncate">{c.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
