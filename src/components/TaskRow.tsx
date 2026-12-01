// One task in a list. On phones you can swipe right to complete and left to
// delete; on computers, hover to see quick actions.
import { useRef, useState } from 'react'
import { addDays, nextMonday } from 'date-fns'
import { effectiveProgress, groupColor, subtasksOf, useStore } from '../lib/store'
import { formatDue, formatTimeRange, toDateStr, todayStr } from '../lib/dates'
import type { Task } from '../lib/types'
import { buzz, useUI } from '../lib/ui'
import { Checkbox, GripButton, Icon, Menu, ProgressBar, type DragHandle } from './ui'

const TONE = {
  overdue: 'text-danger',
  today: 'text-success',
  normal: 'text-ink-2',
}

export function TaskRow({
  task,
  handle,
  showGroup,
  showDate = true,
}: {
  task: Task
  handle?: DragHandle
  showGroup?: boolean
  /** true = day and time, 'time' = just the time (inside a day's section) */
  showDate?: boolean | 'time'
}) {
  const tasks = useStore((s) => s.tasks)
  const groups = useStore((s) => s.groups)
  const toggle = useStore((s) => s.toggleComplete)
  const openTask = useStore((s) => s.openTask)
  const deleteTask = useStore((s) => s.deleteTask)
  const setDue = useStore((s) => s.setDue)
  const duplicateTask = useStore((s) => s.duplicateTask)
  const setPriority = useStore((s) => s.setPriority)
  const editingId = useStore((s) => s.editingId)
  const selected = useUI((s) => s.selected)
  const toggleSelect = useUI((s) => s.toggleSelect)
  const selecting = selected !== null
  const isSelected = !!selected?.includes(task.id)

  const [leaving, setLeaving] = useState(false)
  const subs = subtasksOf(tasks, task.id)
  const progress = effectiveProgress(task, tasks)
  const due = task.dueDate ? formatDue(task.dueDate, task.dueTime, task.endTime) : null
  const showBar = !task.completed && (progress > 0 || (task.autoProgress && subs.length > 0))
  const gIndex = groups.findIndex((g) => g.id === task.groupId)
  const group = groups[gIndex]
  const checked = task.completed || leaving

  /** Tick off with a short animation before the task moves away. */
  function complete() {
    if (!task.completed) buzz()
    if (task.completed || task.recurrence) return toggle(task.id)
    setLeaving(true)
    setTimeout(() => toggle(task.id), 320)
  }

  // ---- Press and hold (touch) to start selecting several tasks ----
  const pressTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pressStart = useRef<{ x: number; y: number } | null>(null)
  const longPressed = useRef(false)
  const onTouchStart = (e: React.TouchEvent) => {
    longPressed.current = false
    pressStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    clearTimeout(pressTimer.current)
    pressTimer.current = setTimeout(() => {
      longPressed.current = true
      buzz(20)
      toggleSelect(task.id)
    }, 450)
  }
  const onTouchMove = (e: React.TouchEvent) => {
    const p = pressStart.current
    if (p && (Math.abs(e.touches[0].clientX - p.x) > 8 || Math.abs(e.touches[0].clientY - p.y) > 8)) {
      clearTimeout(pressTimer.current)
    }
  }
  const onTouchEnd = () => clearTimeout(pressTimer.current)

  const today = todayStr()
  const menuItems = [
    { heading: 'Due date' },
    { label: 'Today', icon: 'sun' as const, onClick: () => setDue(task.id, today) },
    { label: 'Tomorrow', icon: 'arrow' as const, onClick: () => setDue(task.id, toDateStr(addDays(new Date(), 1))) },
    { label: 'Next week', icon: 'upcoming' as const, onClick: () => setDue(task.id, toDateStr(nextMonday(new Date()))) },
    ...(task.dueDate ? [{ label: 'No date', icon: 'x' as const, onClick: () => setDue(task.id, null) }] : []),
    { heading: 'Priority' },
    { label: 'High', icon: 'flag' as const, onClick: () => setPriority(task.id, 3) },
    { label: 'Medium', icon: 'flag' as const, onClick: () => setPriority(task.id, 2) },
    { label: 'Low', icon: 'flag' as const, onClick: () => setPriority(task.id, 1) },
    { label: 'None', icon: 'flag' as const, onClick: () => setPriority(task.id, 0) },
    'divider' as const,
    { label: 'Edit', icon: 'edit' as const, onClick: () => openTask(task.id) },
    { label: 'Select', icon: 'check' as const, hint: 'Ctrl+click', onClick: () => toggleSelect(task.id) },
    { label: 'Duplicate', icon: 'copy' as const, onClick: () => duplicateTask(task.id) },
    { label: 'Delete', icon: 'trash' as const, danger: true, onClick: () => deleteTask(task.id) },
  ]

  return (
    <div className="relative">
      <div
        data-task-id={task.id}
        tabIndex={0}
        onClick={(e) => {
          if (longPressed.current) return void (longPressed.current = false)
          if (selecting || e.ctrlKey || e.metaKey || e.shiftKey) return toggleSelect(task.id)
          openTask(task.id)
        }}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        data-row
        className={`group relative flex cursor-pointer items-start gap-2 py-3 pr-2 pl-1.5 outline-none select-none focus-visible:bg-surface-2 md:select-auto transition-[opacity,background-color] duration-200 active:bg-surface-2 md:hover:bg-surface-2/70 ${
          isSelected ? 'bg-accent-soft' : editingId === task.id ? 'bg-accent-soft/60 shadow-[inset_3px_0_0_var(--accent)]' : 'bg-surface'
        } ${leaving ? 'opacity-40' : ''}`}
      >
        {handle ? (
          <GripButton handle={handle} className="mt-px md:opacity-0 md:group-hover:opacity-100" />
        ) : (
          <span className="w-1" />
        )}
        <div className="pt-0.5">
          {selecting ? (
            <span
              className={`grid size-[22px] place-items-center rounded-md border-2 transition-colors ${
                isSelected ? 'border-accent bg-accent text-accent-ink' : 'border-ink-3/60 text-transparent'
              }`}
            >
              <Icon name="check" className="size-3.5 [stroke-width:3]" />
            </span>
          ) : (
            <Checkbox checked={checked} onChange={complete} priority={task.priority ?? 0} />
          )}
        </div>

        <div className="min-w-0 flex-1 pt-px">
          <div
            className={`text-[15px] leading-snug break-words transition-colors ${
              checked ? 'text-ink-3 line-through decoration-ink-3/60' : 'text-ink'
            }`}
          >
            {task.title || <span className="text-ink-3">Untitled</span>}
          </div>
          {task.notes && !task.completed && (
            <p className="mt-0.5 line-clamp-1 text-[13px] leading-snug text-ink-3">{task.notes}</p>
          )}

          <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-3 empty:hidden">
            {showDate && due && !task.completed && (
              <span className={`flex items-center gap-1 font-medium ${TONE[due.tone]}`}>
                <Icon name={showDate === 'time' ? 'clock' : 'calendar'} className="size-3.5" />
                {showDate === 'time' && task.dueTime && task.dueDate ? formatTimeRange(task.dueDate, task.dueTime, task.endTime) : due.label}
              </span>
            )}
            {task.recurrence && <Icon name="repeat" className="size-3.5" />}
            {task.reminder != null && !task.completed && <Icon name="clock" className="size-3.5" />}
            {subs.length > 0 && (
              <span className="flex items-center gap-1">
                <Icon name="subtasks" className="size-3.5" />
                {subs.filter((s) => s.completed).length}/{subs.length}
              </span>
            )}
            {task.completed && task.completedAt && (
              <span>
                Done{' '}
                {new Date(task.completedAt).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
              </span>
            )}
            {showGroup && group && (
              <span className="flex items-center gap-1.5">
                <span className="size-2 rounded-full" style={{ background: groupColor(group, gIndex) }} />
                {group.name}
              </span>
            )}
          </div>

          {showBar && (
            <div className="mt-2 flex items-center gap-2">
              <ProgressBar value={progress} className="flex-1" />
              <span className="w-9 text-right text-xs text-ink-3 tabular-nums">{progress}%</span>
            </div>
          )}

          {/* Subtasks can be checked off right from the list */}
          {subs.length > 0 && !task.completed && (
            <ul className="mt-2 space-y-1.5" onClick={(e) => e.stopPropagation()}>
              {subs.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <Checkbox small checked={s.completed} onChange={() => toggle(s.id)} />
                  <button
                    type="button"
                    onClick={() => openTask(task.id)}
                    className={`min-w-0 flex-1 truncate text-left text-sm ${s.completed ? 'text-ink-3 line-through' : 'text-ink-2'}`}
                  >
                    {s.title || 'Untitled'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="md:opacity-0 md:group-hover:opacity-100 md:has-[[aria-expanded=true]]:opacity-100" onClick={(e) => e.stopPropagation()}>
          <Menu label="Task actions" trigger={<Icon name="more" className="size-4" />} items={menuItems} />
        </div>
      </div>
    </div>
  )
}
