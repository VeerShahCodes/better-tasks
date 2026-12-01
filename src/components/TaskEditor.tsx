// The panel that opens when you tap a task. Changes save instantly.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, nextMonday } from 'date-fns'
import { byOrder, effectiveProgress, groupColor, subtasksOf, useStore } from '../lib/store'
import { WEEKDAY_LETTERS, describeRecurrence, formatDue, toDateStr, todayStr } from '../lib/dates'
import { PRIORITY_COLORS, PRIORITY_LABELS, type Freq, type Priority, type Recurrence, type Task } from '../lib/types'
import { Checkbox, Icon, ProgressBar } from './ui'
import { parseQuickAdd } from '../lib/parse'

const input =
  'w-full rounded-xl border border-transparent bg-surface-2 px-3 py-2 text-ink outline-none placeholder:text-ink-3 focus:border-accent focus:bg-surface'

export function TaskEditor() {
  const id = useStore((s) => s.editingId)
  const task = useStore((s) => s.tasks.find((t) => t.id === id))
  const openTask = useStore((s) => s.openTask)
  const close = () => openTask(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // Drag the card down (phone) or to the right (bigger screens) to close it.
  const sheet = useRef<HTMLDivElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const g = useRef<{
    x: number
    y: number
    d: number
    mode: '' | 'drag' | 'none'
    canDrag: boolean
    last: number
    lastT: number
    v: number
  } | null>(null)
  const side = () => window.innerWidth >= 768
  const place = (d: number, animate: boolean) => {
    const el = sheet.current
    if (!el) return
    el.style.transition = animate ? 'transform .22s ease-out' : 'none'
    el.style.transform = d ? (side() ? `translateX(${d}px)` : `translateY(${d}px)`) : ''
    if (shade.current) {
      const size = side() ? el.clientWidth : el.clientHeight
      shade.current.style.transition = animate ? 'opacity .22s' : 'none'
      shade.current.style.opacity = String(Math.max(0, 1 - d / (size || 400)))
    }
  }

  if (!task) return null
  return (
    <div className="fixed inset-0 z-50">
      <div ref={shade} className="anim-fade absolute inset-0 bg-overlay" onClick={close} />
      {/* Bottom sheet on phones, side panel on bigger screens */}
      <div
        ref={sheet}
        onTouchStart={(e) => {
          const t = e.target as HTMLElement
          if (t.closest('input,textarea,select')) return
          const body = sheet.current?.querySelector<HTMLElement>('[data-sheet-body]')
          const inBody = !!body?.contains(t)
          const y = e.touches[0].clientY
          g.current = {
            x: e.touches[0].clientX,
            y,
            d: 0,
            mode: '',
            // In the scrolling part, only drag down when it's already scrolled to the top.
            canDrag: side() || !inBody || (body?.scrollTop ?? 0) <= 0,
            last: side() ? e.touches[0].clientX : y,
            lastT: e.timeStamp,
            v: 0,
          }
        }}
        onTouchMove={(e) => {
          const s = g.current
          if (!s) return
          const dx = e.touches[0].clientX - s.x
          const dy = e.touches[0].clientY - s.y
          const along = side() ? dx : dy
          const across = side() ? dy : dx
          if (!s.mode) {
            if (s.canDrag && along > 8 && along > Math.abs(across)) s.mode = 'drag'
            else if (Math.abs(dx) > 8 || Math.abs(dy) > 8) s.mode = 'none'
          }
          if (s.mode === 'drag') {
            s.d = Math.max(0, along)
            place(s.d, false)
            const pos = side() ? e.touches[0].clientX : e.touches[0].clientY
            const dt = e.timeStamp - s.lastT
            if (dt > 0) s.v = (pos - s.last) / dt
            s.last = pos
            s.lastT = e.timeStamp
          }
        }}
        onTouchEnd={() => {
          const s = g.current
          g.current = null
          if (!s || s.mode !== 'drag') return
          const el = sheet.current
          const size = (side() ? el?.clientWidth : el?.clientHeight) ?? 400
          if (s.d > Math.min(140, size * 0.3) || s.v > 0.5) {
            place(size, true)
            setTimeout(close, 200)
          } else place(0, true)
        }}
        className="anim-sheet absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-3xl border-t border-line bg-surface shadow-pop md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[460px] md:rounded-none md:border-t-0 md:border-l"
      >
        <div className="flex shrink-0 justify-center pt-2 pb-1 md:hidden">
          <div className="h-1.5 w-10 rounded-full bg-surface-3" />
        </div>
        <EditorBody key={task.id} task={task} onClose={close} />
      </div>
    </div>
  )
}

function Field({ label, icon, children }: { label: string; icon?: Parameters<typeof Icon>[0]['name']; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-ink-3 uppercase">
        {icon && <Icon name={icon} className="size-3.5" />}
        {label}
      </div>
      {children}
    </div>
  )
}

function Chip({ active, onClick, children }: { active?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
        active ? 'border-accent bg-accent-soft font-medium text-accent-text' : 'border-line text-ink-2 hover:bg-surface-2'
      }`}
    >
      {children}
    </button>
  )
}

function EditorBody({ task, onClose }: { task: Task; onClose: () => void }) {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const updateTask = useStore((s) => s.updateTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const duplicateTask = useStore((s) => s.duplicateTask)
  const toggleComplete = useStore((s) => s.toggleComplete)
  const openTask = useStore((s) => s.openTask)
  const update = (patch: Partial<Task>) => updateTask(task.id, patch)

  const subs = subtasksOf(tasks, task.id)
  const progress = effectiveProgress(task, tasks)
  const usingAuto = task.autoProgress && subs.length > 0
  const sortedGroups = [...groups].sort(byOrder)
  const group = groups.find((g) => g.id === task.groupId)
  const priority = (task.priority ?? 0) as Priority

  const today = todayStr()
  const tomorrow = toDateStr(addDays(new Date(), 1))
  const monday = toDateStr(nextMonday(new Date()))
  const setDate = (d: string | null) =>
    update({ dueDate: d, ...(d ? {} : { dueTime: null, endTime: null, recurrence: null, reminder: null }) })

  return (
    <>
      <div className="flex items-center gap-2 px-4 pt-3 pb-2 md:pt-4">
        <label className="relative flex items-center gap-2 rounded-full bg-surface-2 py-1.5 pr-3 pl-2.5 text-sm font-medium text-ink-2 hover:bg-surface-3">
          <span className="size-2.5 rounded-full" style={{ background: groupColor(group) }} />
          {group?.name}
          <Icon name="down" className="size-3.5" />
          <select
            value={task.groupId}
            onChange={(e) => {
              // Move the task and its subtasks to another group.
              const groupId = e.target.value
              update({ groupId })
              subs.forEach((s) => updateTask(s.id, { groupId }))
            }}
            className="absolute inset-0 cursor-pointer opacity-0"
            aria-label="Group"
          >
            {sortedGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => {
            const copy = duplicateTask(task.id)
            if (copy) openTask(copy)
          }}
          className="grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
          aria-label="Duplicate"
          title="Duplicate"
        >
          <Icon name="copy" className="size-[18px]" />
        </button>
        <button
          type="button"
          onClick={() => deleteTask(task.id)}
          className="grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-danger-soft hover:text-danger"
          aria-label="Delete"
          title="Delete"
        >
          <Icon name="trash" className="size-[18px]" />
        </button>
        <button
          type="button"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
          aria-label="Close"
        >
          <Icon name="x" />
        </button>
      </div>

      <div data-sheet-body className="flex-1 space-y-6 overflow-y-auto overscroll-contain px-5 pt-2 pb-6">
        <div className="flex items-start gap-3">
          <div className="pt-1.5">
            <Checkbox checked={task.completed} onChange={() => toggleComplete(task.id)} priority={priority} />
          </div>
          <textarea
            value={task.title}
            onChange={(e) => update({ title: e.target.value.replace(/\n/g, ' ') })}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
            placeholder="Task title"
            rows={1}
            className="field-sizing-content min-h-9 flex-1 resize-none bg-transparent text-xl leading-snug font-semibold text-ink outline-none placeholder:text-ink-3"
          />
        </div>

        <textarea
          value={task.notes}
          onChange={(e) => update({ notes: e.target.value })}
          placeholder="Add notes…"
          rows={2}
          className={`${input} field-sizing-content min-h-16 resize-none`}
        />
        <NoteLinks notes={task.notes} />

        <Field label="Due" icon="calendar">
          <div className="mb-2.5 flex flex-wrap gap-1.5">
            <Chip active={task.dueDate === today} onClick={() => setDate(today)}>
              Today
            </Chip>
            <Chip active={task.dueDate === tomorrow} onClick={() => setDate(tomorrow)}>
              Tomorrow
            </Chip>
            <Chip active={task.dueDate === monday} onClick={() => setDate(monday)}>
              Next Monday
            </Chip>
            {task.dueDate && <Chip onClick={() => setDate(null)}>No date</Chip>}
          </div>
          <div className="flex gap-2">
            <input
              type="date"
              value={task.dueDate ?? ''}
              onChange={(e) => setDate(e.target.value || null)}
              className={`${input} flex-1`}
            />
            <input
              type="time"
              value={task.dueTime ?? ''}
              disabled={!task.dueDate}
              onChange={(e) => update({ dueTime: e.target.value || null, ...(e.target.value ? {} : { endTime: null }) })}
              className={`${input} w-32 disabled:opacity-40`}
              aria-label="Start time"
            />
          </div>
          <TypeTime task={task} update={update} />
          {task.dueTime && <EndTimePicker task={task} update={update} />}
          {task.dueDate && (
            <p className="mt-1.5 text-sm text-ink-3">
              {formatDue(task.dueDate, task.dueTime, task.endTime).label}
              {task.dueTime && (
                <button type="button" onClick={() => update({ dueTime: null, endTime: null })} className="ml-2 hover:text-ink-2">
                  · remove time
                </button>
              )}
            </p>
          )}
          {task.dueDate && <ReminderPicker task={task} update={update} />}
        </Field>

        <Field label="Priority" icon="flag">
          <div className="grid grid-cols-4 gap-1.5 rounded-xl bg-surface-2 p-1">
            {([0, 1, 2, 3] as Priority[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => update({ priority: p })}
                className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-sm transition-colors ${
                  priority === p ? 'bg-surface font-medium text-ink shadow-card' : 'text-ink-2 hover:text-ink'
                }`}
              >
                {p > 0 && <span className="size-2 rounded-full" style={{ background: PRIORITY_COLORS[p] }} />}
                {PRIORITY_LABELS[p]}
              </button>
            ))}
          </div>
        </Field>

        <RepeatField task={task} update={update} />

        <Field label="Progress" icon="sparkle">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              disabled={usingAuto || task.completed}
              onChange={(e) => update({ progress: Number(e.target.value) })}
              className="flex-1 accent-[var(--accent)] disabled:opacity-50"
              aria-label="Progress"
            />
            <span className="w-11 text-right font-semibold text-ink tabular-nums">{progress}%</span>
          </div>
          <ProgressBar value={progress} className="mt-2" />
          {subs.length > 0 && (
            <label className="mt-3 flex items-center gap-2 text-sm text-ink-2">
              <input
                type="checkbox"
                checked={task.autoProgress}
                onChange={(e) => update({ autoProgress: e.target.checked })}
                className="size-4 accent-[var(--accent)]"
              />
              Calculate from subtasks
            </label>
          )}
        </Field>

        <Subtasks task={task} subs={subs} />

        <p className="text-xs text-ink-3">
          Created {new Date(task.createdAt).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
          {task.completedAt &&
            ` · Completed ${new Date(task.completedAt).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}
        </p>
      </div>

      <div className="border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => {
            toggleComplete(task.id)
            if (!task.completed && !task.recurrence) onClose()
          }}
          className={`flex w-full items-center justify-center gap-2 rounded-xl py-2.5 font-medium transition-colors ${
            task.completed ? 'bg-surface-2 text-ink hover:bg-surface-3' : 'bg-accent text-accent-ink hover:opacity-90'
          }`}
        >
          <Icon name={task.completed ? 'undo' : 'check'} className="size-[18px]" />
          {task.completed ? 'Mark not done' : task.recurrence ? 'Done · schedule next' : 'Mark done'}
        </button>
      </div>
    </>
  )
}

// ---- Repeat ----
const PRESETS: { value: string; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Every day' },
  { value: 'weekly', label: 'Every week' },
  { value: 'monthly', label: 'Every month' },
  { value: 'yearly', label: 'Every year' },
  { value: 'custom', label: 'Custom…' },
]

function RepeatField({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const r = task.recurrence
  const isCustom = !!r && (r.interval > 1 || !!r.weekdays?.length)
  const [custom, setCustom] = useState(isCustom)
  const selectValue = !r ? 'none' : custom ? 'custom' : r.freq

  function setRule(rule: Recurrence | null) {
    // A repeating task needs a start date, so default to today.
    update({ recurrence: rule, ...(rule && !task.dueDate ? { dueDate: todayStr() } : {}) })
  }

  return (
    <Field label="Repeat" icon="repeat">
      <select
        value={selectValue}
        onChange={(e) => {
          const v = e.target.value
          if (v === 'none') {
            setCustom(false)
            setRule(null)
          } else if (v === 'custom') {
            setCustom(true)
            setRule(r ?? { freq: 'weekly', interval: 1, weekdays: [new Date().getDay()] })
          } else {
            setCustom(false)
            setRule({ freq: v as Freq, interval: 1 })
          }
        }}
        className={input}
      >
        {PRESETS.map((p) => (
          <option key={p.value} value={p.value}>
            {p.label}
          </option>
        ))}
      </select>

      {r && custom && (
        <div className="mt-3 space-y-3 rounded-xl border border-line p-3">
          <div className="flex items-center gap-2 text-sm text-ink-2">
            Every
            <input
              type="number"
              min={1}
              max={99}
              value={r.interval}
              onChange={(e) => setRule({ ...r, interval: Math.max(1, Number(e.target.value) || 1) })}
              className={`${input} w-16 px-2 py-1.5`}
            />
            <select
              value={r.freq}
              onChange={(e) => setRule({ ...r, freq: e.target.value as Freq })}
              className={`${input} w-auto py-1.5`}
            >
              <option value="daily">day(s)</option>
              <option value="weekly">week(s)</option>
              <option value="monthly">month(s)</option>
              <option value="yearly">year(s)</option>
            </select>
          </div>
          {r.freq === 'weekly' && (
            <div className="flex gap-1.5">
              {WEEKDAY_LETTERS.map((letter, i) => {
                const on = r.weekdays?.includes(i)
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      const days = on ? (r.weekdays ?? []).filter((d) => d !== i) : [...(r.weekdays ?? []), i]
                      setRule({ ...r, weekdays: days })
                    }}
                    className={`size-9 rounded-full text-sm font-medium transition-colors ${
                      on ? 'bg-accent text-accent-ink' : 'bg-surface-2 text-ink-2 hover:bg-surface-3'
                    }`}
                  >
                    {letter}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      {r && <p className="mt-1.5 text-sm text-ink-3">{describeRecurrence(r)}</p>}
    </Field>
  )
}

// ---- Subtasks ----
function Subtasks({ task, subs }: { task: Task; subs: Task[] }) {
  const addTask = useStore((s) => s.addTask)
  const updateTask = useStore((s) => s.updateTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const toggleComplete = useStore((s) => s.toggleComplete)
  const [title, setTitle] = useState('')
  const done = subs.filter((s) => s.completed).length

  return (
    <Field label={subs.length ? `Subtasks · ${done}/${subs.length}` : 'Subtasks'} icon="subtasks">
      <ul className="space-y-0.5">
        {subs.map((s) => (
          <li key={s.id} className="group flex items-center gap-2 rounded-lg px-1 hover:bg-surface-2">
            <Checkbox small checked={s.completed} onChange={() => toggleComplete(s.id)} />
            <input
              value={s.title}
              onChange={(e) => updateTask(s.id, { title: e.target.value })}
              className={`min-w-0 flex-1 bg-transparent px-1 py-1.5 outline-none ${s.completed ? 'text-ink-3 line-through' : 'text-ink'}`}
            />
            <button
              type="button"
              onClick={() => deleteTask(s.id)}
              className="grid size-7 place-items-center rounded-md text-ink-3 opacity-60 group-hover:opacity-100 hover:text-danger"
              aria-label="Delete subtask"
            >
              <Icon name="x" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-1 flex items-center gap-2 px-1"
        onSubmit={(e) => {
          e.preventDefault()
          if (!title.trim()) return
          addTask({ groupId: task.groupId, parentId: task.id, title: title.trim() })
          setTitle('')
        }}
      >
        <Icon name="plus" className="size-[18px] text-ink-3" />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add subtask"
          enterKeyHint="done"
          className="min-w-0 flex-1 bg-transparent px-1 py-1.5 text-ink outline-none placeholder:text-ink-3"
        />
      </form>
    </Field>
  )
}

// ---- Reminder ----
const TIMED_REMINDERS: [number, string][] = [
  [0, 'At the due time'],
  [10, '10 minutes before'],
  [30, '30 minutes before'],
  [60, '1 hour before'],
  [1440, '1 day before'],
]
// All-day tasks start at midnight, so "before" counts back from then.
const ALLDAY_REMINDERS: [number, string][] = [
  [420, 'Day before at 5 PM'],
  [1860, '2 days before at 5 PM'],
  [10500, 'Week before at 5 PM'],
]

function ReminderPicker({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const value = task.reminder ?? null
  let options = task.dueTime ? TIMED_REMINDERS : ALLDAY_REMINDERS
  // A reminder typed in words ("remind 2h") that isn't one of the presets.
  if (task.dueTime && value !== null && !options.some(([m]) => m === value)) {
    const label = value % 1440 === 0 ? `${value / 1440} days before` : value % 60 === 0 ? `${value / 60} hours before` : `${value} minutes before`
    options = [...options, [value, label] as [number, string]].sort((a, b) => a[0] - b[0])
  }
  const valid = value === null || options.some(([m]) => m === value)
  return (
    <div className="mt-3 flex items-center gap-2">
      <Icon name="clock" className="size-4 shrink-0 text-ink-3" />
      <select
        value={valid && value !== null ? String(value) : ''}
        onChange={(e) => update({ reminder: e.target.value === '' ? null : Number(e.target.value) })}
        className={`${input} py-1.5 text-sm`}
        aria-label="Reminder"
      >
        <option value="">No reminder</option>
        {options.map(([m, label]) => (
          <option key={m} value={m}>
            Remind me: {label}
          </option>
        ))}
      </select>
    </div>
  )
}

// ---- Links in notes ----
function NoteLinks({ notes }: { notes: string }) {
  const urls = [...new Set(notes.match(/https?:\/\/[^\s)>\]]+/g) ?? [])].slice(0, 5)
  if (!urls.length) return null
  return (
    <div className="-mt-3 flex flex-wrap gap-1.5">
      {urls.map((u) => {
        let host = u
        try {
          host = new URL(u).hostname.replace(/^www\./, '')
        } catch {
          /* show the raw text */
        }
        return (
          <a
            key={u}
            href={u}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-1 rounded-full bg-accent-soft px-2.5 py-1 text-xs font-medium text-accent-text hover:opacity-80"
          >
            {host} ↗
          </a>
        )
      })}
    </div>
  )
}

// ---- End time (makes a task work like an event) ----
const addMinutes = (hhmm: string, mins: number) => {
  const [h, m] = hhmm.split(':').map(Number)
  const t = Math.min(23 * 60 + 59, h * 60 + m + mins)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

function EndTimePicker({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const start = task.dueTime!
  const end = task.endTime ?? ''
  const bad = !!end && end <= start
  return (
    <div className="mt-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm text-ink-3">Ends</span>
        {[
          [30, '30m'],
          [60, '1h'],
          [90, '1½h'],
          [120, '2h'],
        ].map(([mins, label]) => {
          const value = addMinutes(start, mins as number)
          return (
            <Chip key={label} active={end === value} onClick={() => update({ endTime: value })}>
              {label}
            </Chip>
          )
        })}
        <input
          type="time"
          value={end}
          onChange={(e) => update({ endTime: e.target.value || null })}
          className={`${input.replace('w-full ', '')} w-36 py-1.5 ${bad ? 'border-danger' : ''}`}
          aria-label="End time"
        />
        {end && (
          <button type="button" onClick={() => update({ endTime: null })} className="text-sm text-ink-3 hover:text-ink-2">
            Clear
          </button>
        )}
      </div>
      {bad && <p className="mt-1 text-xs text-danger">The end time is before the start time.</p>}
    </div>
  )
}

// ---- Type a time in words: "7am-5pm", "fri 3-4pm", "6pm for 1h", "tomorrow 9am" ----
function TypeTime({ task, update }: { task: Task; update: (p: Partial<Task>) => void }) {
  const [text, setText] = useState('')
  const [error, setError] = useState(false)
  const parsed = text.trim() ? parseQuickAdd(`x ${text}`, []) : null
  const preview =
    parsed && (parsed.dueTime || parsed.explicitDate)
      ? formatDue(
          parsed.explicitDate ? parsed.dueDate! : (task.dueDate ?? parsed.dueDate!),
          parsed.dueTime ?? task.dueTime,
          parsed.dueTime ? parsed.endTime : task.endTime,
        ).label
      : ''

  function apply() {
    if (!parsed || (!parsed.dueTime && !parsed.explicitDate)) {
      setError(!!text.trim())
      return
    }
    update({
      // Keep the task's day unless you typed one.
      dueDate: parsed.explicitDate ? parsed.dueDate : (task.dueDate ?? parsed.dueDate),
      ...(parsed.dueTime ? { dueTime: parsed.dueTime, endTime: parsed.endTime } : {}),
      ...(parsed.recurrence ? { recurrence: parsed.recurrence } : {}),
    })
    setText('')
    setError(false)
  }

  return (
    <div className="mt-2.5">
      <div className="flex gap-2">
        <input
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setError(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              apply()
            }
          }}
          placeholder="Or type it: 7am-5pm, fri 3-4pm, 6pm for 1h"
          enterKeyHint="done"
          className={`${input} flex-1 py-1.5 text-sm ${error ? 'border-danger' : ''}`}
          aria-label="Type a time"
        />
        {text.trim() && (
          <button
            type="button"
            onClick={apply}
            className="shrink-0 rounded-xl bg-accent px-3 text-sm font-medium text-accent-ink disabled:opacity-40"
            disabled={!preview}
          >
            Set
          </button>
        )}
      </div>
      {preview && <p className="mt-1 text-xs text-accent-text">→ {preview}</p>}
      {error && <p className="mt-1 text-xs text-danger">Couldn't read a time there. Try "7am-5pm" or "fri 3pm".</p>}
    </div>
  )
}
