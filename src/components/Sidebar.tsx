import { useRef, useState } from 'react'
import { byOrder, useStore } from '../lib/store'
import { todayStr } from '../lib/dates'
import { GripButton, Icon, SortableList } from './ui'
import { AccountPanel } from './Account'

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const groups = useStore((s) => s.groups)
  const tasks = useStore((s) => s.tasks)
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const addGroup = useStore((s) => s.addGroup)
  const reorderGroups = useStore((s) => s.reorderGroups)
  const [adding, setAdding] = useState(false)

  const today = todayStr()
  const open = tasks.filter((t) => !t.parentId && !t.completed)
  const todayCount = open.filter((t) => t.dueDate && t.dueDate <= today).length
  const sorted = [...groups].sort(byOrder)

  function go(v: Parameters<typeof setView>[0]) {
    setView(v)
    onNavigate?.()
  }

  const item = (active: boolean) =>
    `flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-left ${
      active ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-700 hover:bg-slate-100'
    }`

  return (
    <nav className="flex h-full flex-col overflow-y-auto p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="mb-4 flex items-center gap-2 px-3 py-2">
        <img src="/icon.svg" alt="" className="size-7" />
        <span className="text-lg font-bold">Better Tasks</span>
      </div>

      <button type="button" className={item(view.kind === 'today')} onClick={() => go({ kind: 'today' })}>
        <Icon name="sun" />
        <span className="flex-1">Today</span>
        {todayCount > 0 && <span className="text-sm text-slate-400">{todayCount}</span>}
      </button>

      <div className="mt-6 mb-1 flex items-center justify-between px-3">
        <span className="text-xs font-semibold tracking-wide text-slate-400 uppercase">Groups</span>
        <button
          type="button"
          onClick={() => setAdding(true)}
          className="grid size-7 place-items-center rounded-md text-slate-500 hover:bg-slate-100"
          aria-label="New group"
        >
          <Icon name="plus" className="size-4" />
        </button>
      </div>

      <SortableList items={sorted} onReorder={reorderGroups}>
        {(g, handle) => (
          <div className="flex items-center">
            <GripButton handle={handle} />
            <button
              type="button"
              className={`flex-1 ${item(view.kind === 'group' && view.id === g.id)}`}
              onClick={() => go({ kind: 'group', id: g.id })}
            >
              <Icon name="list" className="size-5 shrink-0" />
              <span className="flex-1 truncate">{g.name}</span>
              <span className="text-sm text-slate-400">{open.filter((t) => t.groupId === g.id).length || ''}</span>
            </button>
          </div>
        )}
      </SortableList>

      {adding && (
        <input
          autoFocus
          placeholder="Group name"
          className="mt-1 ml-7 rounded-lg bg-white px-3 py-2 ring-2 ring-blue-500 outline-none"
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

      <div className="mt-auto pt-6">
        <AccountPanel />
        <Backup />
      </div>
    </nav>
  )
}

/** Export / import a JSON backup (your data only lives on this device for now). */
function Backup() {
  const fileRef = useRef<HTMLInputElement>(null)

  function exportData() {
    const { groups, tasks } = useStore.getState()
    const blob = new Blob([JSON.stringify({ groups, tasks }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `tasks-backup-${todayStr()}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  async function importData(file: File) {
    try {
      const data = JSON.parse(await file.text())
      if (!Array.isArray(data.groups) || !Array.isArray(data.tasks)) throw new Error()
      if (confirm('Replace all current tasks with this backup?')) useStore.getState().importData(data)
    } catch {
      alert("That file doesn't look like a Better Tasks backup.")
    }
  }

  return (
    <div className="flex gap-2 px-3 text-xs text-slate-400">
      <button type="button" className="hover:text-slate-600" onClick={exportData}>
        Export backup
      </button>
      ·
      <button type="button" className="hover:text-slate-600" onClick={() => fileRef.current?.click()}>
        Import
      </button>
      <input
        ref={fileRef}
        type="file"
        accept="application/json"
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) importData(f)
          e.target.value = ''
        }}
      />
    </div>
  )
}
