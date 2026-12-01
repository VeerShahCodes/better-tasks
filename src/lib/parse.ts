// Turns "Call dentist next fri 3pm !1 #deadlines" into a title plus a due
// date, time, repeat rule, priority and group. Everything it understands is
// cut out of the title; anything it doesn't understand stays in the title.
import { addDays, addMonths, addWeeks, startOfToday, startOfWeek } from 'date-fns'
import { toDateStr } from './dates'
import type { Group, Priority, Recurrence } from './types'

export interface Parsed {
  title: string
  dueDate: string | null
  dueTime: string | null
  endTime: string | null
  /** True when a day was actually typed (not just assumed from the time). */
  explicitDate: boolean
  recurrence: Recurrence | null
  priority: Priority
  groupId: string | null
  /** Short human labels for what was recognised, shown as chips under the input. */
  found: { kind: 'date' | 'time' | 'repeat' | 'priority' | 'group'; label: string }[]
}

const DAYS: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
}
const DAY_RE = 'sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:s|nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?'
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?'
const UNIT: Record<string, Recurrence['freq']> = { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

/** Next date (from today, inclusive or not) that falls on `weekday`. */
function nextWeekday(weekday: number, includeToday: boolean) {
  const today = startOfToday()
  let diff = (weekday - today.getDay() + 7) % 7
  if (diff === 0 && !includeToday) diff = 7
  return addDays(today, diff)
}

const fmtTime = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
const niceTime = (h: number, m: number) =>
  `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`

export function parseQuickAdd(input: string, groups: Group[]): Parsed {
  let text = ` ${input} `
  const out: Parsed = { title: '', dueDate: null, dueTime: null, endTime: null, explicitDate: false, recurrence: null, priority: 0, groupId: null, found: [] }
  let date = null as Date | null

  // Find a pattern, run `fn` on the match, and cut it out of the text.
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    const m = text.match(re)
    if (!m || m.index === undefined) return
    if (fn(m) === false) return
    text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)
  }

  // Priority: !1 / !high (high), !2 / !med, !3 / !low
  take(/\s!(1|2|3|high|hi|medium|med|low|lo)(?=\s)/i, (m) => {
    const v = m[1].toLowerCase()
    out.priority = v === '1' || v.startsWith('hi') ? 3 : v === '2' || v.startsWith('med') ? 2 : 1
    out.found.push({ kind: 'priority', label: ['', 'Low', 'Medium', 'High'][out.priority] + ' priority' })
  })

  // Group: #name (matches the start of a group name, ignoring spaces)
  take(/\s#([\p{L}\p{N}_-]+)(?=\s)/iu, (m) => {
    const key = m[1].toLowerCase()
    const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    const g = groups.find((g) => flat(g.name) === key) ?? groups.find((g) => flat(g.name).startsWith(key))
    if (!g) return false
    out.groupId = g.id
    out.found.push({ kind: 'group', label: g.name })
  })

  // Repeat rules
  take(/\s(every\s+weekday|weekdays)(?=\s)/i, () => {
    out.recurrence = { freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] }
  })
  take(new RegExp(`\\severy\\s+((?:(?:${DAY_RE})(?:\\s*,\\s*|\\s+and\\s+|\\s+)?)+)(?=\\s)`, 'i'), (m) => {
    const days = [...m[1].toLowerCase().matchAll(new RegExp(DAY_RE, 'g'))].map((d) => DAYS[d[0]])
    if (!days.length) return false
    out.recurrence = { freq: 'weekly', interval: 1, weekdays: [...new Set(days)].sort() }
  })
  take(/\severy\s+(other\s+|(\d+)\s+)?(day|week|month|year)s?(?=\s)/i, (m) => {
    out.recurrence = { freq: UNIT[m[3].toLowerCase()], interval: m[1]?.startsWith('other') ? 2 : Number(m[2] || 1) }
  })
  take(/\s(daily|weekly|monthly|yearly|annually)(?=\s)/i, (m) => {
    const w = m[1].toLowerCase()
    out.recurrence = { freq: w === 'annually' ? 'yearly' : (w as Recurrence['freq']), interval: 1 }
  })

  // Time ranges: 3-4pm, 3:30pm-5, 9am to 11am, 14:00-15:30
  let time = null as [number, number] | null
  let end = null as [number, number] | null
  take(/\s(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\s*(?:-|–|to|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?(?=\s)/i, (m) => {
    const ap1 = m[3]?.toLowerCase()[0]
    const ap2 = m[6]?.toLowerCase()[0]
    if (!ap1 && !ap2 && !m[2] && !m[5]) return false // "3-4" alone is too vague
    const to24 = (h: number, ap?: string) => (ap ? (h % 12) + (ap === 'p' ? 12 : 0) : h)
    let h2 = to24(Number(m[4]), ap2)
    let h1 = to24(Number(m[1]), ap1 ?? ap2)
    if (!ap1 && ap2 && h1 > h2) h1 -= 12 // "11-1pm" means 11am to 1pm
    if (!ap1 && !ap2 && h2 < h1) h2 += 12
    const m1 = Number(m[2] || 0)
    const m2 = Number(m[5] || 0)
    if (h1 < 0 || h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59 || h2 * 60 + m2 <= h1 * 60 + m1) return false
    time = [h1, m1]
    end = [h2, m2]
  })

  // Times: 3pm, 3:30pm, at 15:00, at 3, noon, tonight
  if (!time) take(/\s(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)(?=\s)/i, (m) => {
    let h = Number(m[1]) % 12
    if (m[3].toLowerCase().startsWith('p')) h += 12
    const min = Number(m[2] || 0)
    if (h > 23 || min > 59) return false
    time = [h, min]
  })
  if (!time) {
    take(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i, (m) => {
      time = [Number(m[1]), Number(m[2])]
    })
  }
  if (!time) {
    take(/\sat\s+(\d{1,2})(?=\s)/i, (m) => {
      let h = Number(m[1])
      if (h > 23) return false
      if (h >= 1 && h <= 7) h += 12 // "at 3" almost always means 3pm
      time = [h, 0]
    })
  }
  if (!time) take(/\s(?:at\s+)?noon(?=\s)/i, () => void (time = [12, 0]))

  // Length: "for 1h", "for 90 min", "for 2 hours"
  if (time && !end) {
    take(/\sfor\s+(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minutes)(?=\s)/i, (m) => {
      const mins = Math.round(Number(m[1]) * (m[2].toLowerCase().startsWith('h') ? 60 : 1))
      const [h, mm] = time as [number, number]
      const total = h * 60 + mm + mins
      if (!mins || total >= 24 * 60) return false
      end = [Math.floor(total / 60), total % 60]
    })
  }

  // Dates
  const today = startOfToday()
  take(/\s(today|tod)(?=\s)/i, () => void (date = today))
  if (!date) {
    take(/\stonight(?=\s)/i, () => {
      date = today
      if (!time) time = [20, 0]
    })
  }
  if (!date) take(/\s(tomorrow|tmrw|tmr|tom)(?=\s)/i, () => void (date = addDays(today, 1)))
  if (!date) take(/\s(?:this\s+)?weekend(?=\s)/i, () => void (date = nextWeekday(6, true)))
  if (!date) {
    take(/\snext\s+week(?=\s)/i, () => void (date = addWeeks(startOfWeek(today, { weekStartsOn: 1 }), 1)))
  }
  if (!date) take(/\snext\s+month(?=\s)/i, () => void (date = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), 1)))
  if (!date) {
    take(/\sin\s+(\d+|a|an|one|two|three)\s+(day|week|month)s?(?=\s)/i, (m) => {
      const words: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3 }
      const n = words[m[1].toLowerCase()] ?? Number(m[1])
      const u = m[2].toLowerCase()
      date = u === 'day' ? addDays(today, n) : u === 'week' ? addWeeks(today, n) : addMonths(today, n)
    })
  }
  if (!date) {
    take(new RegExp(`\\s(next\\s+|this\\s+|on\\s+)?(${DAY_RE})(?=\\s)`, 'i'), (m) => {
      const d = DAYS[m[2].toLowerCase()]
      if (m[1]?.trim().toLowerCase() === 'next') {
        // "next fri" = the Friday of next week
        const monday = addWeeks(startOfWeek(today, { weekStartsOn: 1 }), 1)
        date = addDays(monday, (d + 6) % 7)
      } else {
        date = nextWeekday(d, false)
      }
    })
  }
  if (!date) {
    // "dec 4", "4 dec", "december 4th"
    const pick = (mon: number, day: number) => {
      let d = new Date(today.getFullYear(), mon, day)
      if (d.getMonth() !== mon) return false
      if (d < today) d = new Date(today.getFullYear() + 1, mon, day)
      date = d
    }
    take(new RegExp(`\\s(?:on\\s+)?${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?=\\s)`, 'i'), (m) =>
      pick(MONTHS.indexOf(m[1].toLowerCase()), Number(m[2])),
    )
    if (!date) {
      take(new RegExp(`\\s(?:on\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}(?=\\s)`, 'i'), (m) =>
        pick(MONTHS.indexOf(m[2].toLowerCase()), Number(m[1])),
      )
    }
    // "12/4" (month/day)
    if (!date) {
      take(/\s(?:on\s+)?(\d{1,2})\/(\d{1,2})(?=\s)/, (m) => {
        const mon = Number(m[1]) - 1
        if (mon < 0 || mon > 11) return false
        return pick(mon, Number(m[2]))
      })
    }
  }

  out.explicitDate = !!date

  // A repeat rule needs a first date.
  if (out.recurrence && !date) {
    const wd = out.recurrence.weekdays
    date = wd?.length
      ? wd.map((d) => nextWeekday(d, true)).sort((a, b) => a.getTime() - b.getTime())[0]
      : today
  }
  // A time with no date means today, or tomorrow if that time has passed
  // (for a range like 7am-5pm: if the end has passed).
  if (time && !date) {
    const now = new Date()
    const [h, m] = (end ?? time) as [number, number]
    date = h * 60 + m > now.getHours() * 60 + now.getMinutes() ? today : addDays(today, 1)
  }

  if (date) {
    out.dueDate = toDateStr(date)
    out.found.unshift({ kind: 'date', label: describeDate(date) })
  }
  if (time) {
    const [h, m] = time as [number, number]
    out.dueTime = fmtTime(h, m)
    const e = end as [number, number] | null
    if (e) out.endTime = fmtTime(e[0], e[1])
    out.found.splice(date ? 1 : 0, 0, { kind: 'time', label: e ? `${niceTime(h, m)}–${niceTime(e[0], e[1])}` : niceTime(h, m) })
  }
  if (out.recurrence) {
    const r = out.recurrence
    const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq]
    let label = r.interval > 1 ? `Every ${r.interval} ${unit}s` : `Every ${unit}`
    if (r.weekdays?.length) {
      label =
        r.weekdays.length === 5 && !r.weekdays.includes(0) && !r.weekdays.includes(6)
          ? 'Every weekday'
          : `Every ${r.weekdays.map((d) => DAY_NAMES[d]).join(', ')}`
    }
    out.found.push({ kind: 'repeat', label })
  }

  out.title = text.replace(/\s+/g, ' ').trim()
  return out
}

function describeDate(d: Date) {
  const diff = Math.round((d.getTime() - startOfToday().getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff > 1 && diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}
