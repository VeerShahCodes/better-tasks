// The "Add a task" bar pinned to the bottom of each list. Understands plain
// English: "Pay rent every month !1", "Call mom fri 3pm #daily", and more
// (see TYPING_TIPS in lib/parse.ts). While you type, tappable suggestions
// show what you could add next, and "#" suggests your lists.
import { useMemo, useRef, useState } from 'react'
import { addDays, format } from 'date-fns'
import { byOrder, groupColor, useStore } from '../lib/store'
import { formatDue } from '../lib/dates'
import { parseQuickAdd } from '../lib/parse'
import { useUI } from '../lib/ui'
import { Icon, type IconName } from './ui'

const CHIP_ICON: Record<string, IconName> = {
  date: 'calendar',
  time: 'clock',
  repeat: 'repeat',
  priority: 'flag',
  group: 'list',
  reminder: 'clock',
  notes: 'notes',
}

const flat = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function QuickAdd({
  groupId,
  defaultDue = '',
  pickGroup = false,
}: {
  groupId: string
  defaultDue?: string
  /** Show a group picker (for views that mix groups, like Today). */
  pickGroup?: boolean
}) {
  const addTask = useStore((s) => s.addTask)
  const groups = useStore((s) => s.groups)
  const showToast = useStore((s) => s.showToast)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('') // set by the date button; overrides typed dates
  const [target, setTarget] = useState(groupId)
  const [literal, setLiteral] = useState(false) // "don't interpret my text"
  const [focused, setFocused] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const parsed = useMemo(() => parseQuickAdd(title, groups), [title, groups])
  const useParsed = !literal && parsed.found.length > 0
  const sorted = [...groups].sort(byOrder)
  const chosenGroup = (useParsed && parsed.groupId) || target
  const finalDue = due || (useParsed ? parsed.dueDate : null) || defaultDue || null

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = (useParsed ? parsed.title : title).trim()
    if (!name) return
    addTask({
      groupId: chosenGroup,
      title: name,
      dueDate: finalDue,
      dueTime: useParsed ? parsed.dueTime : null,
      endTime: useParsed ? parsed.endTime : null,
      recurrence: useParsed ? parsed.recurrence : null,
      priority: useParsed ? parsed.priority : 0,
      reminder: useParsed ? parsed.reminder : null,
      notes: useParsed ? parsed.notes : '',
    })
    if (chosenGroup !== groupId && !pickGroup) {
      showToast(`Added to ${groups.find((g) => g.id === chosenGroup)?.name}`)
    }
    setTitle('')
    setDue('')
    setLiteral(false)
  }

  // ---- Suggestions you can tap to add ----
  const hash = title.match(/(?:^|\s)#([\p{L}\p{N}_-]*)$/u)
  const kinds = new Set(useParsed ? parsed.found.map((f) => f.kind) : [])
  let suggestions: { label: string; insert: string; icon?: IconName; color?: string; replace?: boolean }[] = []
  if (hash) {
    suggestions = sorted
      .filter((g) => flat(g.name).startsWith(hash[1].toLowerCase()))
      .map((g) => ({ label: g.name, insert: `#${flat(g.name)}`, color: groupColor(g), replace: true }))
  } else if (focused) {
    const later = addDays(new Date(), 2)
    if (!kinds.has('date') && !due) {
      suggestions.push(
        { label: 'Today', insert: 'today', icon: 'sun' },
        { label: 'Tomorrow', insert: 'tomorrow', icon: 'calendar' },
        { label: format(later, 'EEEE'), insert: format(later, 'EEE').toLowerCase(), icon: 'calendar' },
        { label: 'Next week', insert: 'next week', icon: 'upcoming' },
      )
    }
    if (!kinds.has('time')) {
      suggestions.push(
        { label: '9 AM', insert: '9am', icon: 'clock' },
        { label: '12 PM', insert: '12pm', icon: 'clock' },
        { label: '3 PM', insert: '3pm', icon: 'clock' },
        { label: '6 PM', insert: '6pm', icon: 'clock' },
      )
    } else if (!parsed.endTime) {
      suggestions.push({ label: 'For 1 hour', insert: 'for 1h', icon: 'clock' })
    }
    if (kinds.has('time') && !kinds.has('reminder')) suggestions.push({ label: 'Remind 30m before', insert: 'remind 30m', icon: 'clock' })
    if (!kinds.has('repeat')) {
      suggestions.push(
        { label: 'Every day', insert: 'every day', icon: 'repeat' },
        { label: 'Weekdays', insert: 'every weekday', icon: 'repeat' },
        { label: 'Every week', insert: 'every week', icon: 'repeat' },
      )
    }
    if (!kinds.has('priority')) suggestions.push({ label: 'High priority', insert: '!1', icon: 'flag' })
    if (!kinds.has('group') && groups.length > 1) suggestions.push({ label: 'List…', insert: '#', icon: 'list' })
    if (!kinds.has('notes')) suggestions.push({ label: 'Note…', insert: '//', icon: 'notes' })
  }

  function insert(s: (typeof suggestions)[number]) {
    clearTimeout(blurTimer.current)
    setLiteral(false)
    setTitle((t) => {
      const base = s.replace ? t.replace(/#[\p{L}\p{N}_-]*$/u, '') : t
      const glue = base && !/\s$/.test(base) ? ' ' : ''
      return `${base}${glue}${s.insert}${s.insert.endsWith('#') ? '' : ' '}`
    })
    input.current?.focus()
  }

  const chosen = groups.find((g) => g.id === chosenGroup)
  const chips = useParsed ? parsed.found.filter((f) => !(due && f.kind === 'date')) : []
  const showMeta = chips.length > 0 || pickGroup || (defaultDue && !due && !parsed.dueDate) || literal

  return (
    <form onSubmit={submit} className="overflow-hidden rounded-2xl border border-line bg-surface shadow-pop">
      {/* Suggestions: tap to add (kept open while you tap) */}
      {suggestions.length > 0 && (
        <div
          data-no-swipe
          className="no-scrollbar anim-fade flex gap-1.5 overflow-x-auto border-b border-line bg-surface-2/60 px-2 py-2"
          onPointerDown={(e) => e.preventDefault()}
        >
          {suggestions.map((s) => (
            <button
              key={s.label}
              type="button"
              onClick={() => insert(s)}
              className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[13px] font-medium text-ink-2 shadow-card active:scale-95"
            >
              {s.color ? (
                <span className="size-2 rounded-full" style={{ background: s.color }} />
              ) : (
                s.icon && <Icon name={s.icon} className="size-3.5 text-ink-3" />
              )}
              {s.label}
            </button>
          ))}
          {!hash && (
            <button
              type="button"
              onClick={() => useUI.getState().set({ help: true })}
              className="flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-accent-text"
            >
              All commands
            </button>
          )}
        </div>
      )}

      <div className="flex items-center gap-1 p-1.5">
        <span className="grid size-9 shrink-0 place-items-center text-accent">
          <Icon name="plus" />
        </span>
        <input
          ref={input}
          id="quick-add"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => {
            clearTimeout(blurTimer.current)
            setFocused(true)
          }}
          onBlur={() => {
            blurTimer.current = setTimeout(() => setFocused(false), 150)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') e.currentTarget.blur()
            // Tab or Enter picks the first list while typing "#sc"
            if (hash && suggestions.length && (e.key === 'Tab' || e.key === 'Enter')) {
              e.preventDefault()
              insert(suggestions[0])
            }
          }}
          placeholder="Add a task — try “dentist fri 3pm”"
          enterKeyHint="done"
          autoComplete="off"
          autoCapitalize="sentences"
          className="min-w-0 flex-1 bg-transparent py-2 text-ink outline-none placeholder:text-ink-3"
        />

        {/* Date picker: a hidden native date input sits on top of the button */}
        <label
          className={`relative flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2 text-sm ${
            due ? 'bg-accent-soft text-accent-text' : 'text-ink-3 hover:bg-surface-2'
          }`}
          title="Pick a date"
        >
          <Icon name="calendar" className="size-5" />
          {due && <span className="font-medium">{formatDue(due, null).label}</span>}
          <input
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            onClick={(e) => e.currentTarget.showPicker?.()}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Due date"
          />
        </label>

        <button
          type="submit"
          disabled={!title.trim()}
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink transition-all active:scale-90 disabled:opacity-30"
          aria-label="Add task"
        >
          <Icon name="arrow" className="size-[18px]" />
        </button>
      </div>

      {showMeta && (
        <div className="flex flex-wrap items-center gap-1.5 px-3 pb-2.5 text-xs">
          {pickGroup && !(useParsed && parsed.groupId) && (
            <label className="relative flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-ink-2">
              <span className="size-2 rounded-full" style={{ background: groupColor(chosen) }} />
              {chosen?.name}
              <Icon name="down" className="size-3" />
              <select
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="absolute inset-0 cursor-pointer opacity-0"
                aria-label="Group"
              >
                {sorted.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {defaultDue && !due && !(useParsed && parsed.dueDate) && (
            <span className="flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-1 text-ink-2">
              <Icon name="calendar" className="size-3" />
              {formatDue(defaultDue, null).label}
            </span>
          )}
          {chips.map((c, i) => (
            <span
              key={i}
              className="anim-fade flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 font-medium text-accent-text"
            >
              <Icon name={CHIP_ICON[c.kind]} className="size-3" />
              {c.label}
            </span>
          ))}
          {chips.length > 0 && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setLiteral(true)}
              className="rounded-full px-2 py-1 text-ink-3 hover:bg-surface-2 hover:text-ink-2"
              title="Keep my text exactly as typed"
            >
              Keep as text
            </button>
          )}
          {literal && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setLiteral(false)}
              className="rounded-full px-2 py-1 text-ink-3 hover:bg-surface-2"
            >
              Detect dates
            </button>
          )}
        </div>
      )}
    </form>
  )
}
