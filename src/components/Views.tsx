import { useEffect, useRef, useState, type ReactNode } from 'react'
import { addDays, differenceInCalendarDays, format, parseISO, startOfWeek } from 'date-fns'
import { byDue, byOrder, byPriority, groupColor, useStore } from '../lib/store'
import { toDateStr, todayStr } from '../lib/dates'
import { GROUP_COLORS, type GroupSort, type Task } from '../lib/types'
import { QuickAdd } from './QuickAdd'
import { TaskRow } from './TaskRow'
import { Icon, Menu, ProgressRing, SortableList, type IconName } from './ui'
import { Confetti, StatsCard } from './Fun'
import { DayAgenda, EventsPermissionCard } from './Events'
import { eventsByDay, useVisibleEvents } from '../lib/events'
import { buzz, useUI } from '../lib/ui'

/** Page layout: scrolling content with the quick-add bar stuck to the bottom. */
export function Page({ header, children, quickAdd }: { header: ReactNode; children: ReactNode; quickAdd?: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-full max-w-2xl flex-col px-4 pt-5 md:px-6 md:pt-10">
      {header}
      <div className="flex-1 pb-6">{children}</div>
      {quickAdd && (
        <div className="sticky bottom-0 -mx-4 bg-gradient-to-t from-bg via-bg to-transparent px-4 pt-6 pb-3 md:-mx-6 md:px-6 md:pb-6">
          {quickAdd}
        </div>
      )}
    </div>
  )
}

export function Header({ title, subtitle, right, dot }: { title: ReactNode; subtitle?: ReactNode; right?: ReactNode; dot?: string }) {
  return (
    <header className="mb-6 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <h1 className="flex items-center gap-2.5 text-[30px] leading-[1.15] font-bold tracking-[-0.02em] text-ink">
          {dot && <span className="size-3 shrink-0 rounded-full" style={{ background: dot }} />}
          <span className="truncate">{title}</span>
        </h1>
        {subtitle && <div className="mt-1 truncate text-[13.5px] font-medium text-ink-3">{subtitle}</div>}
      </div>
      {right}
      {/* Search, on phones (computers have it in the sidebar) */}
      <button
        type="button"
        onClick={() => useUI.getState().set({ search: true })}
        className="grid size-9 shrink-0 place-items-center rounded-lg text-ink-2 hover:bg-surface-2 md:hidden"
        aria-label="Search"
      >
        <Icon name="search" />
      </button>
    </header>
  )
}

export function Empty({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <div data-empty className="anim-fade flex flex-col items-center py-14 text-center">
      <div className="relative mb-4 grid size-16 place-items-center rounded-[22px] bg-gradient-to-b from-accent-soft to-transparent text-accent ring-1 ring-accent/15">
        <Icon name={icon} className="size-7" />
      </div>
      <p className="text-[15px] font-semibold text-ink">{title}</p>
      {text && <p className="mt-1 max-w-xs text-sm leading-relaxed text-ink-3">{text}</p>}
    </div>
  )
}

export function Section({
  title,
  tone,
  count,
  action,
  children,
}: {
  title: string
  tone?: string
  count?: number
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="mb-7">
      <div className="mb-2 flex min-h-7 items-center gap-2 px-1">
        <h2 className={`text-[12px] font-semibold tracking-[0.06em] uppercase ${tone ?? 'text-ink-3'}`}>{title}</h2>
        {count !== undefined && (
          <span className="rounded-full bg-surface-3/70 px-1.5 text-[11px] leading-[18px] font-semibold text-ink-3 tabular-nums">{count}</span>
        )}
        <div className="flex-1" />
        {action}
      </div>
      <div className="list-card">{children}</div>
    </section>
  )
}

/** Collapsible list of completed tasks at the bottom of a group. */
function CompletedList({ tasks, onClear }: { tasks: Task[]; onClear?: () => void }) {
  const [open, setOpen] = useState(false)
  if (!tasks.length) return null
  return (
    <section className="mt-6">
      <div className="mb-2 flex items-center justify-between px-1">
        <button
          type="button"
          onClick={() => setOpen(!open)}
          className="flex items-center gap-1 text-[13px] font-semibold text-ink-2"
        >
          <Icon name="chevron" className={`size-4 transition-transform ${open ? 'rotate-90' : ''}`} />
          Completed <span className="font-normal text-ink-3">{tasks.length}</span>
        </button>
        {open && onClear && (
          <button type="button" onClick={onClear} className="text-xs text-ink-3 hover:text-danger">
            Clear all
          </button>
        )}
      </div>
      {open && (
        <div className="list-card">
          {tasks.map((t) => (
            <TaskRow key={t.id} task={t} />
          ))}
        </div>
      )}
    </section>
  )
}

const top = (tasks: Task[]) => tasks.filter((t) => !t.parentId)
const localDay = (iso: string) => toDateStr(new Date(iso))

// ---------------- Today ----------------
export function TodayView() {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const rescheduleOverdue = useStore((s) => s.rescheduleOverdue)
  const today = todayStr()

  const all = top(tasks)
  const active = all.filter((t) => !t.completed && t.dueDate && t.dueDate <= today)
  const overdue = active.filter((t) => t.dueDate! < today).sort(byDue)
  const dueToday = active.filter((t) => t.dueDate === today).sort(byPriority)
  const doneToday = all
    .filter((t) => t.completed && t.completedAt && localDay(t.completedAt) === today)
    .sort((a, b) => b.completedAt!.localeCompare(a.completedAt!))
  const total = active.length + doneToday.length
  const pct = total ? Math.round((100 * doneToday.length) / total) : 0
  const firstGroup = [...groups].sort(byOrder)[0]
  const events = useVisibleEvents()
  const todayEvents = eventsByDay(events).get(today) ?? []

  // Confetti when you finish the last task due today.
  const [fire, setFire] = useState(0)
  const prevActive = useRef(active.length)
  useEffect(() => {
    if (prevActive.current > 0 && active.length === 0 && doneToday.length > 0) {
      setFire((n) => n + 1)
      buzz(40)
    }
    prevActive.current = active.length
  }, [active.length, doneToday.length])


  return (
    <Page
      header={
        <Header
          title="Today"
          subtitle={new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}
          right={
            total > 0 && (
              <div className="flex items-center gap-2.5" title={`${doneToday.length} of ${total} done today`}>
                <div className="text-right leading-tight">
                  <div className="text-[15px] font-semibold text-ink tabular-nums">
                    {doneToday.length}/{total}
                  </div>
                  <div className="text-[11px] font-medium text-ink-3">done</div>
                </div>
                <div className="relative">
                  <ProgressRing value={pct} size={40} />
                  <span className="absolute inset-0 grid place-items-center text-[9.5px] font-bold text-ink tabular-nums">{pct}%</span>
                </div>
              </div>
            )
          }
        />
      }
      quickAdd={firstGroup && <QuickAdd key="today" groupId={firstGroup.id} defaultDue={today} pickGroup />}
    >
      <EventsPermissionCard />
      {overdue.length > 0 && (
        <Section
          title="Overdue"
          tone="text-danger"
          count={overdue.length}
          action={
            <button
              type="button"
              onClick={rescheduleOverdue}
              className="rounded-lg px-2 py-1 text-xs font-medium text-accent-text hover:bg-accent-soft"
            >
              Move all to today
            </button>
          }
        >
          {overdue.map((t) => (
            <TaskRow key={t.id} task={t} showGroup />
          ))}
        </Section>
      )}
      {(dueToday.length > 0 || todayEvents.length > 0) && (
        <Section title="Today's plan" count={dueToday.length + todayEvents.length}>
          <DayAgenda day={today} tasks={dueToday} events={todayEvents} />
        </Section>
      )}
      {!active.length && !todayEvents.length && (
        <Empty
          icon="sparkle"
          title={doneToday.length ? 'All done for today!' : 'Nothing due today'}
          text={doneToday.length ? 'Nice work. Enjoy the rest of your day.' : 'Add something below, or plan ahead in Upcoming.'}
        />
      )}
      <Confetti fire={fire} />
      {doneToday.length > 0 && (
        <Section title="Done today" count={doneToday.length}>
          {doneToday.map((t) => (
            <TaskRow key={t.id} task={t} showGroup />
          ))}
        </Section>
      )}
    </Page>
  )
}

// ---------------- Upcoming ----------------
export function UpcomingView() {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const today = todayStr()
  const firstGroup = [...groups].sort(byOrder)[0]

  const future = top(tasks)
    .filter((t) => !t.completed && t.dueDate && t.dueDate > today)
    .sort(byDue)
  const soonEnd = toDateStr(addDays(new Date(), 14))
  const days = new Map<string, Task[]>()
  for (const t of future.filter((t) => t.dueDate! <= soonEnd)) {
    days.set(t.dueDate!, [...(days.get(t.dueDate!) ?? []), t])
  }
  // Add days that only have calendar events, then sort by date.
  const events = useVisibleEvents()
  const evByDay = eventsByDay(events)
  for (const d of evByDay.keys()) if (d > today && d <= soonEnd && !days.has(d)) days.set(d, [])
  const dayList = [...days.entries()].sort(([a], [b]) => a.localeCompare(b))
  const later = future.filter((t) => t.dueDate! > soonEnd)
  const tomorrow = toDateStr(addDays(new Date(), 1))

  const label = (date: string) => {
    const d = parseISO(date)
    const diff = differenceInCalendarDays(d, new Date())
    const nice = format(d, 'EEE, MMM d')
    if (diff === 1) return `Tomorrow · ${nice}`
    if (diff < 7) return `${format(d, 'EEEE')} · ${format(d, 'MMM d')}`
    const nextWeekStart = startOfWeek(addDays(new Date(), 7), { weekStartsOn: 1 })
    return d >= nextWeekStart ? nice : `${format(d, 'EEEE')} · ${format(d, 'MMM d')}`
  }

  return (
    <Page
      header={<Header title="Upcoming" subtitle="Everything that's due after today" />}
      quickAdd={firstGroup && <QuickAdd key="upcoming" groupId={firstGroup.id} defaultDue={tomorrow} pickGroup />}
    >
      {!dayList.length && !later.length && (
        <Empty icon="upcoming" title="Nothing coming up" text="Tasks with a future due date, and your calendar events, show up here." />
      )}
      {dayList.map(([date, list]) => (
        <Section key={date} title={label(date)} count={list.length + (evByDay.get(date)?.length ?? 0)}>
          <DayAgenda day={date} tasks={list} events={evByDay.get(date) ?? []} />
        </Section>
      ))}
      {later.length > 0 && (
        <Section title="Later" count={later.length}>
          {later.map((t) => (
            <TaskRow key={t.id} task={t} showGroup />
          ))}
        </Section>
      )}
    </Page>
  )
}

// ---------------- Completed ----------------
export function CompletedView() {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const deleteCompleted = useStore((s) => s.deleteCompleted)
  const [groupFilter, setGroupFilter] = useState<string | null>(null)
  const [limit, setLimit] = useState(60)

  const done = top(tasks)
    .filter((t) => t.completed && (!groupFilter || t.groupId === groupFilter))
    .sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))
  const today = todayStr()
  const yesterday = toDateStr(addDays(new Date(), -1))
  const weekAgo = toDateStr(addDays(new Date(), -7))
  const bucket = (t: Task) => {
    const d = t.completedAt ? localDay(t.completedAt) : ''
    return d === today ? 'Today' : d === yesterday ? 'Yesterday' : d > weekAgo ? 'Earlier this week' : 'Older'
  }
  const shown = done.slice(0, limit)
  const sections = new Map<string, Task[]>()
  for (const t of shown) sections.set(bucket(t), [...(sections.get(bucket(t)) ?? []), t])
  const sorted = [...groups].sort(byOrder)

  return (
    <Page
      header={
        <Header
          title="Completed"
          subtitle={`${done.length} finished task${done.length === 1 ? '' : 's'} · tap a circle to bring one back`}
          right={
            done.length > 0 && (
              <Menu
                label="Completed options"
                trigger={<Icon name="more" />}
                items={[
                  {
                    label: groupFilter ? 'Clear completed in this group' : 'Clear all completed',
                    icon: 'trash',
                    danger: true,
                    onClick: () => deleteCompleted(groupFilter ?? undefined),
                  },
                ]}
              />
            )
          }
        />
      }
    >
      <StatsCard />
      <div className="-mx-1 mb-5 flex gap-1.5 overflow-x-auto px-1 pb-1" data-no-swipe>
        {[{ id: null, name: 'All' }, ...sorted].map((g) => (
          <button
            key={g.id ?? 'all'}
            type="button"
            onClick={() => setGroupFilter(g.id)}
            className={`flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-colors ${
              groupFilter === g.id
                ? 'border-accent bg-accent-soft font-medium text-accent-text'
                : 'border-line bg-surface text-ink-2 hover:bg-surface-2'
            }`}
          >
            {g.id && (
              <span className="size-2 rounded-full" style={{ background: groupColor(groups.find((x) => x.id === g.id)) }} />
            )}
            {g.name}
          </button>
        ))}
      </div>

      {!done.length && <Empty icon="done" title="No completed tasks yet" text="Tasks you finish show up here, newest first." />}
      {[...sections.entries()].map(([name, list]) => (
        <Section key={name} title={name} count={list.length}>
          {list.map((t) => (
            <TaskRow key={t.id} task={t} showGroup={!groupFilter} />
          ))}
        </Section>
      ))}
      {done.length > limit && (
        <button
          type="button"
          onClick={() => setLimit(limit + 100)}
          className="w-full rounded-xl border border-line bg-surface py-2.5 text-sm text-ink-2 hover:bg-surface-2"
        >
          Show more ({done.length - limit} left)
        </button>
      )}
    </Page>
  )
}

// ---------------- One group ----------------
export function GroupView({ groupId }: { groupId: string }) {
  const groups = useStore((s) => s.groups)
  const tasks = useStore((s) => s.tasks)
  const reorderTasks = useStore((s) => s.reorderTasks)
  const deleteCompleted = useStore((s) => s.deleteCompleted)
  const gIndex = groups.findIndex((g) => g.id === groupId)
  const group = groups[gIndex]
  if (!group) return null

  const sort = group.sort ?? 'manual'
  const mine = top(tasks).filter((t) => t.groupId === groupId)
  const open = mine
    .filter((t) => !t.completed)
    .sort(sort === 'due' ? byDue : sort === 'priority' ? byPriority : byOrder)
  const done = mine.filter((t) => t.completed).sort((a, b) => (b.completedAt ?? '').localeCompare(a.completedAt ?? ''))

  return (
    <Page header={<GroupHeader groupId={groupId} count={open.length} />} quickAdd={<QuickAdd key={groupId} groupId={groupId} />}>
      {open.length ? (
        <div className="list-card">
          <SortableList items={open} onReorder={reorderTasks} disabled={sort !== 'manual'}>
            {(t, handle) => <TaskRow task={t} handle={handle} />}
          </SortableList>
        </div>
      ) : (
        <Empty
          icon="list"
          title={done.length ? 'All tasks done' : 'No tasks yet'}
          text={done.length ? 'Finished tasks are below.' : 'Add one below. Tip: type “fri 3pm” or “every monday” to set a date.'}
        />
      )}
      <CompletedList tasks={done} onClear={() => deleteCompleted(groupId)} />
    </Page>
  )
}

const SORT_LABELS: Record<GroupSort, string> = { manual: 'My order', due: 'Due date', priority: 'Priority' }

function GroupHeader({ groupId, count }: { groupId: string; count: number }) {
  const groups = useStore((s) => s.groups)
  const updateGroup = useStore((s) => s.updateGroup)
  const deleteGroup = useStore((s) => s.deleteGroup)
  const [editing, setEditing] = useState(false)
  const [picking, setPicking] = useState(false)
  const gIndex = groups.findIndex((g) => g.id === groupId)
  const group = groups[gIndex]
  const color = groupColor(group, gIndex)
  const sort = group.sort ?? 'manual'

  if (editing) {
    return (
      <header className="mb-6">
        <input
          autoFocus
          defaultValue={group.name}
          onBlur={(e) => {
            if (e.target.value.trim()) updateGroup(groupId, { name: e.target.value.trim() })
            setEditing(false)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') setEditing(false)
          }}
          className="w-full rounded-xl border border-accent bg-surface px-3 py-1.5 text-[26px] font-bold text-ink outline-none"
        />
      </header>
    )
  }

  return (
    <>
      <Header
        title={group.name}
        dot={color}
        subtitle={`${count} open task${count === 1 ? '' : 's'}${sort !== 'manual' ? ` · sorted by ${SORT_LABELS[sort].toLowerCase()}` : ''}`}
        right={
          <Menu
            label="Group options"
            trigger={<Icon name="more" />}
            items={[
              { label: 'Rename', icon: 'edit', onClick: () => setEditing(true) },
              { label: 'Change color', icon: 'palette', onClick: () => setPicking(true) },
              { heading: 'Sort by' },
              ...(['manual', 'due', 'priority'] as GroupSort[]).map((s) => ({
                label: SORT_LABELS[s],
                icon: 'sort' as const,
                hint: s === sort ? '✓' : undefined,
                onClick: () => updateGroup(groupId, { sort: s }),
              })),
              'divider',
              { label: 'Delete group', icon: 'trash', danger: true, onClick: () => deleteGroup(groupId) },
            ]}
          />
        }
      />
      {picking && (
        <div className="anim-fade -mt-3 mb-6 flex flex-wrap gap-2 rounded-xl border border-line bg-surface p-3">
          {GROUP_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => {
                updateGroup(groupId, { color: c })
                setPicking(false)
              }}
              className={`size-8 rounded-full transition-transform hover:scale-110 ${c === color ? 'ring-2 ring-ink ring-offset-2 ring-offset-surface' : ''}`}
              style={{ background: c }}
              aria-label={`Color ${c}`}
            />
          ))}
        </div>
      )}
    </>
  )
}
