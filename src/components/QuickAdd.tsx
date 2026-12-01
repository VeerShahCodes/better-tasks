// The "Add a task" bar pinned to the bottom of each list. Understands plain
// English: "Pay rent every month !1", "Call mom fri 3pm #daily".
import { useMemo, useState } from 'react'
import { byOrder, groupColor, useStore } from '../lib/store'
import { formatDue } from '../lib/dates'
import { parseQuickAdd } from '../lib/parse'
import { Icon, type IconName } from './ui'

const CHIP_ICON: Record<string, IconName> = {
  date: 'calendar',
  time: 'clock',
  repeat: 'repeat',
  priority: 'flag',
  group: 'list',
}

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
    })
    if (chosenGroup !== groupId && !pickGroup) {
      showToast(`Added to ${groups.find((g) => g.id === chosenGroup)?.name}`)
    }
    setTitle('')
    setDue('')
    setLiteral(false)
  }

  const chosen = groups.find((g) => g.id === chosenGroup)
  const chips = useParsed ? parsed.found.filter((f) => !(due && f.kind === 'date')) : []

  return (
    <form onSubmit={submit} className="rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
      <div className="flex items-center gap-1">
        <span className="grid size-9 shrink-0 place-items-center text-accent">
          <Icon name="plus" />
        </span>
        <input
          id="quick-add"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
          placeholder="Add a task"
          enterKeyHint="done"
          autoComplete="off"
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
          className="grid size-9 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink transition-opacity disabled:opacity-30"
          aria-label="Add task"
        >
          <Icon name="arrow" className="size-[18px]" />
        </button>
      </div>

      {(chips.length > 0 || pickGroup || (focused && !title) || (defaultDue && !due && !parsed.dueDate)) && (
        <div className="flex flex-wrap items-center gap-1.5 px-2 pt-1 pb-1 text-xs">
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
          {focused && !title && (
            <span className="px-1 text-ink-3">
              Try “Call mom fri 3pm”, “Pay rent every month !1” or “#deadlines report dec 4”
            </span>
          )}
        </div>
      )}
    </form>
  )
}
