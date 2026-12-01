// Small shared building blocks: icons, checkbox, progress bar, menus,
// dialogs and the drag-to-reorder list.
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { PRIORITY_COLORS, type Priority } from '../lib/types'

const ICONS = {
  menu: 'M4 6h16M4 12h16M4 18h16',
  plus: 'M12 5v14M5 12h14',
  grip: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',
  check: 'M5 13l4 4L19 7',
  sun: 'M12 3v2M12 19v2M5.6 5.6 7 7M17 17l1.4 1.4M3 12h2M19 12h2M5.6 18.4 7 17M17 7l1.4-1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  monitor: 'M4 5h16v11H4zM9 20h6M12 16v4',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  x: 'M6 6l12 12M18 6 6 18',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
  repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
  calendar: 'M8 3v4M16 3v4M4 9h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
  upcoming: 'M8 3v4M16 3v4M4 9h16M5 5h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM9 14l2 2 4-4',
  done: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6',
  chevron: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  notes: 'M5 6h14M5 12h14M5 18h9',
  subtasks: 'M5 5v10a2 2 0 0 0 2 2h4M5 9h6M15 9h4M15 17h4',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  copy: 'M9 9h10v10H9zM5 15V5h10',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  sort: 'M7 4v16M4 7l3-3 3 3M17 20V4M14 17l3 3 3-3',
  palette: 'M12 3a9 9 0 0 0 0 18c1 0 1.5-.7 1.5-1.5S13 18 13 17s.7-1.5 1.7-1.5H17a4 4 0 0 0 4-4C21 6.6 17 3 12 3zM7.5 12h.01M9.5 7.5h.01M14.5 7.5h.01',
  edit: 'M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4',
  keyboard: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff: 'M3 3l18 18M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.8 9.8 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2',
  sparkle: 'M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
}
export type IconName = keyof typeof ICONS

export function Icon({ name, className = 'size-5' }: { name: IconName; className?: string }) {
  const dots = name === 'grip' || name === 'more'
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={dots ? 3.5 : 1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden
    >
      <path d={ICONS[name]} />
    </svg>
  )
}

export function Checkbox({
  checked,
  onChange,
  small,
  priority = 0,
}: {
  checked: boolean
  onChange: () => void
  small?: boolean
  priority?: Priority
}) {
  const color = PRIORITY_COLORS[priority]
  const style: CSSProperties | undefined =
    color && !checked ? { borderColor: color, backgroundColor: `${color}14` } : undefined
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={checked ? 'Mark not done' : 'Mark done'}
      onClick={(e) => {
        e.stopPropagation()
        onChange()
      }}
      style={style}
      className={`group/cb grid shrink-0 place-items-center rounded-full border-2 transition-all ${
        small ? 'size-[18px]' : 'size-[22px]'
      } ${
        checked
          ? 'anim-pop border-success bg-success text-white'
          : 'border-ink-3/60 text-transparent hover:border-success hover:text-success'
      }`}
    >
      <Icon name="check" className={`${small ? 'size-3' : 'size-3.5'} [stroke-width:3]`} />
    </button>
  )
}

export function ProgressBar({ value, className = '' }: { value: number; className?: string }) {
  return (
    <div className={`h-1.5 overflow-hidden rounded-full bg-surface-3 ${className}`}>
      <div
        className={`h-full rounded-full transition-all duration-500 ${value >= 100 ? 'bg-success' : 'bg-accent'}`}
        style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
      />
    </div>
  )
}

/** A circle that fills up, used for "done today" in the Today header. */
export function ProgressRing({ value, size = 44 }: { value: number; size?: number }) {
  const r = (size - 6) / 2
  const c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} className="-rotate-90" aria-hidden>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-3)" strokeWidth={5} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke={value >= 100 ? 'var(--success)' : 'var(--accent)'}
        strokeWidth={5}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={c * (1 - Math.min(100, value) / 100)}
        className="transition-[stroke-dashoffset] duration-700"
      />
    </svg>
  )
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-line bg-surface-2 px-1.5 py-0.5 font-sans text-[11px] font-medium text-ink-2">
      {children}
    </kbd>
  )
}

// ---- Pop-up menu ----
export interface MenuItem {
  label: string
  icon?: IconName
  onClick: () => void
  danger?: boolean
  hint?: string
}

export function Menu({
  trigger,
  items,
  align = 'right',
  label,
  up,
  triggerClass,
}: {
  trigger: ReactNode
  items: (MenuItem | 'divider' | { heading: string })[]
  align?: 'left' | 'right'
  label: string
  /** Open above the button (for bars at the bottom of the screen). */
  up?: boolean
  triggerClass?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={(e) => {
          e.stopPropagation()
          setOpen(!open)
        }}
        className={triggerClass ?? 'grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2 hover:text-ink'}
      >
        {trigger}
      </button>
      {open && (
        <div
          role="menu"
          className={`anim-fade absolute z-30 ${up ? 'bottom-full mb-2' : 'mt-1'} max-h-[60vh] min-w-48 overflow-y-auto overflow-hidden rounded-xl border border-line bg-surface py-1 shadow-pop ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {items.map((it, i) =>
            it === 'divider' ? (
              <div key={i} className="my-1 border-t border-line" />
            ) : 'heading' in it ? (
              <div key={i} className="px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                {it.heading}
              </div>
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                onClick={(e) => {
                  e.stopPropagation()
                  setOpen(false)
                  it.onClick()
                }}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-sm ${
                  it.danger ? 'text-danger hover:bg-danger-soft' : 'text-ink hover:bg-surface-2'
                }`}
              >
                {it.icon && <Icon name={it.icon} className="size-4 shrink-0 opacity-70" />}
                <span className="flex-1">{it.label}</span>
                {it.hint && <span className="text-xs text-ink-3">{it.hint}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  )
}

/** Centered dialog with a dimmed background. */
export function Dialog({ onClose, children, wide }: { onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]">
      <div className="anim-fade absolute inset-0 bg-overlay backdrop-blur-[2px]" onClick={onClose} />
      <div
        className={`anim-rise relative w-full overflow-hidden rounded-2xl border border-line bg-surface shadow-pop ${
          wide ? 'max-w-xl' : 'max-w-sm'
        }`}
      >
        {children}
      </div>
    </div>
  )
}

// ---- Drag-to-reorder list ----
export type DragHandle = ButtonHTMLAttributes<HTMLButtonElement>

export function SortableList<T extends { id: string }>({
  items,
  onReorder,
  children,
  disabled,
}: {
  items: T[]
  onReorder: (ids: string[]) => void
  children: (item: T, handle: DragHandle | undefined) => ReactNode
  disabled?: boolean
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const ids = items.map((i) => i.id)
  if (disabled) return <>{items.map((item) => <div key={item.id}>{children(item, undefined)}</div>)}</>

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return
    onReorder(arrayMove(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))))
  }
  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        {items.map((item) => (
          <SortableItem key={item.id} id={item.id}>
            {(handle) => children(item, handle)}
          </SortableItem>
        ))}
      </SortableContext>
    </DndContext>
  )
}

function SortableItem({ id, children }: { id: string; children: (h: DragHandle) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id })
  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
    position: 'relative',
    zIndex: isDragging ? 10 : undefined,
  }
  return (
    <div ref={setNodeRef} style={style} className={isDragging ? 'scale-[1.01] opacity-90 drop-shadow-xl' : ''}>
      {children({ ...attributes, ...listeners } as unknown as DragHandle)}
    </div>
  )
}

/** Small grip button you press and drag. */
export function GripButton({ handle, className = '' }: { handle: DragHandle; className?: string }) {
  return (
    <button
      type="button"
      {...handle}
      aria-label="Drag to reorder"
      onClick={(e) => e.stopPropagation()}
      className={`cursor-grab touch-none p-1 text-ink-3/60 hover:text-ink-2 active:cursor-grabbing ${className}`}
    >
      <Icon name="grip" className="size-4" />
    </button>
  )
}
