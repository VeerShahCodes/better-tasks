// Sync between devices with Supabase.
//
// How it works, in short:
// - The app keeps working from the local store (so it works offline).
// - Every local change is noted in a "pending" list (saved, so it survives
//   closing the app) and sent to Supabase shortly after.
// - The app then downloads everything and replaces its local copy, except for
//   rows that still have unsent local changes.
// - Supabase Realtime tells open apps when something changed elsewhere, and the
//   app also syncs when it comes back online or into view.
import { createClient, type Session } from '@supabase/supabase-js'
import { create } from 'zustand'
import { defaultGroups, useStore } from './store'
import type { Group, Task } from './types'

const SUPABASE_URL = 'https://vyezanzvvxqpjeagnizg.supabase.co'
// The publishable key is meant to be public: it ships in the app, and the
// database's Row Level Security rules are what keep your data private.
const SUPABASE_KEY = 'sb_publishable_AL82iEfmxtUVrZY96T3kAg_HqiV3ZNM'

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY)

// ---- Sync status, shown in the sidebar ----
export type SyncStatus = 'signed-out' | 'syncing' | 'synced' | 'offline' | 'error'
export const useSync = create<{ status: SyncStatus; email: string | null; error: string | null }>(() => ({
  status: 'signed-out',
  email: null,
  error: null,
}))
const setStatus = (status: SyncStatus, error: string | null = null) => useSync.setState({ status, error })

// ---- Pending changes (saved in localStorage) ----
type Table = 'groups' | 'tasks'
type Row = Group | Task
const TABLES: Table[] = ['groups', 'tasks']
type Pending = { upsert: Record<Table, string[]>; remove: Record<Table, string[]> }

const PENDING_KEY = 'better-tasks-pending'
const USER_KEY = 'better-tasks-sync-user'

const emptyPending = (): Pending => ({ upsert: { groups: [], tasks: [] }, remove: { groups: [], tasks: [] } })
let pending: Pending = emptyPending()
try {
  pending = { ...emptyPending(), ...JSON.parse(localStorage.getItem(PENDING_KEY) ?? '{}') }
} catch {
  /* start empty */
}
const savePending = () => {
  try {
    localStorage.setItem(PENDING_KEY, JSON.stringify(pending))
  } catch {
    /* storage unavailable */
  }
}
const without = (list: string[], id: string) => list.filter((x) => x !== id)
const hasPending = () => TABLES.some((t) => pending.upsert[t].length || pending.remove[t].length)

function markUpsert(table: Table, id: string) {
  if (!pending.upsert[table].includes(id)) pending.upsert[table].push(id)
  pending.remove[table] = without(pending.remove[table], id)
}
function markRemove(table: Table, id: string) {
  pending.upsert[table] = without(pending.upsert[table], id)
  if (!pending.remove[table].includes(id)) pending.remove[table].push(id)
}

// ---- Watch the local store for changes ----
let session: Session | null = null
let applyingRemote = false

useStore.subscribe((next, prev) => {
  if (!session || applyingRemote) return
  let changed = false
  for (const table of TABLES) {
    const before: Row[] = prev[table]
    const after: Row[] = next[table]
    if (before === after) continue
    const prevById = new Map(before.map((r) => [r.id, r]))
    const nextIds = new Set<string>()
    for (const r of after) {
      nextIds.add(r.id)
      if (prevById.get(r.id) !== r) {
        markUpsert(table, r.id)
        changed = true
      }
    }
    for (const r of before) {
      if (!nextIds.has(r.id)) {
        markRemove(table, r.id)
        changed = true
      }
    }
  }
  if (changed) {
    savePending()
    scheduleSync()
  }
})

// ---- Push, pull, sync ----
async function push() {
  const state = useStore.getState()
  for (const table of TABLES) {
    const rows: Row[] = state[table].filter((r: Row) => pending.upsert[table].includes(r.id))
    if (rows.length) {
      const { error } = await supabase
        .from(table)
        .upsert(rows.map((r) => ({ id: r.id, data: r, updated_at: new Date().toISOString() })))
      if (error) throw error
      // Only clear rows that weren't edited again while we were sending.
      const now: Row[] = useStore.getState()[table]
      for (const r of rows) if (now.find((x) => x.id === r.id) === r) pending.upsert[table] = without(pending.upsert[table], r.id)
    }
    const removed = [...pending.remove[table]]
    if (removed.length) {
      const { error } = await supabase.from(table).delete().in('id', removed)
      if (error) throw error
      pending.remove[table] = pending.remove[table].filter((id) => !removed.includes(id))
    }
    savePending()
  }
}

async function fetchAll(table: Table): Promise<Row[]> {
  const rows: Row[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('data').range(from, from + 999)
    if (error) throw error
    rows.push(...data.map((d) => d.data as Row))
    if (data.length < 1000) return rows
  }
}

async function pull() {
  const [groups, tasks] = await Promise.all([fetchAll('groups'), fetchAll('tasks')])
  const local = useStore.getState()
  // Server copy wins, except rows with local changes that aren't sent yet.
  const merge = <T extends Row>(table: Table, remote: T[], mine: T[]): T[] => {
    const keep = new Set(pending.upsert[table])
    const gone = new Set(pending.remove[table])
    return [...remote.filter((r) => !keep.has(r.id) && !gone.has(r.id)), ...mine.filter((r) => keep.has(r.id))]
  }
  const nextGroups = merge('groups', groups as Group[], local.groups)
  const nextTasks = merge('tasks', tasks as Task[], local.tasks)
  applyingRemote = true
  useStore.setState({
    groups: nextGroups,
    tasks: nextTasks,
    view:
      local.view.kind === 'group' && !nextGroups.some((g) => g.id === (local.view as { id: string }).id)
        ? { kind: 'today' }
        : local.view,
    editingId: nextTasks.some((t) => t.id === local.editingId) ? local.editingId : null,
  })
  applyingRemote = false
}

let running = false
let again = false
let runningSince = 0
export async function sync() {
  if (!session) return
  // If a sync has hung (e.g. a dropped connection), let a new one start after 20s.
  if (running && Date.now() - runningSince < 20_000) {
    again = true
    return
  }
  running = true
  runningSince = Date.now()
  // Only show "Syncing…" if it takes a moment, so quick syncs don't flicker.
  const slow = setTimeout(() => setStatus('syncing'), 600)
  try {
    do {
      again = false
      await push()
      await pull()
    } while (again)
    setStatus('synced')
  } catch (e) {
    console.error('Sync failed', e)
    setStatus(navigator.onLine ? 'error' : 'offline', e instanceof Error ? e.message : String(e))
  } finally {
    clearTimeout(slow)
    running = false
  }
}

let timer: ReturnType<typeof setTimeout> | undefined
function scheduleSync(delay = 800) {
  clearTimeout(timer)
  timer = setTimeout(sync, delay)
}

// ---- Sign-in and start-up ----
let channel: ReturnType<typeof supabase.channel> | null = null

async function onSignedIn(s: Session) {
  const firstTimeOnThisDevice = localStorage.getItem(USER_KEY) !== s.user.id
  session = s
  useSync.setState({ email: s.user.email ?? null })

  if (firstTimeOnThisDevice) {
    // Keep what's on this device if it has tasks (or the account is empty);
    // otherwise just take the account's data, so the starter groups don't double up.
    const { count } = await supabase.from('groups').select('id', { count: 'exact', head: true })
    const local = useStore.getState()
    if (local.tasks.length || !count) {
      for (const table of TABLES) for (const r of local[table] as Row[]) markUpsert(table, r.id)
      savePending()
    }
    localStorage.setItem(USER_KEY, s.user.id)
  }

  channel?.unsubscribe()
  channel = supabase
    .channel('my-changes')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'groups' }, () => scheduleSync(300))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks' }, () => scheduleSync(300))
    .subscribe()

  await sync()
}

function onSignedOut() {
  session = null
  channel?.unsubscribe()
  channel = null
  useSync.setState({ status: 'signed-out', email: null, error: null })
}

export function initSync() {
  supabase.auth.onAuthStateChange((_event, s) => {
    // Supabase recommends not awaiting its calls inside this callback.
    setTimeout(() => {
      if (s && s.user.id !== session?.user.id) onSignedIn(s)
      else if (s) session = s
      else if (session) onSignedOut()
    }, 0)
  })
  const refresh = () => session && document.visibilityState === 'visible' && scheduleSync(0)
  window.addEventListener('online', refresh)
  window.addEventListener('focus', refresh)
  document.addEventListener('visibilitychange', refresh)
}

export async function signIn(email: string, password: string) {
  const { error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) throw error
}

/** Returns true if Supabase wants the email confirmed before the first sign-in. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: window.location.origin },
  })
  if (error) throw error
  return !data.session
}

// ---- Google Calendar (the work happens in the "calendar" Supabase Edge Function) ----
export type CalendarStatus = 'connected' | 'needs_reconnect' | null

export async function getCalendarStatus(): Promise<CalendarStatus> {
  const { data, error } = await supabase.rpc('calendar_status')
  if (error) throw error
  return data
}

async function calendarRequest(action: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke('calendar', { body: { action, ...extra } })
  if (error) throw error
  return data
}

/** Sends you to Google to allow access; Google sends you back to the app afterwards. */
export async function connectCalendar() {
  await sync() // make sure everything is uploaded first
  const { url } = await calendarRequest('connect', {
    returnTo: window.location.origin,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  window.location.href = url
}

export const resyncCalendar = () => calendarRequest('resync') as Promise<{ synced: number; removed: number }>
export const disconnectCalendar = () => calendarRequest('disconnect')

/** Sign out and clear this device's copy (your data stays safe in your account). */
export async function signOut() {
  if (hasPending() && !confirm('Some changes have not synced yet and will be lost. Sign out anyway?')) return
  await supabase.auth.signOut()
  pending = emptyPending()
  savePending()
  localStorage.removeItem(USER_KEY)
  applyingRemote = true
  useStore.setState({ groups: defaultGroups(), tasks: [], view: { kind: 'today' }, editingId: null })
  applyingRemote = false
}
