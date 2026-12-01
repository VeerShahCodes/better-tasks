// Turns "Call dentist next fri 3pm !1 #deadlines" into a title plus a due
// date, time, repeat rule, priority, reminder, notes and group. Everything it
// understands is cut out of the title; anything it doesn't stays in the title.
// The full list of what it understands is in TYPING_TIPS at the bottom.
import { addDays, addMonths, addWeeks, addYears, endOfMonth, startOfToday, startOfWeek } from 'date-fns'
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
  /** Minutes before the due time to be reminded, or null. */
  reminder: number | null
  /** Text after "//" becomes the task's notes. */
  notes: string
  /** Short human labels for what was recognised, shown as chips under the input. */
  found: { kind: 'date' | 'time' | 'repeat' | 'priority' | 'group' | 'reminder' | 'notes'; label: string }[]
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
const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?'
const ORD = '(?:st|nd|rd|th)?'
const UNIT: Record<string, Recurrence['freq']> = { day: 'daily', week: 'weekly', month: 'monthly', year: 'yearly' }
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  other: 2, second: 2, third: 3, fourth: 4,
}
const num = (s: string) => NUM_WORDS[s.toLowerCase()] ?? parseInt(s, 10)
const NUM_RE = '(\\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)'
// Parts of the day, used for "tonight", "this evening", "every morning".
const PARTS: Record<string, [number, number]> = {
  morning: [9, 0], afternoon: [14, 0], evening: [18, 0], night: [20, 0], tonight: [20, 0], midnight: [23, 59], noon: [12, 0],
}

/** Next date (from today, inclusive or not) that falls on `weekday`. */
function nextWeekday(weekday: number, includeToday: boolean) {
  const today = startOfToday()
  let diff = (weekday - today.getDay() + 7) % 7
  if (diff === 0 && !includeToday) diff = 7
  return addDays(today, diff)
}

/** The next time the month has this day number ("the 15th"), today included. */
function nextDayOfMonth(day: number) {
  const today = startOfToday()
  for (let i = 0; i < 13; i++) {
    const m = addMonths(new Date(today.getFullYear(), today.getMonth(), 1), i)
    const d = new Date(m.getFullYear(), m.getMonth(), day)
    if (d.getMonth() === m.getMonth() && d >= today) return d
  }
  return null
}

const fmtTime = (h: number, m: number) => `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
const niceTime = (h: number, m: number) =>
  `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`
const minutesLabel = (m: number) =>
  m === 0 ? 'at the time' : m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? '' : 's'} before` : m % 60 === 0 ? `${m / 60}h before` : `${m} min before`

export function parseQuickAdd(input: string, groups: Group[]): Parsed {
  const out: Parsed = {
    title: '', dueDate: null, dueTime: null, endTime: null, explicitDate: false,
    recurrence: null, priority: 0, groupId: null, reminder: null, notes: '', found: [],
  }

  // Notes: everything after "//"
  // (a space before it, so links like https://… are left alone)
  const cut = input.search(/(^|\s)\/\//)
  if (cut >= 0) {
    const at = input.indexOf('//', cut)
    out.notes = input.slice(at + 2).trim()
    input = input.slice(0, at)
  }

  let text = ` ${input} `
  let date = null as Date | null
  let time = null as [number, number] | null
  let end = null as [number, number] | null
  const today = startOfToday()

  // Find a pattern, run `fn` on the match, and cut it out of the text.
  // If `fn` says no (returns false), later matches are tried.
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => boolean | void) => {
    for (const m of text.matchAll(new RegExp(re.source, re.flags.replace('g', '') + 'g'))) {
      if (m.index === undefined || fn(m) === false) continue
      text = text.slice(0, m.index) + ' ' + text.slice(m.index + m[0].length)
      return
    }
  }

  // Priority: !1 / !high (high), !2 / !med, !3 / !low, or !!! / !! / !
  take(/\s(!{1,3})(?=\s)/, (m) => {
    out.priority = m[1].length as Priority
  })
  take(/\s!(1|2|3|high|hi|medium|med|low|lo|urgent)(?=\s)/i, (m) => {
    const v = m[1].toLowerCase()
    out.priority = v === '1' || v.startsWith('hi') || v === 'urgent' ? 3 : v === '2' || v.startsWith('med') ? 2 : 1
  })
  if (out.priority) out.found.push({ kind: 'priority', label: ['', 'Low', 'Medium', 'High'][out.priority] + ' priority' })

  // Group: #name (matches the start of a group name, ignoring spaces)
  take(/\s#([\p{L}\p{N}_-]+)(?=\s)/iu, (m) => {
    const g = findGroup(m[1], groups)
    if (!g) return false
    out.groupId = g.id
    out.found.push({ kind: 'group', label: g.name })
  })

  // Reminder: "remind me 30m before", "remind 1h", "remind me", "r 10m"
  // ("Remind me to call mom" stays a title.)
  if (!/\sremind\s+me\s+to\s/i.test(text)) take(
    new RegExp(`\\s(?:remind(?:\\s+me)?|r)(?:\\s+${NUM_RE}\\s*(m|min|mins|minutes?|h|hr|hrs|hours?|d|days?|w|wk|weeks?))?(?:\\s+(?:before|early|earlier))?(?=\\s)(?!\\s*to\\b)`, 'i'),
    (m) => {
      if (m[0].trim().toLowerCase() === 'r') return false
      if (!m[1]) {
        out.reminder = 0
        return
      }
      const n = num(m[1])
      const u = m[2].toLowerCase()[0]
      out.reminder = n * (u === 'w' ? 10080 : u === 'd' ? 1440 : u === 'h' ? 60 : 1)
    },
  )

  // ---- Repeat rules ----
  const every = (r: Recurrence) => void (out.recurrence = r)
  take(/\s(every\s+weekday|weekdays|every\s+work\s*day)(?=\s)/i, () => every({ freq: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5] }))
  if (!out.recurrence) take(/\s(every\s+weekend|weekends)(?=\s)/i, () => every({ freq: 'weekly', interval: 1, weekdays: [0, 6] }))
  if (!out.recurrence) {
    // "every mon and thu", "every other monday", "every 2 weeks on fri"
    take(new RegExp(`\\severy\\s+(other\\s+|\\d+(?:st|nd|rd|th)?\\s+|second\\s+|third\\s+)?((?:(?:${DAY_RE})(?:\\s*,\\s*|\\s+and\\s+|\\s+)?)+)(?=\\s)`, 'i'), (m) => {
      const days = [...m[2].toLowerCase().matchAll(new RegExp(DAY_RE, 'g'))].map((d) => DAYS[d[0]])
      if (!days.length) return false
      const n = m[1] ? num(m[1].trim().replace(/(st|nd|rd|th)$/, '')) : 1
      every({ freq: 'weekly', interval: n || 1, weekdays: [...new Set(days)].sort() })
    })
  }
  if (!out.recurrence) {
    take(new RegExp(`\\severy\\s+(?:(other|second|third|\\d+)(?:st|nd|rd|th)?\\s+)?(day|week|month|year)s?(?:\\s+on\\s+(${DAY_RE}))?(?=\\s)`, 'i'), (m) => {
      const freq = UNIT[m[2].toLowerCase()]
      every({ freq, interval: m[1] ? num(m[1]) : 1, ...(m[3] && freq === 'weekly' ? { weekdays: [DAYS[m[3].toLowerCase()]] } : {}) })
    })
  }
  if (!out.recurrence) {
    // "every month on the 15th", "every 15th", "monthly on the 1st"
    take(new RegExp(`\\s(?:every\\s+month\\s+on\\s+(?:the\\s+)?|monthly\\s+on\\s+(?:the\\s+)?|every\\s+)(\\d{1,2})(?:st|nd|rd|th)(?:\\s+of\\s+the\\s+month)?(?=\\s)`, 'i'), (m) => {
      const d = Number(m[1])
      const first = d >= 1 && d <= 31 ? nextDayOfMonth(d) : null
      if (!first) return false
      every({ freq: 'monthly', interval: 1 })
      date = first
    })
  }
  if (!out.recurrence) {
    // "every morning", "every night" (daily, with a time)
    take(/\severy\s+(morning|afternoon|evening|night)(?=\s)/i, (m) => {
      every({ freq: 'daily', interval: 1 })
      time = PARTS[m[1].toLowerCase()]
    })
  }
  if (!out.recurrence) {
    take(/\s(daily|weekly|monthly|yearly|annually|biweekly|fortnightly|quarterly|every\s+quarter)(?=\s)/i, (m) => {
      const w = m[1].toLowerCase()
      if (w === 'biweekly' || w === 'fortnightly') every({ freq: 'weekly', interval: 2 })
      else if (w.includes('quarter')) every({ freq: 'monthly', interval: 3 })
      else every({ freq: w === 'annually' ? 'yearly' : (w as Recurrence['freq']), interval: 1 })
    })
  }

  // ---- Times ----
  // Ranges: 3-4pm, 3:30pm-5, 9am to 11am, 14:00-15:30, from 9 to 5
  take(/\s(?:from\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?\s*(?:-|–|to|until|till)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?(?=\s)/i, (m) => {
    const ap1 = m[3]?.toLowerCase()[0]
    const ap2 = m[6]?.toLowerCase()[0]
    const from = /^\s*from/i.test(m[0])
    if (!ap1 && !ap2 && !m[2] && !m[5] && !from) return false // "3-4" alone is too vague
    const to24 = (h: number, ap?: string) => (ap ? (h % 12) + (ap === 'p' ? 12 : 0) : h)
    let h2 = to24(Number(m[4]), ap2)
    let h1 = to24(Number(m[1]), ap1 ?? ap2)
    if (!ap1 && ap2 && h1 > h2) h1 -= 12 // "11-1pm" means 11am to 1pm
    if (!ap1 && !ap2) {
      if (h1 >= 1 && h1 <= 7) h1 += 12 // "from 3 to 5" means the afternoon
      if (h2 < h1) h2 += 12 // "from 9 to 5" means 9am to 5pm
    }
    const m1 = Number(m[2] || 0)
    const m2 = Number(m[5] || 0)
    if (h1 < 0 || h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59 || h2 * 60 + m2 <= h1 * 60 + m1) return false
    time = [h1, m1]
    end = [h2, m2]
  })
  // Single times: 3pm, 3:30pm, at 15:00, at 3, at 3:30, noon, midnight
  if (!time) {
    take(/\s(?:at\s+|@)?(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)(?=\s)/i, (m) => {
      let h = Number(m[1]) % 12
      if (m[3].toLowerCase().startsWith('p')) h += 12
      const min = Number(m[2] || 0)
      if (Number(m[1]) > 12 || min > 59) return false
      time = [h, min]
    })
  }
  if (!time) {
    take(/\s(at\s+|@)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/i, (m) => {
      let h = Number(m[2])
      // "at 3:30" almost always means the afternoon; "15:30" is already clear.
      if (h >= 1 && h <= 7 && m[2].length === 1) h += 12
      time = [h, Number(m[3])]
    })
  }
  if (!time) {
    take(/\s(?:at|@)\s*(\d{1,2})(?=\s)/i, (m) => {
      let h = Number(m[1])
      if (h > 23) return false
      if (h >= 1 && h <= 7) h += 12 // "at 3" almost always means 3pm
      time = [h, 0]
    })
  }
  if (!time) take(/\s(?:at\s+)?(noon|midday|midnight)(?=\s)/i, (m) => void (time = PARTS[m[1].toLowerCase() === 'midday' ? 'noon' : m[1].toLowerCase()]))

  // "in 2 hours", "in 30 min": today (or tomorrow), at that time from now
  if (!time) {
    take(new RegExp(`\\sin\\s+${NUM_RE}\\s*(h|hr|hrs|hours?|m|min|mins|minutes?)(?=\\s)`, 'i'), (m) => {
      const mins = num(m[1]) * (m[2].toLowerCase().startsWith('h') ? 60 : 1)
      if (!mins) return false
      const at = new Date(Date.now() + mins * 60_000)
      const rounded = Math.ceil((at.getHours() * 60 + at.getMinutes()) / 5) * 5
      date = startOfDay(at)
      time = [Math.floor(rounded / 60) % 24, rounded % 60]
    })
  }

  // ---- Dates ----
  const setDate = (d: Date) => void (date = d)
  if (!date) take(/\s(today|tod)(?=\s)/i, () => setDate(today))
  if (!date) {
    // "tonight", "this morning", "this evening"
    take(/\s(tonight|this\s+(morning|afternoon|evening))(?=\s)/i, (m) => {
      date = today
      if (!time) time = PARTS[(m[2] ?? 'tonight').toLowerCase()]
    })
  }
  if (!date) take(/\s(day\s+after\s+tomorrow|overmorrow)(?=\s)/i, () => setDate(addDays(today, 2)))
  if (!date) {
    take(/\s(tomorrow|tmrw|tmr|tmw)(?:\s+(morning|afternoon|evening|night))?(?=\s)/i, (m) => {
      date = addDays(today, 1)
      if (m[2] && !time) time = PARTS[m[2].toLowerCase()]
    })
  }
  if (!date) take(/\snext\s+weekend(?=\s)/i, () => setDate(addDays(nextWeekday(6, true), 7)))
  if (!date) take(/\s(?:this\s+)?weekend(?=\s)/i, () => setDate(nextWeekday(6, true)))
  if (!date) take(/\s(?:end\s+of\s+(?:the\s+)?week|eow)(?=\s)/i, () => setDate(nextWeekday(5, true)))
  if (!date) take(/\s(?:end\s+of\s+(?:the\s+)?month|eom)(?=\s)/i, () => setDate(startOfDay(endOfMonth(today))))
  if (!date) take(/\s(?:end\s+of\s+(?:the\s+)?year|eoy)(?=\s)/i, () => setDate(new Date(today.getFullYear(), 11, 31)))
  if (!date) take(/\snext\s+week(?=\s)/i, () => setDate(addWeeks(startOfWeek(today, { weekStartsOn: 1 }), 1)))
  if (!date) take(/\snext\s+month(?=\s)/i, () => setDate(addMonths(new Date(today.getFullYear(), today.getMonth(), 1), 1)))
  if (!date) take(/\snext\s+year(?=\s)/i, () => setDate(new Date(today.getFullYear() + 1, 0, 1)))
  if (!date) {
    // "in 3 days", "in a week", "in two months", "a week from now", "2 weeks from today"
    take(new RegExp(`\\s(?:in\\s+${NUM_RE}\\s+(day|week|month|year)s?|${NUM_RE}\\s+(day|week|month|year)s?\\s+from\\s+(?:now|today))(?=\\s)`, 'i'), (m) => {
      const n = num(m[1] ?? m[3])
      const u = (m[2] ?? m[4]).toLowerCase()
      date = u === 'day' ? addDays(today, n) : u === 'week' ? addWeeks(today, n) : u === 'month' ? addMonths(today, n) : addYears(today, n)
    })
  }
  if (!date) {
    take(new RegExp(`\\s(next\\s+|this\\s+|on\\s+)?(${DAY_RE})(?=\\s)`, 'i'), (m) => {
      // "SAT prep" is the exam, not Saturday.
      if (m[2].length <= 3 && m[2] === m[2].toUpperCase()) return false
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
    // "dec 8", "dec 8th 2027", "8 dec", "december 8th", "the 8th of december", "12/8", "12/8/27", "2026-12-08"
    const pick = (mon: number, day: number, year?: string) => {
      let y = year ? Number(year.length === 2 ? `20${year}` : year) : today.getFullYear()
      let d = new Date(y, mon, day)
      if (d.getMonth() !== mon || d.getDate() !== day) return false
      if (!year && d < today) d = new Date(++y, mon, day)
      date = d
    }
    take(/\s(\d{4})-(\d{2})-(\d{2})(?=\s)/, (m) => pick(Number(m[2]) - 1, Number(m[3]), m[1]))
    if (!date) {
      take(new RegExp(`\\s(?:on\\s+)?${MONTH_RE}\\s+(\\d{1,2})${ORD}(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i'), (m) =>
        pick(MONTHS.indexOf(m[1].toLowerCase().slice(0, 3)), Number(m[2]), m[3]),
      )
    }
    if (!date) {
      take(new RegExp(`\\s(?:on\\s+)?(?:the\\s+)?(\\d{1,2})${ORD}\\s+(?:of\\s+)?${MONTH_RE}(?:,?\\s+(\\d{4}))?(?=\\s)`, 'i'), (m) =>
        pick(MONTHS.indexOf(m[2].toLowerCase().slice(0, 3)), Number(m[1]), m[3]),
      )
    }
    if (!date) {
      take(/\s(?:on\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?(?=\s)/, (m) => {
        const mon = Number(m[1]) - 1
        if (mon < 0 || mon > 11) return false
        return pick(mon, Number(m[2]), m[3])
      })
    }
    // "on the 15th", "the 3rd": the next time the month has that day
    if (!date) {
      take(/\s(?:on\s+)?the\s+(\d{1,2})(st|nd|rd|th)(?=\s)/i, (m) => {
        const d = nextDayOfMonth(Number(m[1]))
        if (!d) return false
        date = d
      })
    }
  }

  // Length: "for 1h", "for 90 min", "for 2 hours", "for an hour", "for 1.5h"
  if (time && !end) {
    take(new RegExp(`\\sfor\\s+(\\d+(?:\\.\\d+)?|a|an|one|two|three|half\\s+an)\\s*(h|hr|hrs|hour|hours|m|min|mins|minutes)(?=\\s)`, 'i'), (m) => {
      const n = /half/i.test(m[1]) ? 0.5 : num(m[1]) || Number(m[1])
      const mins = Math.round(n * (m[2].toLowerCase().startsWith('h') ? 60 : 1))
      const [h, mm] = time as [number, number]
      const total = h * 60 + mm + mins
      if (!mins || total >= 24 * 60) return false
      end = [Math.floor(total / 60), total % 60]
    })
  }

  out.explicitDate = !!date

  // A repeat rule needs a first date.
  if (out.recurrence && !date) {
    const wd = out.recurrence.weekdays
    date = wd?.length ? wd.map((d) => nextWeekday(d, true)).sort((a, b) => a.getTime() - b.getTime())[0] : today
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
  if (out.recurrence) out.found.push({ kind: 'repeat', label: describeRepeat(out.recurrence) })
  if (out.reminder !== null) {
    // All-day tasks: a reminder means "the day before at 5 PM" (as in the task card).
    let label = `Remind ${minutesLabel(out.reminder)}`
    if (!out.dueTime) {
      const days = Math.max(1, Math.round(out.reminder / 1440))
      out.reminder = days >= 7 ? 10500 : days >= 2 ? 1860 : 420
      label = days >= 7 ? 'Remind week before' : days >= 2 ? 'Remind 2 days before' : 'Remind day before'
    }
    out.found.push({ kind: 'reminder', label })
  }
  if (out.notes) out.found.push({ kind: 'notes', label: 'Note' })

  out.title = text.replace(/\s+/g, ' ').trim()
  return out
}

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

/** The group whose name best matches what you typed after # (case and spaces ignored). */
export function findGroup(typed: string, groups: Group[]) {
  const key = typed.toLowerCase()
  const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
  return groups.find((g) => flat(g.name) === key) ?? groups.find((g) => flat(g.name).startsWith(key))
}

function describeRepeat(r: Recurrence) {
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[r.freq]
  if (r.weekdays?.length) {
    const wd = r.weekdays
    const names =
      wd.length === 5 && !wd.includes(0) && !wd.includes(6)
        ? 'weekday'
        : wd.length === 2 && wd.includes(0) && wd.includes(6)
          ? 'weekend'
          : wd.map((d) => DAY_NAMES[d]).join(', ')
    return r.interval === 2 ? `Every other ${names}` : r.interval > 2 ? `Every ${r.interval} weeks on ${names}` : `Every ${names}`
  }
  if (r.freq === 'monthly' && r.interval === 3) return 'Every quarter'
  return r.interval === 2 ? `Every other ${unit}` : r.interval > 1 ? `Every ${r.interval} ${unit}s` : `Every ${unit}`
}

function describeDate(d: Date) {
  const diff = Math.round((d.getTime() - startOfToday().getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff > 1 && diff < 7) return d.toLocaleDateString(undefined, { weekday: 'long' })
  return d.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}),
  })
}

/** Everything the add bar understands, shown in the help and the tips sheet. */
export const TYPING_TIPS: { title: string; items: [string, string][] }[] = [
  {
    title: 'Dates',
    items: [
      ['today · tomorrow · tonight', ''],
      ['fri · next fri · this weekend', 'the coming day, or next week’s'],
      ['dec 8 · 8 dec · 12/8 · dec 8 2027', 'any date'],
      ['the 15th', 'next time the month has a 15th'],
      ['in 3 days · in 2 weeks · a week from now', ''],
      ['end of week · end of month · eom', ''],
      ['next week · next month · next year', ''],
    ],
  },
  {
    title: 'Times',
    items: [
      ['3pm · 3:30pm · at 3 · 15:00 · noon', '“at 3” means 3 PM'],
      ['7am-5pm · fri 3-4pm · from 9 to 5', 'start and end time'],
      ['3pm for 1h · for 30 min · for an hour', 'sets the end time'],
      ['this morning · tomorrow evening', '9 AM · 2 PM · 6 PM · 8 PM'],
      ['in 2 hours · in 30 min', 'from now'],
    ],
  },
  {
    title: 'Repeats',
    items: [
      ['daily · weekly · monthly · yearly', ''],
      ['every other day · every 3 weeks', ''],
      ['every mon and thu · every weekday', ''],
      ['every other monday · biweekly', 'every 2 weeks'],
      ['every weekend · quarterly', ''],
      ['every 15th · every month on the 1st', 'monthly on that day'],
      ['every morning · every night', 'daily, with a time'],
    ],
  },
  {
    title: 'Extras',
    items: [
      ['!1 · !2 · !3 · !!! · !high', 'priority'],
      ['#school', 'puts it in that list'],
      ['remind me · remind 30m · remind 1h before', 'reminder (needs Google Calendar)'],
      ['// bring the receipt', 'everything after // becomes a note'],
    ],
  },
]
