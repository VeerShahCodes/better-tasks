// Your Google Calendar events, shown alongside your tasks (read-only).
// They're fetched through the "calendar" Edge Function and kept on the device,
// so they still show when you're offline.
import { useMemo } from 'react'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { addDays, format, parseISO } from 'date-fns'
import { supabase } from './sync'
import { toDateStr } from './dates'
import { useStore } from './store'

export interface CalEvent {
  id: string
  calendarId?: string
  calendar: string
  color: string
  title: string
  start: string // 'yyyy-mm-dd' for all-day, otherwise an ISO date-time
  end: string
  allDay: boolean
  location: string
  link: string
}

type Status = 'unknown' | 'ok' | 'off' | 'needs-permission' | 'error'

interface EventsState {
  events: CalEvent[]
  from: string // the date range we have, 'yyyy-mm-dd'
  to: string
  status: Status
  loadedAt: number
}

export const useEvents = create<EventsState>()(
  persist((): EventsState => ({ events: [], from: '', to: '', status: 'unknown', loadedAt: 0 }), {
    name: 'better-tasks-events',
  }),
)

let loading: Promise<void> | null = null

/** Fetch events for a range (defaults to 2 weeks back through 3 months ahead). */
export function loadEvents(from?: Date, to?: Date): Promise<void> {
  if (loading) return loading
  if (!useStore.getState().showEvents) return Promise.resolve()
  const start = from ?? addDays(new Date(), -14)
  const end = to ?? addDays(new Date(), 92)
  loading = (async () => {
    try {
      const { data, error } = await supabase.functions.invoke('calendar', {
        body: { action: 'events', timeMin: start.toISOString(), timeMax: end.toISOString() },
      })
      if (error) throw error
      if (data.status !== 'ok') {
        useEvents.setState({ status: data.status, events: [], loadedAt: Date.now() })
        return
      }
      useEvents.setState({
        events: data.events,
        from: toDateStr(start),
        to: toDateStr(end),
        status: 'ok',
        loadedAt: Date.now(),
      })
    } catch (e) {
      console.warn('Could not load calendar events', e)
      useEvents.setState({ status: useEvents.getState().events.length ? 'ok' : 'error' })
    } finally {
      loading = null
    }
  })()
  return loading
}

/** Make sure a month (or any range) is loaded, e.g. when you page the Calendar tab. */
export function ensureRange(from: Date, to: Date) {
  const s = useEvents.getState()
  if (s.status === 'off' || s.status === 'needs-permission') return
  if (!s.from || toDateStr(from) < s.from || toDateStr(to) > s.to) {
    const lo = s.from && s.from < toDateStr(from) ? parseISO(s.from) : from
    const hi = s.to && s.to > toDateStr(to) ? parseISO(s.to) : to
    loadEvents(lo, addDays(hi, 1))
  }
}

/** The local day(s) an event covers, as 'yyyy-mm-dd' strings. */
export function eventDays(e: CalEvent): string[] {
  if (e.allDay) {
    const days: string[] = []
    // All-day end dates are exclusive in Google Calendar.
    for (let d = parseISO(e.start); toDateStr(d) < e.end && days.length < 62; d = addDays(d, 1)) days.push(toDateStr(d))
    return days.length ? days : [e.start]
  }
  const s = new Date(e.start)
  const en = new Date(new Date(e.end).getTime() - 1)
  const days: string[] = []
  for (let d = new Date(s.getFullYear(), s.getMonth(), s.getDate()); d <= en && days.length < 62; d = addDays(d, 1)) {
    days.push(toDateStr(d))
  }
  return days.length ? days : [toDateStr(s)]
}

/** Events grouped by local day. */
export function eventsByDay(events: CalEvent[]) {
  const map = new Map<string, CalEvent[]>()
  for (const e of events) for (const d of eventDays(e)) map.set(d, [...(map.get(d) ?? []), e])
  for (const list of map.values()) list.sort(byStart)
  return map
}

export const byStart = (a: CalEvent, b: CalEvent) =>
  Number(b.allDay) - Number(a.allDay) || new Date(a.start).getTime() - new Date(b.start).getTime()

/** Minutes after midnight that an event starts on a given day (all-day = -1). */
export function startMinutes(e: CalEvent, day: string) {
  if (e.allDay) return -1
  const s = new Date(e.start)
  if (toDateStr(s) < day) return 0
  return s.getHours() * 60 + s.getMinutes()
}

/** "9:00 – 10:30 AM", "All day", or "Until 11:00 AM" for events running into this day. */
export function eventTime(e: CalEvent, day: string) {
  if (e.allDay) return 'All day'
  const s = new Date(e.start)
  const en = new Date(e.end)
  const startsToday = toDateStr(s) === day
  const endsToday = toDateStr(new Date(en.getTime() - 1)) === day
  if (!startsToday && !endsToday) return 'All day'
  if (!startsToday) return `Until ${format(en, 'h:mm a')}`
  if (!endsToday) return `From ${format(s, 'h:mm a')}`
  const same = format(s, 'a') === format(en, 'a')
  return `${format(s, same ? 'h:mm' : 'h:mm a')} – ${format(en, 'h:mm a')}`
}

const calKey = (e: CalEvent) => e.calendarId ?? e.calendar

/** The events to show, after your "show events" and per-calendar choices. */
export function useVisibleEvents(): CalEvent[] {
  const events = useEvents((s) => s.events)
  const show = useStore((s) => s.showEvents)
  const hidden = useStore((s) => s.hiddenCalendars)
  return useMemo(() => (show ? events.filter((e) => !hidden.includes(calKey(e))) : []), [events, show, hidden])
}

/** Your Google calendars that have events in the loaded range. */
export function useCalendars() {
  const events = useEvents((s) => s.events)
  return useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string }>()
    for (const e of events) if (!map.has(calKey(e))) map.set(calKey(e), { id: calKey(e), name: e.calendar, color: e.color })
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name))
  }, [events])
}
