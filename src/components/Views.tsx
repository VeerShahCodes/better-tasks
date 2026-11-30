import { useState, type ReactNode } from 'react'
import { byOrder, useStore } from '../lib/store'
import { toDateStr, todayStr } from '../lib/dates'
import type { Task } from '../lib/types'
import { QuickAdd } from './QuickAdd'
import { TaskRow } from './TaskRow'
import { Icon, SortableList } from './ui'

/** Page layout: scrolling content with the quick-add bar stuck to the bottom. */
function Page({ header, children, quickAdd }: { header: ReactNode; children: ReactNode; quickAdd: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col px-4 pt-4 md:pt-8">
      {header}
      <div className="flex-1 pb-6">{children}</div>
      <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-slate-50 via-slate-50 to-transparent px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {quickAdd}
      </div>
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-12 text-center text-slate-400">{children}</p>
}

function Section({ title, tone, children }: { title: string; tone?: string; children: ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className={`mb-2 text-sm font-semibold ${tone ?? 'text-slate-500'}`}>{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  )
}

/** Collapsible list of completed tasks. */
function CompletedList({ tasks, onClear, showGroup }: { tasks: Task[]; onClear?: () => void; showGroup?: boolean }) {
  const [open, setOpen] = useState(false)
  if (!tasks.length) return null
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 text-sm font-semibold text-slate-500"
        >
          <Icon name="chevron" className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`} />
          Completed ({tasks.length})
        </button>
        {open && onClear && (
          <button
            type="button"
            onClick={() => confirm('Delete all completed tasks in this group?') && onClear()}
            className="text-sm text-slate-400 hover:text-red-600"
          >
            Delete all
          </button>
        )}
      </div>
      {open && (
        <div className="space-y-2">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} showGroup={showGroup} />
          ))}
        </div>
      )}
    </section>
  )
}

const byDue = (a: Task, b: Task) =>
  (a.dueDate ?? '').localeCompare(b.dueDate ?? '') || (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99')

// ---------------- Today ----------------
export function TodayView() {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const today = todayStr()

  const top = tasks.filter((t) => !t.parentId)
  const active = top.filter((t) => !t.completed && t.dueDate && t.dueDate <= today).sort(byDue)
  const overdue = active.filter((t) => t.dueDate! < today)
  const dueToday = active.filter((t) => t.dueDate === today)
  // completedAt is stored in UTC, so convert it to a local date before comparing.
  const doneToday = top.filter((t) => t.completed && t.completedAt && toDateStr(new Date(t.completedAt)) === today)
  const firstGroup = [...groups].sort(byOrder)[0]

  return (
    <Page
      header={
        <header className="mb-5">
          <h1 className="text-2xl font-bold">Today</h1>
          <p className="text-sm text-slate-500">
            {new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </p>
        </header>
      }
      quickAdd={
        firstGroup ? (
          <QuickAdd key="today" groupId={firstGroup.id} defaultDue={today} />
        ) : (
          <p className="text-center text-sm text-slate-500">Create a group first to add tasks.</p>
        )
      }
    >
      {overdue.length > 0 && (
        <Section title="Overdue" tone="text-red-600">
          {overdue.map((t) => (
            <TaskRow key={t.id} task={t} showGroup />
          ))}
        </Section>
      )}
      {dueToday.length > 0 && (
        <Section title="Due today">
          {dueToday.map((t) => (
            <TaskRow key={t.id} task={t} showGroup />
          ))}
        </Section>
      )}
      {!active.length && <Empty>Nothing due today. Enjoy! 🎉</Empty>}
      <CompletedList tasks={doneToday} showGroup />
    </Page>
  )
}

// ---------------- One group ----------------
export function GroupView({ groupId }: { groupId: string }) {
  const group = useStore((s) => s.groups.find((g) => g.id === groupId))
  const tasks = useStore((s) => s.tasks)
  const reorderTasks = useStore((s) => s.reorderTasks)
  const deleteCompleted = useStore((s) => s.deleteCompleted)
  if (!group) return null

  const top = tasks.filter((t) => t.groupId === groupId && !t.parentId)
  const open = top.filter((t) => !t.completed).sort(byOrder)
  const done = top.filter((t) => t.completed).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))

  return (
    <Page
      header={<GroupHeader groupId={groupId} />}
      quickAdd={<QuickAdd key={groupId} groupId={groupId} />}
    >
      {open.length ? (
        <div className="space-y-2">
          <SortableList items={open} onReorder={reorderTasks}>
            {(t, handle) => <TaskRow task={t} handle={handle} />}
          </SortableList>
        </div>
      ) : (
        <Empty>No tasks yet. Add one below.</Empty>
      )}
      <CompletedList tasks={done} onClear={() => deleteCompleted(groupId)} />
    </Page>
  )
}

function GroupHeader({ groupId }: { groupId: string }) {
  const group = useStore((s) => s.groups.find((g) => g.id === groupId))!
  const renameGroup = useStore((s) => s.renameGroup)
  const deleteGroup = useStore((s) => s.deleteGroup)
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState(false)

  return (
    <header className="mb-5 flex items-center gap-2">
      {editing ? (
        <input
          autoFocus
          defaultValue={group.name}
          onBlur={(e) => {
            if (e.target.value.trim()) renameGroup(groupId, e.target.value.trim())
            setEditing(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setEditing(false)
          }}
          className="min-w-0 flex-1 rounded-lg bg-white px-2 py-1 text-2xl font-bold ring-2 ring-blue-500 outline-none"
        />
      ) : (
        <h1 className="min-w-0 flex-1 truncate text-2xl font-bold" onDoubleClick={() => setEditing(true)}>
          {group.name}
        </h1>
      )}

      <div className="relative">
        <button
          type="button"
          onClick={() => setMenu(!menu)}
          className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-200"
          aria-label="Group options"
        >
          <Icon name="more" />
        </button>
        {menu && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
            <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl bg-white py-1 shadow-lg ring-1 ring-slate-200">
              <button
                type="button"
                className="block w-full px-4 py-2 text-left hover:bg-slate-100"
                onClick={() => {
                  setMenu(false)
                  setEditing(true)
                }}
              >
                Rename
              </button>
              <button
                type="button"
                className="block w-full px-4 py-2 text-left text-red-600 hover:bg-red-50"
                onClick={() => {
                  setMenu(false)
                  if (confirm(`Delete "${group.name}" and all its tasks?`)) deleteGroup(groupId)
                }}
              >
                Delete group
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  )
}
