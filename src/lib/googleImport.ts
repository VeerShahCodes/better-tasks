// Bring in your old Google Tasks, either straight from Google (read-only, one
// click) or from a Google Takeout export file ("Tasks.json").
//
// Each Google list becomes a group (or joins a group with the same name), and
// each task keeps its title, notes, due date, done state and subtasks.
// Importing again only adds tasks that aren't here yet.
import { GROUP_COLORS, type Group, type Task } from './types'

// The app's public Google client ID (not a secret).
const CLIENT_ID = '426386194266-3df2a44qpmgt8qgat4r9st1eml7kh00h.apps.googleusercontent.com'
const SCOPE = 'https://www.googleapis.com/auth/tasks.readonly'

interface GTask {
  id: string
  title?: string
  notes?: string
  status?: 'needsAction' | 'completed'
  due?: string
  completed?: string
  updated?: string
  parent?: string
  position?: string
  deleted?: boolean
}
export interface GList {
  id: string
  title?: string
  items?: GTask[]
}

// ---- Reading from Google ----
type TokenClient = { requestAccessToken: (o?: { prompt?: string }) => void }
type GoogleGIS = {
  accounts: {
    oauth2: {
      initTokenClient: (o: {
        client_id: string
        scope: string
        callback: (r: { access_token?: string; error?: string; error_description?: string }) => void
        error_callback?: (e: { type?: string; message?: string }) => void
      }) => TokenClient
    }
  }
}

function loadGoogleScript(): Promise<GoogleGIS> {
  const w = window as unknown as { google?: GoogleGIS }
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error('Google sign-in did not load')))
    s.onerror = () => reject(new Error('Could not reach Google. Are you online?'))
    document.head.appendChild(s)
  })
}

/** Load Google's sign-in script early, so the pop-up opens straight from the click (browsers block late pop-ups). */
export const preloadGoogle = () => loadGoogleScript().catch(() => {})

/** Opens Google's permission pop-up and returns a short-lived read-only token. */
async function getToken(): Promise<string> {
  const google = await loadGoogleScript()
  return new Promise((resolve, reject) => {
    const client = google.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => (r.access_token ? resolve(r.access_token) : reject(new Error(r.error_description || r.error || 'No access'))),
      error_callback: (e) =>
        reject(new Error(e.type === 'popup_closed' ? 'The Google window was closed.' : e.message || 'Google sign-in failed')),
    })
    client.requestAccessToken({ prompt: 'consent select_account' })
  })
}

async function getAll<T>(token: string, path: string): Promise<T[]> {
  const out: T[] = []
  let pageToken = ''
  do {
    const sep = path.includes('?') ? '&' : '?'
    const res = await fetch(`https://tasks.googleapis.com/tasks/v1${path}${sep}maxResults=100${pageToken ? `&pageToken=${pageToken}` : ''}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) {
      const body = await res.text()
      if (body.includes('SERVICE_DISABLED') || body.includes('has not been used')) {
        throw new Error('The Google Tasks API is not turned on for this app yet.')
      }
      if (res.status === 403 || res.status === 401) {
        throw new Error('Google did not give permission to read your tasks. Try again and make sure the "See your tasks" box is ticked.')
      }
      throw new Error(`Google said ${res.status}`)
    }
    const data = await res.json()
    out.push(...(data.items ?? []))
    pageToken = data.nextPageToken ?? ''
  } while (pageToken)
  return out
}

export async function fetchFromGoogle(): Promise<GList[]> {
  const token = await getToken()
  const lists = await getAll<GList>(token, '/users/@me/lists')
  for (const list of lists) {
    list.items = await getAll<GTask>(token, `/lists/${encodeURIComponent(list.id)}/tasks?showCompleted=true&showHidden=true`)
  }
  return lists
}

/** Reads a Google Takeout "Tasks.json" file. */
export function readTakeout(json: unknown): GList[] | null {
  const data = json as { kind?: string; items?: GList[] }
  if (!data || !Array.isArray(data.items)) return null
  if (data.kind && !String(data.kind).startsWith('tasks#')) return null
  return data.items
}

// ---- Converting to Better Tasks ----
export interface ImportResult {
  groups: Group[] // groups to add
  tasks: Task[] // tasks to add
  lists: number
  skipped: number // already imported before
  /** What Google (or the file) actually contained, before filtering. */
  found: { lists: number; tasks: number; completed: number }
}

export function convert(lists: GList[], existing: { groups: Group[]; tasks: Task[] }): ImportResult {
  const now = new Date().toISOString()
  const have = new Set(existing.tasks.map((t) => t.id))
  const newGroups: Group[] = []
  const newTasks: Task[] = []
  let skipped = 0

  lists.forEach((list) => {
    const name = (list.title || 'Imported').trim()
    const items = (list.items ?? []).filter((t) => !t.deleted && (t.title?.trim() || t.notes?.trim()))
    if (!items.length) return

    // Join a group with the same name, or make a new one.
    const allGroups = [...existing.groups, ...newGroups]
    let group = allGroups.find((g) => g.name.trim().toLowerCase() === name.toLowerCase())
    if (!group) {
      group = {
        id: `gtl-${list.id}`,
        name,
        order: allGroups.length,
        color: GROUP_COLORS[allGroups.length % GROUP_COLORS.length],
      }
      newGroups.push(group)
    }
    const groupId = group.id
    let nextOrder = Math.max(0, ...existing.tasks.filter((t) => t.groupId === groupId).map((t) => t.order)) + 1

    // Keep Google's order (its "position" sorts as text).
    const sorted = [...items].sort((a, b) => (a.position ?? '').localeCompare(b.position ?? ''))
    const ids = new Set(sorted.map((t) => t.id))
    for (const t of sorted) {
      const id = `gt-${t.id}`
      if (have.has(id)) {
        skipped++
        continue
      }
      const done = t.status === 'completed'
      newTasks.push({
        id,
        groupId,
        parentId: t.parent && ids.has(t.parent) ? `gt-${t.parent}` : null,
        title: (t.title ?? '').trim() || '(no title)',
        notes: t.notes ?? '',
        dueDate: t.due ? t.due.slice(0, 10) : null, // Google only stores the day
        dueTime: null,
        progress: 0,
        autoProgress: false,
        completed: done,
        completedAt: done ? (t.completed ?? t.updated ?? now) : null,
        recurrence: null,
        priority: 0,
        order: nextOrder++,
        createdAt: t.updated ?? now,
        updatedAt: now,
      })
    }
  })

  const all = lists.flatMap((l) => l.items ?? []).filter((t) => !t.deleted)
  return {
    groups: newGroups,
    tasks: newTasks,
    lists: lists.length,
    skipped,
    found: { lists: lists.length, tasks: all.length, completed: all.filter((t) => t.status === 'completed').length },
  }
}
