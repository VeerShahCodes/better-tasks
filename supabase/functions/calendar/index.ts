// Supabase Edge Function "calendar": keeps a "Better Tasks" Google Calendar in
// step with your tasks. Deployed in Supabase (Edge Functions -> calendar) with
// "Verify JWT" turned OFF, because Google and the database call it too.
//
// It handles four kinds of request:
//   POST {action:'connect'}     from the app: returns the Google sign-in URL
//   GET  ?code=...&state=...    Google sends you back here after you allow access
//   POST {action:'sync'}        from the database trigger whenever a task changes
//   POST {action:'events'}      from the app: your Google Calendar events in a date range
//   POST {action:'resync' | 'disconnect'}  from the app
//
// Needs two secrets (Edge Functions -> Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const PROJECT_URL = 'https://vyezanzvvxqpjeagnizg.supabase.co'
const REDIRECT_URI = `${PROJECT_URL}/functions/v1/calendar`
const APP_URLS = ['https://better-tasks-ten.vercel.app', 'http://localhost:5173']
// Manage only the calendar the app created itself...
const SCOPE = 'https://www.googleapis.com/auth/calendar.app.created'
// ...and read (never change) your other calendars, so the app can show your events.
const READ_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'

// Server-side key (provided automatically by Supabase; never sent to the app).
function serverKey(): string {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
    return keys.default ?? Object.values(keys)[0] ?? ''
  } catch {
    return ''
  }
}
const admin = createClient(Deno.env.get('SUPABASE_URL') ?? PROJECT_URL, serverKey())
const CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') ?? ''
const CLIENT_SECRET = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? ''

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

// ---------------- Types ----------------
interface Task {
  id: string
  groupId: string
  parentId: string | null
  title: string
  notes: string
  dueDate: string | null
  dueTime: string | null
  progress: number
  autoProgress: boolean
  completed: boolean
  reminder?: number | null
  endTime?: string | null
}
interface Connection {
  user_id: string
  refresh_token: string
  access_token: string | null
  access_token_expires_at: string | null
  calendar_id: string | null
  time_zone: string
  status: string
}

// ---------------- Entry point ----------------
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    if (req.method === 'GET') return await oauthCallback(new URL(req.url))

    const body = await req.json()
    if (body.action === 'sync') {
      // From the database trigger. Safe without a login: it only re-reads the
      // task from the database and copies its current state to the calendar.
      await syncTask(body.user_id, body.parent_id || body.task_id)
      return json({ ok: true })
    }

    const user = await getUser(req)
    if (!user) return json({ error: 'Not signed in' }, 401)
    if (body.action === 'connect') return json({ url: await startConnect(user.id, body) })
    if (body.action === 'resync') return json(await syncAll(user.id))
    if (body.action === 'events') return json(await listEvents(user.id, body.timeMin, body.timeMax))
    if (body.action === 'disconnect') {
      await admin.from('google_connections').delete().eq('user_id', user.id)
      return json({ ok: true })
    }
    return json({ error: 'Unknown action' }, 400)
  } catch (e) {
    console.error(e)
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})

async function getUser(req: Request) {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '')
  if (!token) return null
  const { data } = await admin.auth.getUser(token)
  return data.user
}

// ---------------- Connecting your Google account ----------------
async function startConnect(userId: string, body: { returnTo?: string; timeZone?: string }) {
  if (!CLIENT_ID || !CLIENT_SECRET) throw new Error('Google client ID/secret are not set in Supabase secrets yet')
  const state = crypto.randomUUID()
  const { error } = await admin.from('oauth_states').insert({
    state,
    user_id: userId,
    time_zone: body.timeZone || 'UTC',
    return_to: APP_URLS.includes(body.returnTo ?? '') ? body.returnTo : APP_URLS[0],
  })
  if (error) throw new Error(`Could not start connecting: ${error.message}`)
  const params = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    response_type: 'code',
    scope: `${SCOPE} ${READ_SCOPE}`,
    include_granted_scopes: 'true',
    access_type: 'offline', // gives a refresh token, so syncing works while you're away
    prompt: 'consent',
    state,
  })
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`
}

async function oauthCallback(url: URL) {
  const state = url.searchParams.get('state') ?? ''
  const { data: st } = await admin.from('oauth_states').select('*').eq('state', state).maybeSingle()
  if (!st) return new Response('This link has expired. Go back to Better Tasks and try again.', { status: 400 })
  await admin.from('oauth_states').delete().eq('state', state)
  const back = (result: string) => Response.redirect(`${st.return_to}/?calendar=${result}`, 302)

  const code = url.searchParams.get('code')
  if (!code) return back('cancelled')

  const tok = await tokenRequest({
    code,
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code',
  })
  if (!tok.refresh_token) {
    console.error('Token exchange failed', tok)
    return back('error')
  }
  if (!String(tok.scope ?? '').includes(SCOPE)) return back('missing-permission')

  const { data: old } = await admin.from('google_connections').select('calendar_id').eq('user_id', st.user_id).maybeSingle()
  const conn: Connection = {
    user_id: st.user_id,
    refresh_token: tok.refresh_token,
    access_token: tok.access_token,
    access_token_expires_at: new Date(Date.now() + tok.expires_in * 1000).toISOString(),
    calendar_id: old?.calendar_id ?? null,
    time_zone: st.time_zone,
    status: 'connected',
  }
  const { error } = await admin.from('google_connections').upsert(conn)
  if (error) throw error
  await ensureCalendar(conn)

  // Copy all existing tasks over in the background, and send you back right away.
  // @ts-ignore EdgeRuntime is provided by Supabase
  EdgeRuntime.waitUntil(syncAll(st.user_id).catch(console.error))
  return back('connected')
}

// ---------------- Google API helpers ----------------
async function tokenRequest(params: Record<string, string>) {
  const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams(params) })
  return await res.json()
}

async function accessToken(conn: Connection) {
  if (conn.access_token && conn.access_token_expires_at && Date.parse(conn.access_token_expires_at) > Date.now() + 60_000) {
    return conn.access_token
  }
  const tok = await tokenRequest({
    client_id: CLIENT_ID,
    client_secret: CLIENT_SECRET,
    refresh_token: conn.refresh_token,
    grant_type: 'refresh_token',
  })
  if (!tok.access_token) {
    if (tok.error === 'invalid_grant') {
      // Access was revoked or expired: the app will show "Reconnect".
      await admin.from('google_connections').update({ status: 'needs_reconnect' }).eq('user_id', conn.user_id)
    }
    throw new Error(`Google token refresh failed: ${tok.error}`)
  }
  conn.access_token = tok.access_token
  conn.access_token_expires_at = new Date(Date.now() + tok.expires_in * 1000).toISOString()
  await admin
    .from('google_connections')
    .update({ access_token: conn.access_token, access_token_expires_at: conn.access_token_expires_at })
    .eq('user_id', conn.user_id)
  return conn.access_token
}

async function gapi(conn: Connection, method: string, path: string, body?: unknown) {
  return await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    method,
    headers: { Authorization: `Bearer ${await accessToken(conn)}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
}

const CALENDAR_NAME = 'Better Tasks'

/** "Better Tasks" calendars this app made in your Google account (there should only be one). */
async function ownCalendars(conn: Connection): Promise<string[]> {
  const res = await gapi(conn, 'GET', '/users/me/calendarList?maxResults=250')
  if (!res.ok) return []
  return ((await res.json()).items ?? [])
    .filter((c: { summary?: string; accessRole?: string }) => c.summary === CALENDAR_NAME && c.accessRole === 'owner')
    .map((c: { id: string }) => c.id)
}

/** Delete extra copies of the Better Tasks calendar (Google only lets us delete calendars this app made). */
async function removeDuplicateCalendars(conn: Connection, ids?: string[]) {
  // Only tidy up once we know which calendar is the one in use.
  if (!conn.calendar_id) return 0
  let removed = 0
  for (const id of ids ?? (await ownCalendars(conn))) {
    if (id === conn.calendar_id) continue
    const res = await gapi(conn, 'DELETE', `/calendars/${encodeURIComponent(id)}`)
    if (res.ok || res.status === 404 || res.status === 410) removed++
  }
  return removed
}

/** Make sure the "Better Tasks" calendar exists: reuse the one you have, or make it. */
async function ensureCalendar(conn: Connection) {
  if (conn.calendar_id) {
    const res = await gapi(conn, 'GET', `/calendars/${encodeURIComponent(conn.calendar_id)}`)
    if (res.ok) return
  }
  // Reconnecting after a disconnect? Pick up the calendar that's already there.
  const existing = await ownCalendars(conn)
  if (existing.length) {
    conn.calendar_id = existing[0]
    await admin.from('google_connections').update({ calendar_id: conn.calendar_id }).eq('user_id', conn.user_id)
    return
  }
  const res = await gapi(conn, 'POST', '/calendars', {
    summary: CALENDAR_NAME,
    description: 'Tasks with due dates from Better Tasks',
    timeZone: conn.time_zone,
  })
  if (!res.ok) throw new Error(`Could not create calendar: ${await res.text()}`)
  conn.calendar_id = (await res.json()).id
  await admin.from('google_connections').update({ calendar_id: conn.calendar_id }).eq('user_id', conn.user_id)
}

async function getConnection(userId: string): Promise<Connection | null> {
  if (!userId) return null
  const { data } = await admin
    .from('google_connections')
    .select('*')
    .eq('user_id', userId)
    .eq('status', 'connected')
    .maybeSingle()
  return data
}

// ---------------- Tasks -> events ----------------
// Each task gets a fixed event ID made from its task ID, so we never need to
// store a separate "which event belongs to which task" list.
const eventIdFor = (taskId: string) =>
  [...new TextEncoder().encode(taskId)].map((b) => b.toString(16).padStart(2, '0')).join('')

const nextDay = (date: string) => new Date(Date.parse(`${date}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
const plusMinutes = (date: string, time: string, mins: number) =>
  new Date(Date.parse(`${date}T${time}:00Z`) + mins * 60_000).toISOString().slice(0, 19)

async function buildEvent(conn: Connection, task: Task) {
  const [{ data: subRows }, { data: groupRow }] = await Promise.all([
    admin.from('tasks').select('data').eq('user_id', conn.user_id).eq('data->>parentId', task.id),
    admin.from('groups').select('data').eq('id', task.groupId).maybeSingle(),
  ])
  const subs: Task[] = (subRows ?? []).map((r) => r.data)
  const done = subs.filter((s) => s.completed).length
  const progress = task.completed
    ? 100
    : task.autoProgress && subs.length
      ? Math.round((100 * done) / subs.length)
      : task.progress

  const lines = [`Progress: ${progress}%${subs.length ? ` (${done}/${subs.length} subtasks done)` : ''}`]
  if (groupRow?.data?.name) lines.push(`Group: ${groupRow.data.name}`)
  if (task.notes) lines.push('', task.notes)
  lines.push('', `Open Better Tasks: ${APP_URLS[0]}`)

  const date = task.dueDate!
  const timed = !!task.dueTime
  return {
    summary: `${task.completed ? '✓ ' : ''}${task.title || 'Untitled'}`,
    description: lines.join('\n'),
    start: timed ? { dateTime: `${date}T${task.dueTime}:00`, timeZone: conn.time_zone } : { date },
    end: timed
      ? {
          dateTime:
            task.endTime && task.endTime > task.dueTime!
              ? `${date}T${task.endTime}:00`
              : plusMinutes(date, task.dueTime!, 30),
          timeZone: conn.time_zone,
        }
      : { date: nextDay(date) },
    status: 'confirmed',
    transparency: 'transparent', // shows as "free", so tasks don't block your schedule
    colorId: task.completed ? '8' : undefined, // grey once done
    // Your phone's Google Calendar app shows this as a notification.
    reminders:
      task.reminder != null && !task.completed
        ? { useDefault: false, overrides: [{ method: 'popup', minutes: task.reminder }] }
        : { useDefault: false, overrides: [] },
    extendedProperties: { private: { taskId: task.id } },
  }
}

/** Copy one task's current state to the calendar (create, update or delete its event). */
async function pushTask(conn: Connection, taskId: string, task: Task | null) {
  const base = `/calendars/${encodeURIComponent(conn.calendar_id!)}/events`
  const eventId = eventIdFor(taskId)

  if (!task || !task.dueDate || task.parentId) {
    const res = await gapi(conn, 'DELETE', `${base}/${eventId}`)
    if (!res.ok && ![404, 410].includes(res.status)) throw new Error(`Delete failed ${res.status}: ${await res.text()}`)
    return
  }

  const event = await buildEvent(conn, task)
  let res = await gapi(conn, 'PUT', `${base}/${eventId}`, event)
  if (res.status === 404) {
    // Tasks that were already done when they arrived (e.g. imported from
    // Google Tasks) don't get new events; finishing a task updates its event.
    if (task.completed) return
    res = await gapi(conn, 'POST', base, { ...event, id: eventId })
    if (res.status === 409) res = await gapi(conn, 'PUT', `${base}/${eventId}`, event)
    if (res.status === 404) {
      // The calendar itself is gone: make a new one and try once more.
      conn.calendar_id = null
      await ensureCalendar(conn)
      return await pushTask(conn, taskId, task)
    }
  }
  if (!res.ok) throw new Error(`Calendar error ${res.status}: ${await res.text()}`)
}

async function syncTask(userId: string, taskId: string) {
  const conn = await getConnection(userId)
  if (!conn || !taskId) return
  if (!conn.calendar_id) await ensureCalendar(conn)
  const { data } = await admin.from('tasks').select('data').eq('id', taskId).eq('user_id', userId).maybeSingle()
  const task: Task | null = data?.data ?? null
  if (task?.parentId) return await syncTask(userId, task.parentId)
  await pushTask(conn, taskId, task)
}

/** Copy every task over, and remove events whose task no longer exists. */
async function syncAll(userId: string) {
  const conn = await getConnection(userId)
  if (!conn) return { ok: false, error: 'Google Calendar is not connected' }
  await ensureCalendar(conn)
  const removedCalendars = await removeDuplicateCalendars(conn)

  const tasks: Task[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin.from('tasks').select('data').eq('user_id', userId).range(from, from + 999)
    if (error) throw error
    tasks.push(...data.map((r) => r.data))
    if (data.length < 1000) break
  }
  const top = tasks.filter((t) => !t.parentId)
  for (const t of top) if (t.dueDate) await pushTask(conn, t.id, t)

  // Clean up events for tasks that were deleted or lost their date.
  const keep = new Set(top.filter((t) => t.dueDate).map((t) => eventIdFor(t.id)))
  let pageToken = ''
  let removed = 0
  do {
    const res = await gapi(
      conn,
      'GET',
      `/calendars/${encodeURIComponent(conn.calendar_id!)}/events?maxResults=2500${pageToken ? `&pageToken=${pageToken}` : ''}`,
    )
    if (!res.ok) break
    const page = await res.json()
    for (const ev of page.items ?? []) {
      if (!keep.has(ev.id)) {
        await gapi(conn, 'DELETE', `/calendars/${encodeURIComponent(conn.calendar_id!)}/events/${ev.id}`)
        removed++
      }
    }
    pageToken = page.nextPageToken ?? ''
  } while (pageToken)

  return { ok: true, synced: keep.size, removed, removedCalendars }
}

// ---------------- Reading your Google Calendar ----------------
interface CalEvent {
  id: string
  calendarId: string
  calendar: string
  color: string
  title: string
  start: string // 'yyyy-mm-dd' (all-day) or an ISO date-time
  end: string
  allDay: boolean
  location: string
  link: string
}

/** Events from all the calendars you have switched on in Google Calendar (except Better Tasks). */
async function listEvents(userId: string, timeMin: string, timeMax: string) {
  const conn = await getConnection(userId)
  if (!conn) return { status: 'off', events: [] }

  // Did you allow reading your calendars? (Older connections only allowed the Better Tasks calendar.)
  const info = await fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${await accessToken(conn)}`)
  const scopes = info.ok ? String((await info.json()).scope ?? '') : ''
  if (!scopes.includes(READ_SCOPE)) return { status: 'needs-permission', events: [] }

  const listRes = await gapi(conn, 'GET', '/users/me/calendarList?maxResults=250')
  if (!listRes.ok) throw new Error(`Could not list calendars (${listRes.status})`)
  const all = (await listRes.json()).items ?? []
  // Your tasks already show as tasks, so leave out every Better Tasks calendar...
  const own = all
    .filter((c: { summary?: string; accessRole?: string }) => c.summary === CALENDAR_NAME && c.accessRole === 'owner')
    .map((c: { id: string }) => c.id)
  // ...and quietly tidy up any extra copies left over from reconnecting.
  if (own.some((id: string) => id !== conn.calendar_id)) {
    // @ts-ignore EdgeRuntime is provided by Supabase
    EdgeRuntime.waitUntil(removeDuplicateCalendars(conn, own).catch(console.error))
  }
  const calendars = all.filter(
    (c: { id: string; selected?: boolean; hidden?: boolean }) =>
      c.id !== conn.calendar_id && !own.includes(c.id) && c.selected !== false && !c.hidden,
  )

  const events: CalEvent[] = []
  await Promise.all(
    calendars.map(async (c: { id: string; summary?: string; summaryOverride?: string; backgroundColor?: string }) => {
      const q = new URLSearchParams({ timeMin, timeMax, singleEvents: 'true', orderBy: 'startTime', maxResults: '500' })
      const res = await gapi(conn, 'GET', `/calendars/${encodeURIComponent(c.id)}/events?${q}`)
      if (!res.ok) return
      for (const e of (await res.json()).items ?? []) {
        if (e.status === 'cancelled') continue
        if (e.extendedProperties?.private?.taskId) continue // one of your tasks
        events.push({
          id: `${c.id}:${e.id}`,
          calendarId: c.id,
          calendar: c.summaryOverride ?? c.summary ?? 'Calendar',
          color: c.backgroundColor ?? '#64748b',
          title: e.summary ?? '(No title)',
          start: e.start?.dateTime ?? e.start?.date,
          end: e.end?.dateTime ?? e.end?.date,
          allDay: !!e.start?.date,
          location: e.location ?? '',
          link: e.htmlLink ?? '',
        })
      }
    }),
  )
  return { status: 'ok', events }
}
