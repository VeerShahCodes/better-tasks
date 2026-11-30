import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  differenceInCalendarDays,
  differenceInCalendarWeeks,
  format,
  parseISO,
  startOfToday,
} from 'date-fns'
import type { Recurrence } from './types'

export const toDateStr = (d: Date) => format(d, 'yyyy-MM-dd')
export const todayStr = () => toDateStr(new Date())

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const WEEKDAY_LETTERS = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

/** Move one step forward according to the repeat rule. */
function step(d: Date, r: Recurrence): Date {
  const n = Math.max(1, r.interval)
  switch (r.freq) {
    case 'daily':
      return addDays(d, n)
    case 'weekly':
      if (r.weekdays?.length) {
        // Find the next chosen weekday, only in weeks that match the interval.
        for (let i = 1; i <= 7 * n + 7; i++) {
          const c = addDays(d, i)
          if (r.weekdays.includes(c.getDay()) && differenceInCalendarWeeks(c, d) % n === 0) return c
        }
      }
      return addWeeks(d, n)
    case 'monthly':
      return addMonths(d, n)
    case 'yearly':
      return addYears(d, n)
  }
}

/** Next due date after completing a repeating task. Always lands after today. */
export function nextOccurrence(from: string, r: Recurrence): string {
  const today = startOfToday()
  let d = step(parseISO(from), r)
  while (d <= today) d = step(d, r)
  return toDateStr(d)
}

export type DueTone = 'overdue' | 'today' | 'normal'

/** Friendly label for a due date, e.g. "Today, 3:00 PM" or "Fri" or "Dec 4". */
export function formatDue(date: string, time: string | null): { label: string; tone: DueTone } {
  const d = parseISO(date)
  const now = new Date()
  const diff = differenceInCalendarDays(d, now)
  let label: string
  if (diff === 0) label = 'Today'
  else if (diff === 1) label = 'Tomorrow'
  else if (diff === -1) label = 'Yesterday'
  else if (diff > 1 && diff < 7) label = format(d, 'EEEE')
  else label = format(d, d.getFullYear() === now.getFullYear() ? 'MMM d' : 'MMM d, yyyy')
  if (time) label += ', ' + format(parseISO(`${date}T${time}`), 'h:mm a')
  return { label, tone: diff < 0 ? 'overdue' : diff === 0 ? 'today' : 'normal' }
}

/** "Every day", "Every 2 weeks on Mon, Wed", ... */
export function describeRecurrence(r: Recurrence): string {
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq]
  let s = r.interval > 1 ? `Every ${r.interval} ${unit}s` : `Every ${unit}`
  if (r.freq === 'weekly' && r.weekdays?.length) {
    s += ' on ' + [...r.weekdays].sort().map((i) => WEEKDAY_NAMES[i]).join(', ')
  }
  return s
}
