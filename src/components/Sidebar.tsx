import { useState } from 'react'
import { byOrder, groupColor, useStore, type Theme } from '../lib/store'
import { todayStr } from '../lib/dates'
import { useUI } from '../lib/ui'
import { ACCENTS, type View } from '../lib/types'
import { AccountPanel } from './Account'
import { GripButton, Icon, Kbd, SortableList, type IconName } from './ui'

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const groups = useStore((s) => s.groups)
  const tasks = useStore((s) => s.tasks)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const addGroup = useStore((s) => s.addGroup)
  const reorderGroups = useStore((s) => s.reorderGroups)
  const setUI = useUI((s) => s.set)
  const [adding, setAdding] = useState(false)

  const today = todayStr()
  const open = tasks.filter((t) => !t.parentId && !t.completed)
  const overdue = open.filter((t) => t.dueDate && t.dueDate < today).length
  const todayCount = open.filter((t) => t.dueDate && t.dueDate <= today).length
  const upcomingCount = open.filter((t) => t.dueDate && t.dueDate > today).length
  const sorted = [...groups].sort(byOrder)

  function go(v: View) {
    setView(v)
    onNavigate?.()
  }

  const item = (active: boolean) =>
    `flex min-w-0 items-center gap-3 rounded-xl px-3 py-2 text-left text-[15px] transition-colors ${
      active ? 'bg-accent-soft font-medium text-accent-text' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'
    }`

  const nav: { kind: View['kind']; label: string; icon: IconName; count?: number; alert?: boolean }[] = [
    { kind: 'today', label: 'Today', icon: 'sun', count: todayCount, alert: overdue > 0 },
    { kind: 'upcoming', label: 'Upcoming', icon: 'upcoming', count: upcomingCount },
    { kind: 'calendar', label: 'Calendar', icon: 'calendar' },
    { kind: 'completed', label: 'Completed', icon: 'done' },
  ]

  return (
    <nav className="flex h-full flex-col overflow-y-auto p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="mb-3 flex items-center gap-2.5 px-2 py-2">
        <img src="/icon.svg" alt="" className="size-8 rounded-[10px] shadow-card" />
        <span className="text-lg font-bold tracking-tight text-ink">Better Tasks</span>
      </div>

      <button
        type="button"
        onClick={() => {
          setUI({ search: true })
          onNavigate?.()
        }}
        className="mb-3 flex items-center gap-2.5 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm text-ink-3 hover:text-ink-2"
      >
        <Icon name="search" className="size-4" />
        <span className="flex-1 text-left">Search</span>
        <span className="hidden md:inline">
          <Kbd>Ctrl K</Kbd>
        </span>
      </button>

      {nav.map((n) => (
        <button key={n.kind} type="button" className={item(view.kind === n.kind)} onClick={() => go({ kind: n.kind } as View)}>
          <Icon name={n.icon} className="size-[19px] shrink-0" />
          <span className="flex-1">{n.label}</span>
          {!!n.count && (
            <span
              className={`min-w-6 rounded-full px-1.5 text-center text-xs font-medium ${
                n.alert ? 'bg-danger text-white' : 'text-ink-3'
              }`}
            >
              {n.count}
            </span>
          )}
        </button>
      ))}

      <div className="mt-6 mb-1 flex items-center justify-between px-3">
        <span className="text-[11px] font-semibold tracking-wider text-ink-3 uppercase">Groups</span>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="grid size-7 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink"
          aria-label="New group"
          title="New group"
        >
          <Icon name="plus" className="size-4" />
        </button>
      </div>

      <SortableList items={sorted} onReorder={reorderGroups}>
        {(g, handle) => {
          const i = sorted.indexOf(g)
          const n = open.filter((t) => t.groupId === g.id).length
          return (
            <div className="group flex items-center">
              {handle && <GripButton handle={handle} className="-mr-1 opacity-0 group-hover:opacity-100" />}
              <button
                type="button"
                className={`flex-1 ${item(view.kind === 'group' && view.id === g.id)}`}
                onClick={() => go({ kind: 'group', id: g.id })}
              >
                <span className="size-2.5 shrink-0 rounded-full" style={{ background: groupColor(g, i) }} />
                <span className="flex-1 truncate">{g.name}</span>
                <span className="text-xs text-ink-3">{n || ''}</span>
              </button>
            </div>
          )
        }}
      </SortableList>

      {adding && (
        <input
          autoFocus
          placeholder="Group name"
          className="mt-1 ml-6 rounded-xl border border-accent bg-surface px-3 py-2 text-ink outline-none"
          onBlur={(e) => {
            const name = e.target.value.trim()
            if (name) go({ kind: 'group', id: addGroup(name) })
            setAdding(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setAdding(false)
          }}
        />
      )}
      {!adding && (
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="mt-0.5 flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-ink-3 hover:bg-surface-2 hover:text-ink-2"
        >
          <Icon name="plus" className="size-4" />
          New group
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          setUI({ importer: true })
          onNavigate?.()
        }}
        className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-ink-3 hover:bg-surface-2 hover:text-ink-2"
      >
        <Icon name="undo" className="size-4" />
        Import from Google Tasks
      </button>

      <div className="mt-auto space-y-2 pt-6">
        <AccountPanel />
        <div className="flex items-center gap-1 px-1">
          <ThemeSwitch />
          <AccentPicker />
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => setUI({ help: true })}
            className="hidden size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink md:grid"
            title="Keyboard shortcuts (?)"
            aria-label="Keyboard shortcuts"
          >
            <Icon name="keyboard" className="size-[18px]" />
          </button>
          <Backup />
        </div>
      </div>
    </nav>
  )
}

function ThemeSwitch() {
  const theme = useStore((s) => s.theme)
  const setTheme = useStore((s) => s.setTheme)
  const options: { value: Theme; icon: IconName; label: string }[] = [
    { value: 'light', icon: 'sun', label: 'Light' },
    { value: 'system', icon: 'monitor', label: 'Match device' },
    { value: 'dark', icon: 'moon', label: 'Dark' },
  ]
  return (
    <div className="flex rounded-lg bg-surface-2 p-0.5" role="radiogroup" aria-label="Theme">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={theme === o.value}
          title={o.label}
          onClick={() => setTheme(o.value)}
          className={`grid size-7 place-items-center rounded-md transition-colors ${
            theme === o.value ? 'bg-surface text-ink shadow-card' : 'text-ink-3 hover:text-ink-2'
          }`}
        >
          <Icon name={o.icon} className="size-4" />
        </button>
      ))}
    </div>
  )
}

/** Pick the app's main colour. */
function AccentPicker() {
  const accent = useStore((s) => s.accent)
  const setAccent = useStore((s) => s.setAccent)
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="grid size-8 place-items-center rounded-lg hover:bg-surface-2"
        title="Accent colour"
        aria-label="Accent colour"
      >
        <span className="size-4 rounded-full ring-2 ring-surface-3" style={{ background: accent }} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="anim-fade absolute bottom-full left-0 z-30 mb-2 grid w-44 grid-cols-4 gap-2 rounded-xl border border-line bg-surface p-3 shadow-pop">
            {ACCENTS.map((a) => (
              <button
                key={a.color}
                type="button"
                title={a.name}
                aria-label={a.name}
                onClick={() => {
                  setAccent(a.color)
                  setOpen(false)
                }}
                className={`size-7 rounded-full transition-transform hover:scale-110 ${
                  accent === a.color ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''
                }`}
                style={{ background: a.color }}
              />
            ))}
          </div>
        </>
      )}
    </div>
  )
}

/** Export / import a JSON backup. */
function Backup() {

  function exportData() {
    const { groups, tasks } = useStore.getState()
    const blob = new Blob([JSON.stringify({ groups, tasks }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `tasks-backup-${todayStr()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="flex gap-2 text-xs text-ink-3">
      <button type="button" className="hover:text-ink-2" onClick={exportData}>
        Export
      </button>
      ·
      <button type="button" className="hover:text-ink-2" onClick={() => useUI.getState().set({ importer: true })}>
        Import
      </button>
    </div>
  )
}
