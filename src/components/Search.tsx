// Search across every task (Ctrl+K or /), plus the keyboard shortcuts list.
import { useEffect, useMemo, useState } from 'react'
import { byOrder, groupColor, useStore } from '../lib/store'
import { formatDue } from '../lib/dates'
import { useUI } from '../lib/ui'
import type { Task, View } from '../lib/types'
import { Dialog, Icon, Kbd, type IconName } from './ui'
import { TYPING_TIPS } from '../lib/parse'

type Result =
  | { type: 'task'; task: Task }
  | { type: 'go'; label: string; icon: IconName; view: View; color?: string }
  | { type: 'action'; label: string; icon: IconName; run: () => void }

export function SearchDialog() {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const openTask = useStore((s) => s.openTask)
  const setView = useStore((s) => s.setView)
  const close = () => useUI.getState().set({ search: false })
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)

  const results = useMemo<Result[]>(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const sortedGroups = [...groups].sort(byOrder)
    const places: Result[] = [
      { type: 'go', label: 'Today', icon: 'sun', view: { kind: 'today' } },
      { type: 'go', label: 'Upcoming', icon: 'upcoming', view: { kind: 'upcoming' } },
      { type: 'go', label: 'Calendar', icon: 'calendar', view: { kind: 'calendar' } },
      { type: 'go', label: 'Completed', icon: 'done', view: { kind: 'completed' } },
      ...sortedGroups.map(
        (g, i): Result => ({ type: 'go', label: g.name, icon: 'list', view: { kind: 'group', id: g.id }, color: groupColor(g, i) }),
      ),
    ]
    const actions: Result[] = [
      { type: 'action', label: 'Import from Google Tasks', icon: 'undo', run: () => useUI.getState().set({ importer: true }) },
      { type: 'action', label: 'Keyboard shortcuts & tips', icon: 'keyboard', run: () => useUI.getState().set({ help: true }) },
    ]
    if (!words.length) return [...places.slice(0, 4 + Math.min(sortedGroups.length, 5)), ...actions]
    const match = (s: string) => words.every((w) => s.toLowerCase().includes(w))
    const found = tasks
      .filter((t) => !t.parentId && match(`${t.title} ${t.notes} ${tasks.filter((s) => s.parentId === t.id).map((s) => s.title).join(' ')}`))
      .sort((a, b) => Number(a.completed) - Number(b.completed) || (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
      .slice(0, 30)
      .map((task): Result => ({ type: 'task', task }))
    return [...places.filter((p) => p.type === 'go' && match(p.label)), ...actions.filter((a) => a.type === 'action' && match(a.label)), ...found]
  }, [q, tasks, groups])

  useEffect(() => setSel(0), [q])

  function choose(r: Result | undefined) {
    if (!r) return
    close()
    if (r.type === 'go') setView(r.view)
    else if (r.type === 'action') r.run()
    else openTask(r.task.id)
  }

  return (
    <Dialog onClose={close} wide>
      <div className="flex items-center gap-3 border-b border-line px-4">
        <Icon name="search" className="size-5 text-ink-3" />
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setSel((s) => Math.min(results.length - 1, s + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setSel((s) => Math.max(0, s - 1))
            } else if (e.key === 'Enter') {
              choose(results[sel])
            }
          }}
          placeholder="Search tasks, notes and groups…"
          className="min-w-0 flex-1 bg-transparent py-4 text-ink outline-none placeholder:text-ink-3"
        />
        <span className="hidden md:inline">
          <Kbd>Esc</Kbd>
        </span>
      </div>
      <div className="max-h-[55vh] overflow-y-auto p-2">
        {!results.length && <p className="px-3 py-8 text-center text-sm text-ink-3">No tasks match “{q}”.</p>}
        {!q && <div className="px-3 pt-1 pb-1.5 text-[11px] font-semibold tracking-wider text-ink-3 uppercase">Go to</div>}
        {results.map((r, i) => {
          const active = i === sel
          const base = `flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left ${active ? 'bg-accent-soft' : 'hover:bg-surface-2'}`
          if (r.type === 'go' || r.type === 'action') {
            return (
              <button key={`go-${r.label}-${i}`} type="button" className={base} onMouseEnter={() => setSel(i)} onClick={() => choose(r)}>
                {r.type === 'go' && r.color ? (
                  <span className="mx-1.5 size-2.5 rounded-full" style={{ background: r.color }} />
                ) : (
                  <Icon name={r.icon} className="size-[18px] text-ink-3" />
                )}
                <span className="flex-1 text-ink">{r.label}</span>
                <Icon name="arrow" className={`size-4 text-ink-3 ${active ? '' : 'opacity-0'}`} />
              </button>
            )
          }
          const t = r.task
          const g = groups.find((x) => x.id === t.groupId)
          return (
            <button key={t.id} type="button" className={base} onMouseEnter={() => setSel(i)} onClick={() => choose(r)}>
              <Icon name={t.completed ? 'done' : 'check'} className={`size-[18px] ${t.completed ? 'text-success' : 'text-ink-3'}`} />
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${t.completed ? 'text-ink-3 line-through' : 'text-ink'}`}>{t.title || 'Untitled'}</span>
                <span className="flex items-center gap-2 text-xs text-ink-3">
                  <span className="size-1.5 rounded-full" style={{ background: groupColor(g) }} />
                  {g?.name}
                  {t.dueDate && !t.completed && <span>· {formatDue(t.dueDate, t.dueTime).label}</span>}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </Dialog>
  )
}

const SHORTCUTS: [string[], string][] = [
  [['N'], 'New task (jump to the add bar)'],
  [['/'], 'Search'],
  [['Ctrl', 'K'], 'Search'],
  [['1'], 'Today'],
  [['2'], 'Upcoming'],
  [['3'], 'Calendar'],
  [['4'], 'Completed'],
  [['J', 'K'], 'Move down / up through tasks'],
  [['X'], 'Complete the highlighted task'],
  [['E'], 'Open it (or Enter)'],
  [['T'], 'Move it to today'],
  [['S'], 'Select it (Ctrl+click works too)'],
  [['Del'], 'Delete it'],
  [['Ctrl', 'Z'], 'Undo last complete / delete'],
  [['Esc'], 'Close the open panel'],
  [['?'], 'Show this list'],
]

export function HelpDialog() {
  const close = () => useUI.getState().set({ help: false })
  return (
    <Dialog onClose={close} wide>
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="text-lg font-semibold text-ink">Typing guide & shortcuts</h2>
        <button type="button" onClick={close} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2" aria-label="Close">
          <Icon name="x" />
        </button>
      </div>
      <div className="max-h-[75dvh] overflow-y-auto p-5">
        <p className="mb-4 text-sm text-ink-2">
          Type these anywhere in a new task and they're picked up automatically. Mix them freely:{' '}
          <code className="rounded-md bg-accent-soft px-1.5 py-0.5 text-[13px] text-accent-text">Essay dec 8 9am remind 1h #school !1</code>
        </p>
        <div className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          {TYPING_TIPS.map((sec) => (
            <section key={sec.title}>
              <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-ink-3 uppercase">{sec.title}</h3>
              <ul className="space-y-1.5 text-sm">
                {sec.items.map(([ex, meaning]) => (
                  <li key={ex} className="leading-snug">
                    <span className="font-medium text-ink">{ex}</span>
                    {meaning && <span className="text-ink-3"> — {meaning}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="mt-6 grid gap-x-8 gap-y-5 border-t border-line pt-5 md:grid-cols-2">
          <section className="hidden md:block">
            <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-ink-3 uppercase">Keyboard</h3>
            <ul className="space-y-2 text-sm">
              {SHORTCUTS.map(([keys, label]) => (
                <li key={label + keys.join()} className="flex items-center justify-between gap-3 text-ink-2">
                  {label}
                  <span className="flex gap-1">
                    {keys.map((k) => (
                      <Kbd key={k}>{k}</Kbd>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-ink-3 uppercase">Gestures</h3>
            <ul className="space-y-1.5 text-sm text-ink-2">
              <li>Swipe anywhere to slide between tabs. Flick for a quick hop; you can grab a page mid-slide.</li>
              <li>Tap a tab name at the top or bottom to glide straight to it.</li>
              <li>Swipe right on Today to open your lists.</li>
              <li>Drag a task card down to close it; swipe the lists panel left to close it.</li>
              <li>Press and hold a task to select several at once.</li>
              <li>Pull down at the top of a page to sync now.</li>
            </ul>
          </section>
        </div>
      </div>
    </Dialog>
  )
}
