// The bar that appears when you've selected several tasks
// (press and hold a task on your phone, or Ctrl/Shift+click on a computer).
import { addDays, nextMonday } from 'date-fns'
import { byOrder, useStore } from '../lib/store'
import { toDateStr, todayStr } from '../lib/dates'
import { useUI, visibleRows } from '../lib/ui'
import type { Priority } from '../lib/types'
import { Icon, Menu } from './ui'

export function SelectionBar() {
  const selected = useUI((s) => s.selected)
  const clear = useUI((s) => s.clearSelect)
  const selectMany = useUI((s) => s.selectMany)
  const groups = useStore((s) => s.groups)
  const { completeMany, deleteMany, updateMany, moveMany } = useStore.getState()
  if (!selected) return null

  const ids = selected
  const n = ids.length
  const run = (fn: () => void) => {
    fn()
    clear()
  }
  const date = (d: string | null, label: string) => () =>
    run(() => updateMany(ids, d ? { dueDate: d } : { dueDate: null, dueTime: null, recurrence: null }, label))
  const prio = (p: Priority, label: string) => () => run(() => updateMany(ids, { priority: p }, `Priority set to ${label}`))

  const btn = 'flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium text-ink-2 hover:bg-surface-2 hover:text-ink md:flex-row md:gap-1.5 md:text-sm'
  const allIds = visibleRows().map((r) => r.dataset.taskId!)

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:bottom-6">
      <div className="anim-rise pointer-events-auto flex items-center gap-1 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
        <button type="button" onClick={clear} className="grid size-9 place-items-center rounded-xl text-ink-3 hover:bg-surface-2" aria-label="Stop selecting">
          <Icon name="x" />
        </button>
        <button
          type="button"
          onClick={() => selectMany(n === allIds.length ? [] : allIds)}
          className="min-w-16 px-1 text-left text-sm leading-tight text-ink"
          title="Select all / none"
        >
          <span className="font-semibold">{n}</span> selected
          <span className="block text-[11px] text-accent-text">{n === allIds.length ? 'Select none' : 'Select all'}</span>
        </button>
        <div className="mx-1 h-8 w-px bg-line" />
        <button type="button" className={btn} onClick={() => run(() => completeMany(ids))}>
          <Icon name="check" className="size-[18px]" />
          Done
        </button>
        <Menu
          up
          align="right"
          label="Change date"
          triggerClass={btn}
          trigger={
            <>
              <Icon name="calendar" className="size-[18px]" />
              Date
            </>
          }
          items={[
            { label: 'Today', icon: 'sun', onClick: date(todayStr(), 'Moved to today') },
            { label: 'Tomorrow', icon: 'arrow', onClick: date(toDateStr(addDays(new Date(), 1)), 'Moved to tomorrow') },
            { label: 'Next week', icon: 'upcoming', onClick: date(toDateStr(nextMonday(new Date())), 'Moved to next week') },
            { label: 'No date', icon: 'x', onClick: date(null, 'Dates removed') },
          ]}
        />
        <Menu
          up
          align="right"
          label="Move to group"
          triggerClass={btn}
          trigger={
            <>
              <Icon name="list" className="size-[18px]" />
              Move
            </>
          }
          items={[...groups].sort(byOrder).map((g) => ({
            label: g.name,
            icon: 'list' as const,
            onClick: () => run(() => moveMany(ids, g.id)),
          }))}
        />
        <Menu
          up
          align="right"
          label="Priority"
          triggerClass={`${btn} hidden sm:flex`}
          trigger={
            <>
              <Icon name="flag" className="size-[18px]" />
              Priority
            </>
          }
          items={[
            { label: 'High', icon: 'flag', onClick: prio(3, 'high') },
            { label: 'Medium', icon: 'flag', onClick: prio(2, 'medium') },
            { label: 'Low', icon: 'flag', onClick: prio(1, 'low') },
            { label: 'None', icon: 'flag', onClick: prio(0, 'none') },
          ]}
        />
        <button type="button" className={`${btn} hover:!bg-danger-soft hover:!text-danger`} onClick={() => run(() => deleteMany(ids))}>
          <Icon name="trash" className="size-[18px]" />
          Delete
        </button>
      </div>
    </div>
  )
}
