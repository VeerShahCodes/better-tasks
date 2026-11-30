// The panel that opens when you tap a task. Changes save instantly.
import { useEffect, useState, type ReactNode } from 'react'
import { byOrder, effectiveProgress, subtasksOf, useStore } from '../lib/store'
import { WEEKDAY_LETTERS, describeRecurrence, todayStr } from '../lib/dates'
import type { Freq, Recurrence, Task } from '../lib/types'
import { Checkbox, Icon, ProgressBar } from './ui'

const input =
  'w-full rounded-lg bg-slate-100 px-3 py-2 outline-none focus:bg-white focus:ring-2 focus:ring-blue-500'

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

  if (!task) return null
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-slate-900/30" onClick={close} />
      {/* Bottom sheet on phones, side panel on bigger screens */}
      <div className="absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-2xl bg-white shadow-2xl md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-[440px] md:rounded-none">
        <EditorBody key={task.id} task={task} onClose={close} />
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold tracking-wide text-slate-400 uppercase">{label}</div>
      {children}
    </div>
  )
}

function EditorBody({ task, onClose }: { task: Task; onClose: () => void }) {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const updateTask = useStore((s) => s.updateTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const toggleComplete = useStore((s) => s.toggleComplete)
  const update = (patch: Partial<Task>) => updateTask(task.id, patch)

  const subs = subtasksOf(tasks, task.id)
  const progress = effectiveProgress(task, tasks)
  const usingAuto = task.autoProgress && subs.length > 0

  return (
    <>
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
        <select
          value={task.groupId}
          onChange={(e) => {
            // Move the task and its subtasks to another group.
            const groupId = e.target.value
            update({ groupId })
            subs.forEach((s) => updateTask(s.id, { groupId }))
          }}
          className="rounded-lg bg-slate-100 px-2 py-1.5 text-sm font-medium text-slate-700 outline-none"
          aria-label="Group"
        >
          {[...groups].sort(byOrder).map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onClose}
          className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="Close"
        >
          <Icon name="x" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-4 py-4">
        <div className="flex items-start gap-3">
          <div className="pt-2">
            <Checkbox checked={task.completed} onChange={() => toggleComplete(task.id)} />
          </div>
          <textarea
            value={task.title}
            onChange={(e) => update({ title: e.target.value.replace(/\n/g, ' ') })}
            placeholder="Task title"
            rows={1}
            className="field-sizing-content min-h-10 flex-1 resize-none bg-transparent py-1 text-xl font-semibold outline-none"
          />
        </div>

        <Field label="Notes">
          <textarea
            value={task.notes}
            onChange={(e) => update({ notes: e.target.value })}
            placeholder="Add notes"
            rows={3}
            className={`${input} field-sizing-content min-h-20 resize-none`}
          />
        </Field>

        <Field label="Due">
          <div className="flex gap-2">
            <input
              type="date"
              value={task.dueDate ?? ''}
              onChange={(e) => update({ dueDate: e.target.value || null, ...(e.target.value ? {} : { dueTime: null }) })}
              className={`${input} flex-1`}
            />
            <input
              type="time"
              value={task.dueTime ?? ''}
              disabled={!task.dueDate}
              onChange={(e) => update({ dueTime: e.target.value || null })}
              className={`${input} w-32 disabled:opacity-40`}
            />
          </div>
          {task.dueDate && (
            <button
              type="button"
              onClick={() => update({ dueDate: null, dueTime: null, recurrence: null })}
              className="mt-1.5 text-sm text-slate-400 hover:text-slate-600"
            >
              Clear date
            </button>
          )}
        </Field>

        <RepeatField task={task} update={update} />

        <Field label="Progress">
          <div className="flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={progress}
              disabled={usingAuto || task.completed}
              onChange={(e) => update({ progress: Number(e.target.value) })}
              className="flex-1 accent-blue-600 disabled:opacity-50"
              aria-label="Progress"
            />
            <span className="w-11 text-right font-medium tabular-nums">{progress}%</span>
          </div>
          <ProgressBar value={progress} className="mt-2" />
          {subs.length > 0 && (
            <label className="mt-3 flex items-center gap-2 text-sm text-slate-600">
              <input
                type="checkbox"
                checked={task.autoProgress}
                onChange={(e) => update({ autoProgress: e.target.checked })}
                className="size-4 accent-blue-600"
              />
              Calculate from subtasks
            </label>
          )}
        </Field>

        <Subtasks task={task} subs={subs} />
      </div>

      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => confirm('Delete this task?') && deleteTask(task.id)}
          className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-red-600 hover:bg-red-50"
        >
          <Icon name="trash" className="size-4" /> Delete
        </button>
        <button
          type="button"
          onClick={() => {
            toggleComplete(task.id)
            if (!task.completed && !task.recurrence) onClose()
          }}
          className="rounded-lg bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
        >
          {task.completed ? 'Mark not done' : 'Mark done'}
        </button>
      </div>
    </>
  )
}

// ---- Repeat ----
const PRESETS: { value: string; label: string }[] = [
  { value: 'none', label: 'Does not repeat' },
  { value: 'daily', label: 'Daily' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'yearly', label: 'Yearly' },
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
    <Field label="Repeat">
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
        <div className="mt-3 space-y-3 rounded-lg bg-slate-50 p-3">
          <div className="flex items-center gap-2 text-sm">
            Every
            <input
              type="number"
              min={1}
              max={99}
              value={r.interval}
              onChange={(e) => setRule({ ...r, interval: Math.max(1, Number(e.target.value) || 1) })}
              className="w-16 rounded-lg bg-white px-2 py-1.5 ring-1 ring-slate-200 outline-none focus:ring-2 focus:ring-blue-500"
            />
            <select
              value={r.freq}
              onChange={(e) => setRule({ ...r, freq: e.target.value as Freq })}
              className="rounded-lg bg-white px-2 py-1.5 ring-1 ring-slate-200 outline-none"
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
                    className={`size-9 rounded-full text-sm font-medium ${on ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
                  >
                    {letter}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
      {r && <p className="mt-1.5 text-sm text-slate-500">{describeRecurrence(r)}</p>}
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

  return (
    <Field label="Subtasks">
      <ul className="space-y-1">
        {subs.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <Checkbox small checked={s.completed} onChange={() => toggleComplete(s.id)} />
            <input
              value={s.title}
              onChange={(e) => updateTask(s.id, { title: e.target.value })}
              className={`min-w-0 flex-1 rounded-md px-2 py-1.5 outline-none focus:bg-slate-100 ${s.completed ? 'text-slate-400 line-through' : ''}`}
            />
            <button
              type="button"
              onClick={() => deleteTask(s.id)}
              className="grid size-8 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-red-600"
              aria-label="Delete subtask"
            >
              <Icon name="x" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-1 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (!title.trim()) return
          addTask({ groupId: task.groupId, parentId: task.id, title: title.trim() })
          setTitle('')
        }}
      >
        <Icon name="plus" className="size-[18px] text-slate-400" />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add subtask"
          enterKeyHint="done"
          className="min-w-0 flex-1 rounded-md px-2 py-1.5 outline-none placeholder:text-slate-400 focus:bg-slate-100"
        />
      </form>
    </Field>
  )
}
