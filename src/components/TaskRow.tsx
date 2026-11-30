import { effectiveProgress, subtasksOf, useStore } from '../lib/store'
import { formatDue } from '../lib/dates'
import type { Task } from '../lib/types'
import { Checkbox, GripButton, Icon, ProgressBar, type DragHandle } from './ui'

const TONE = {
  overdue: 'text-red-600 bg-red-50',
  today: 'text-blue-700 bg-blue-50',
  normal: 'text-slate-600 bg-slate-100',
}

export function TaskRow({ task, handle, showGroup }: { task: Task; handle?: DragHandle; showGroup?: boolean }) {
  const tasks = useStore((s) => s.tasks)
  const group = useStore((s) => s.groups.find((g) => g.id === task.groupId))
  const toggle = useStore((s) => s.toggleComplete)
  const openTask = useStore((s) => s.openTask)

  const subs = subtasksOf(tasks, task.id)
  const progress = effectiveProgress(task, tasks)
  const due = task.dueDate ? formatDue(task.dueDate, task.dueTime) : null
  const showBar = !task.completed && (progress > 0 || (task.autoProgress && subs.length > 0))

  return (
    <div className="flex items-start gap-1.5 rounded-xl bg-white py-2.5 pr-3 pl-1.5 shadow-sm ring-1 ring-slate-200">
      {handle ? <GripButton handle={handle} /> : <span className="w-1.5" />}
      <div className="pt-0.5">
        <Checkbox checked={task.completed} onChange={() => toggle(task.id)} />
      </div>

      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => openTask(task.id)} className="block w-full text-left">
          <div className={`break-words ${task.completed ? 'text-slate-400 line-through' : ''}`}>
            {task.title || <span className="text-slate-400">Untitled</span>}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 empty:hidden">
            {due && !task.completed && (
              <span className={`rounded-md px-1.5 py-0.5 font-medium ${TONE[due.tone]}`}>{due.label}</span>
            )}
            {task.recurrence && <Icon name="repeat" className="size-3.5" />}
            {task.notes && <Icon name="notes" className="size-3.5" />}
            {subs.length > 0 && (
              <span>
                {subs.filter((s) => s.completed).length}/{subs.length} subtasks
              </span>
            )}
            {showGroup && group && <span className="text-slate-400">· {group.name}</span>}
          </div>

          {showBar && (
            <div className="mt-2 flex items-center gap-2">
              <ProgressBar value={progress} className="flex-1" />
              <span className="w-9 text-right text-xs text-slate-500 tabular-nums">{progress}%</span>
            </div>
          )}
        </button>

        {/* Subtasks can be checked off right from the list */}
        {subs.length > 0 && !task.completed && (
          <ul className="mt-2 space-y-1.5 border-l-2 border-slate-100 pl-3">
            {subs.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                <Checkbox small checked={s.completed} onChange={() => toggle(s.id)} />
                <button
                  type="button"
                  onClick={() => openTask(task.id)}
                  className={`min-w-0 flex-1 truncate text-left text-sm ${s.completed ? 'text-slate-400 line-through' : 'text-slate-700'}`}
                >
                  {s.title || 'Untitled'}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
