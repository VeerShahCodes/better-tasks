import { useState } from 'react'
import { useStore } from '../lib/store'
import { formatDue } from '../lib/dates'
import { Icon } from './ui'

/** The "Add a task" bar pinned to the bottom of each list. */
export function QuickAdd({ groupId, defaultDue = '' }: { groupId: string; defaultDue?: string }) {
  const addTask = useStore((s) => s.addTask)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState(defaultDue)

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!title.trim()) return
    addTask({ groupId, title: title.trim(), dueDate: due || null })
    setTitle('')
    setDue(defaultDue)
  }

  return (
    <form
      onSubmit={submit}
      className="flex items-center gap-1 rounded-2xl bg-white p-1.5 pl-4 shadow-lg ring-1 ring-slate-200"
    >
      <input
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Add a task"
        enterKeyHint="done"
        className="min-w-0 flex-1 bg-transparent py-2 outline-none placeholder:text-slate-400"
      />

      {/* Date picker: a hidden native date input sits on top of the button */}
      <label
        className={`relative flex h-9 shrink-0 cursor-pointer items-center gap-1 rounded-xl px-2 text-sm ${
          due ? 'bg-blue-50 text-blue-700' : 'text-slate-400 hover:bg-slate-100'
        }`}
        title="Due date"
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
        className="grid size-9 shrink-0 place-items-center rounded-xl bg-blue-600 text-white disabled:bg-slate-200 disabled:text-slate-400"
        aria-label="Add task"
      >
        <Icon name="plus" />
      </button>
    </form>
  )
}
