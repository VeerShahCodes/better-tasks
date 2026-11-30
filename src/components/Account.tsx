// Sync status in the sidebar, and the sign-in dialog (email + password).
import { useState } from 'react'
import { signIn, signOut, signUp, sync, useSync } from '../lib/sync'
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
  syncing: 'bg-amber-400',
  synced: 'bg-emerald-500',
  offline: 'bg-slate-400',
  error: 'bg-red-500',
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
          className="mb-3 w-full rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          Sign in to sync devices
        </button>
        {dialog && <SignInDialog onClose={() => setDialog(false)} />}
      </>
    )
  }

  return (
    <div className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
      <button
        type="button"
        onClick={() => sync()}
        title={error ?? 'Sync now'}
        className="flex w-full items-center gap-2 text-left text-slate-700"
      >
        <span className={`size-2 shrink-0 rounded-full ${DOTS[status]}`} />
        {LABELS[status]}
      </button>
      <div className="mt-1 flex items-center gap-2 text-xs text-slate-400">
        <span className="min-w-0 flex-1 truncate">{email}</span>
        <button type="button" onClick={() => signOut()} className="shrink-0 hover:text-slate-600">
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
    'w-full rounded-lg bg-slate-100 px-3 py-2.5 outline-none focus:bg-white focus:ring-2 focus:ring-blue-500'

  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <div className="relative w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{mode === 'in' ? 'Sign in to sync' : 'Create your account'}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid size-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
            aria-label="Close"
          >
            <Icon name="x" />
          </button>
        </div>

        {checkEmail && (
          <p className="mb-3 rounded-lg bg-blue-50 p-3 text-sm text-blue-800">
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
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button
            disabled={busy}
            className="w-full rounded-lg bg-blue-600 py-2.5 font-medium text-white disabled:opacity-50"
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
          className="mt-3 w-full text-sm text-slate-500 hover:text-slate-700"
        >
          {mode === 'in' ? 'First time? Create an account' : 'Already have an account? Sign in'}
        </button>
      </div>
    </div>
  )
}
