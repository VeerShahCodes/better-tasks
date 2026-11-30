// Month calendar: see what's due on each day, tap a day to see and add tasks.
import { useState } from 'react'
import {
  addDays,
  addMonths,
  endOfMonth,
  endOfWeek,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from 'date-fns'
import { byOrder, byPriority, groupColor, useStore } from '../lib/store'
import { toDateStr, todayStr } from '../lib/dates'
import type { Task } from '../lib/types'
import { Empty, Header, Page, Section } from './Views'
import { QuickAdd } from './QuickAdd'
import { TaskRow } from './TaskRow'
import { Icon } from './ui'

export function CalendarView() {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selected, setSelected] = useState(todayStr())
  const today = todayStr()
  const firstGroup = [...groups].sort(byOrder)[0]

  // Tasks with a date, grouped by day.
  const byDay = new Map<string, Task[]>()
  for (const t of tasks) {
    if (t.parentId || !t.dueDate) continue
    byDay.set(t.dueDate, [...(byDay.get(t.dueDate) ?? []), t])
  }

  const first = startOfWeek(startOfMonth(month))
  const last = endOfWeek(endOfMonth(month))
  const days: Date[] = []
  for (let d = first; d <= last; d = addDays(d, 1)) days.push(d)

  const dayTasks = byDay.get(selected) ?? []
  const open = dayTasks.filter((t) => !t.completed).sort(byPriority)
  const done = dayTasks.filter((t) => t.completed)

  const goToday = () => {
    setMonth(startOfMonth(new Date()))
    setSelected(today)
  }

  return (
    <Page
      header={
        <Header
          title={format(month, 'MMMM')}
          subtitle={`${format(month, 'yyyy')} · tap a day to see or add tasks`}
          right={
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={goToday}
                className="rounded-lg border border-line px-2.5 py-1.5 text-sm text-ink-2 hover:bg-surface-2"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setMonth(addMonths(month, -1))}
                className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2"
                aria-label="Previous month"
              >
                <Icon name="chevron" className="size-5 rotate-180" />
              </button>
              <button
                type="button"
                onClick={() => setMonth(addMonths(month, 1))}
                className="grid size-9 place-items-center rounded-lg text-ink-2 hover:bg-surface-2"
                aria-label="Next month"
              >
                <Icon name="chevron" className="size-5" />
              </button>
            </div>
          }
        />
      }
      quickAdd={firstGroup && <QuickAdd key={selected} groupId={firstGroup.id} defaultDue={selected} pickGroup />}
    >
      <div className="mb-6 rounded-2xl border border-line bg-surface p-2 shadow-card" data-no-swipe>
        <div className="grid grid-cols-7 pb-1 text-center text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
          {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
            <div key={i} className="py-1.5">
              {d}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {days.map((d) => {
            const key = toDateStr(d)
            const list = byDay.get(key) ?? []
            const openList = list.filter((t) => !t.completed)
            const isSel = key === selected
            const isToday = key === today
            const overdue = key < today && openList.length > 0
            return (
              <button
                key={key}
                type="button"
                onClick={() => setSelected(key)}
                className={`flex aspect-square flex-col items-center justify-start gap-1 rounded-xl pt-1.5 text-sm transition-colors sm:aspect-[5/4] ${
                  isSel ? 'bg-accent text-accent-ink' : 'hover:bg-surface-2'
                } ${isSameMonth(d, month) ? '' : 'opacity-35'}`}
              >
                <span
                  className={`grid size-7 place-items-center rounded-full ${
                    isToday && !isSel ? 'font-bold text-accent-text ring-2 ring-accent' : isSel ? 'font-semibold' : 'text-ink'
                  }`}
                >
                  {d.getDate()}
                </span>
                <span className="flex h-1.5 items-center gap-0.5">
                  {openList.slice(0, 3).map((t) => (
                    <span
                      key={t.id}
                      className="size-1.5 rounded-full"
                      style={{ background: isSel ? 'currentColor' : overdue ? 'var(--danger)' : groupColor(groups.find((g) => g.id === t.groupId)) }}
                    />
                  ))}
                  {!openList.length && list.length > 0 && (
                    <Icon name="check" className={`size-3 ${isSel ? '' : 'text-success'} [stroke-width:3]`} />
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <Section
        title={
          selected === today
            ? `Today · ${format(parseISO(selected), 'EEEE, MMM d')}`
            : format(parseISO(selected), 'EEEE, MMMM d')
        }
        count={open.length}
      >
        {!dayTasks.length && <Empty icon="calendar" title="Nothing on this day" text="Add a task below and it'll be due this day." />}
        {open.map((t) => (
          <TaskRow key={t.id} task={t} showGroup showDate={!!t.dueTime} />
        ))}
        {done.map((t) => (
          <TaskRow key={t.id} task={t} showGroup />
        ))}
      </Section>
    </Page>
  )
}
