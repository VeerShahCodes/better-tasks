// The app's single data store. Everything is saved to the device's
// localStorage automatically (the `persist` wrapper), and sync.ts copies
// changes to and from Supabase.
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { formatDue, nextOccurrence, todayStr } from './dates'
import { GROUP_COLORS, type Group, type GroupSort, type Priority, type Task, type View } from './types'

const now = () => new Date().toISOString()

// crypto.randomUUID only exists on https/localhost, so keep a fallback.
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)

export const defaultGroups = (): Group[] => [
  { id: uid(), name: 'Daily activities', order: 0, color: GROUP_COLORS[0] },
  { id: uid(), name: 'Deadlines', order: 1, color: GROUP_COLORS[3] },
]

export type NewTask = Partial<Task> & { title: string; groupId: string }
export type Theme = 'system' | 'light' | 'dark'

interface Toast {
  id: number
  message: string
  canUndo: boolean
}

interface State {
  groups: Group[]
  tasks: Task[]
  view: View
  theme: Theme
  accent: string
  /** Show your Google Calendar events in the app. */
  showEvents: boolean
  /** Google calendars you've chosen not to show. */
  hiddenCalendars: string[]
  editingId: string | null
  toast: Toast | null

  setView: (view: View) => void
  setTheme: (theme: Theme) => void
  setAccent: (accent: string) => void
  setShowEvents: (show: boolean) => void
  toggleCalendar: (id: string) => void
  openTask: (id: string | null) => void
  /** Show a message. Pass `undoable` to offer an Undo button that restores the data from before. */
  showToast: (message: string, undoable?: boolean) => void
  dismissToast: () => void
  undo: () => void

  addGroup: (name: string) => string
  updateGroup: (id: string, patch: Partial<Pick<Group, 'name' | 'color' | 'sort'>>) => void
  renameGroup: (id: string, name: string) => void
  setGroupSort: (id: string, sort: GroupSort) => void
  deleteGroup: (id: string) => void
  reorderGroups: (ids: string[]) => void

  addTask: (t: NewTask) => string
  updateTask: (id: string, patch: Partial<Task>) => void
  setDue: (id: string, dueDate: string | null) => void
  setPriority: (id: string, priority: Priority) => void
  toggleComplete: (id: string) => void
  deleteTask: (id: string) => void
  duplicateTask: (id: string) => string | null
  deleteCompleted: (groupId?: string) => void
  rescheduleOverdue: () => void
  reorderTasks: (ids: string[]) => void

  completeMany: (ids: string[]) => void
  deleteMany: (ids: string[]) => void
  updateMany: (ids: string[], patch: Partial<Task>, message: string) => void
  moveMany: (ids: string[], groupId: string) => void

  importData: (data: { groups: Group[]; tasks: Task[] }) => void
  /** Add imported groups and tasks (from Google Tasks) on top of what's here. */
  addImported: (groups: Group[], tasks: Task[]) => void
}

// The data as it was just before the last undoable action.
let undoSnapshot: { groups: Group[]; tasks: Task[] } | null = null
let toastTimer: ReturnType<typeof setTimeout> | undefined
let toastId = 0

export const useStore = create<State>()(
  persist(
    (set, get) => {
      /** Remember the current data so the next toast can offer Undo. */
      const snapshot = () => {
        const { groups, tasks } = get()
        undoSnapshot = { groups, tasks }
      }

      return {
        groups: defaultGroups(),
        tasks: [],
        view: { kind: 'today' },
        theme: 'system',
        accent: '#4f6cf7',
        showEvents: true,
        hiddenCalendars: [],
        editingId: null,
        toast: null,

        setView: (view) => set({ view }),
        setTheme: (theme) => set({ theme }),
        setAccent: (accent) => set({ accent }),
        setShowEvents: (showEvents) => set({ showEvents }),
        toggleCalendar: (id) =>
          set((s) => ({
            hiddenCalendars: s.hiddenCalendars.includes(id)
              ? s.hiddenCalendars.filter((x) => x !== id)
              : [...s.hiddenCalendars, id],
          })),
        openTask: (editingId) => set({ editingId }),
        showToast: (message, undoable = false) => {
          clearTimeout(toastTimer)
          if (!undoable) undoSnapshot = null
          set({ toast: { id: ++toastId, message, canUndo: undoable } })
          toastTimer = setTimeout(() => set({ toast: null }), undoable ? 7000 : 3000)
        },
        dismissToast: () => set({ toast: null }),
        undo: () => {
          if (!undoSnapshot) return
          set({ ...undoSnapshot, toast: null })
          undoSnapshot = null
        },

        // ---- Groups ----
        addGroup: (name) => {
          const id = uid()
          set((s) => ({
            groups: [
              ...s.groups,
              { id, name, order: s.groups.length, color: GROUP_COLORS[s.groups.length % GROUP_COLORS.length] },
            ],
          }))
          return id
        },
        updateGroup: (id, patch) => set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, ...patch } : g)) })),
        renameGroup: (id, name) => get().updateGroup(id, { name }),
        setGroupSort: (id, sort) => get().updateGroup(id, { sort }),
        deleteGroup: (id) => {
          const name = get().groups.find((g) => g.id === id)?.name
          snapshot()
          set((s) => ({
            groups: s.groups.filter((g) => g.id !== id),
            tasks: s.tasks.filter((t) => t.groupId !== id),
            view: s.view.kind === 'group' && s.view.id === id ? { kind: 'today' } : s.view,
          }))
          get().showToast(`Deleted "${name}"`, true)
        },
        reorderGroups: (ids) => set((s) => ({ groups: s.groups.map((g) => ({ ...g, order: ids.indexOf(g.id) })) })),

        // ---- Tasks ----
        addTask: (t) => {
          const id = uid()
          const parentId = t.parentId ?? null
          set((s) => {
            const siblings = s.tasks.filter((x) => x.groupId === t.groupId && x.parentId === parentId)
            const orders = siblings.map((x) => x.order)
            // New tasks go on top; new subtasks go at the bottom.
            const order = parentId ? Math.max(0, ...orders) + 1 : Math.min(0, ...orders) - 1
            const task: Task = {
              notes: '',
              dueDate: null,
              dueTime: null,
              progress: 0,
              autoProgress: false,
              completed: false,
              completedAt: null,
              recurrence: null,
              priority: 0,
              ...t,
              id,
              parentId,
              order,
              createdAt: now(),
              updatedAt: now(),
            }
            return { tasks: [...s.tasks, task] }
          })
          return id
        },

        updateTask: (id, patch) =>
          set((s) => ({
            tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...patch, updatedAt: now() } : t)),
          })),

        setDue: (id, dueDate) => {
          snapshot()
          get().updateTask(id, { dueDate, ...(dueDate ? {} : { dueTime: null, endTime: null, recurrence: null }) })
          get().showToast(dueDate ? `Moved to ${formatDue(dueDate, null).label}` : 'Date removed', true)
        },

        setPriority: (id, priority) => get().updateTask(id, { priority }),

        toggleComplete: (id) => {
          const task = get().tasks.find((t) => t.id === id)
          if (!task) return
          snapshot()
          // Completing a repeating task moves it to its next date instead.
          if (!task.completed && task.recurrence && !task.parentId) {
            const next = nextOccurrence(task.dueDate ?? todayStr(), task.recurrence)
            set((s) => ({
              tasks: s.tasks.map((t) =>
                t.id === id
                  ? { ...t, dueDate: next, progress: 0, updatedAt: now() }
                  : t.parentId === id
                    ? { ...t, completed: false, completedAt: null, updatedAt: now() }
                    : t,
              ),
            }))
            get().showToast(`Nice! Next due ${formatDue(next, null).label}`, true)
            return
          }
          const completed = !task.completed
          get().updateTask(id, { completed, completedAt: completed ? now() : null })
          if (!task.parentId) get().showToast(completed ? 'Task completed' : 'Marked not done', true)
        },

        deleteTask: (id) => {
          const task = get().tasks.find((t) => t.id === id)
          snapshot()
          set((s) => ({
            tasks: s.tasks.filter((t) => t.id !== id && t.parentId !== id),
            editingId: s.editingId === id ? null : s.editingId,
          }))
          if (task && !task.parentId) get().showToast('Task deleted', true)
        },

        duplicateTask: (id) => {
          const src = get().tasks.find((t) => t.id === id)
          if (!src) return null
          const copyId = uid()
          const stamp = now()
          set((s) => {
            const subs = s.tasks.filter((t) => t.parentId === id)
            const copy: Task = {
              ...src,
              id: copyId,
              title: `${src.title} (copy)`,
              completed: false,
              completedAt: null,
              order: src.order - 0.5,
              createdAt: stamp,
              updatedAt: stamp,
            }
            const subCopies = subs.map((t) => ({ ...t, id: uid(), parentId: copyId, createdAt: stamp, updatedAt: stamp }))
            return { tasks: [...s.tasks, copy, ...subCopies] }
          })
          get().showToast('Task duplicated')
          return copyId
        },

        deleteCompleted: (groupId) => {
          snapshot()
          set((s) => {
            const gone = new Set(
              s.tasks
                .filter((t) => (!groupId || t.groupId === groupId) && !t.parentId && t.completed)
                .map((t) => t.id),
            )
            return { tasks: s.tasks.filter((t) => !gone.has(t.id) && !gone.has(t.parentId ?? '')) }
          })
          get().showToast('Completed tasks cleared', true)
        },

        rescheduleOverdue: () => {
          const today = todayStr()
          snapshot()
          let n = 0
          set((s) => ({
            tasks: s.tasks.map((t) => {
              if (t.parentId || t.completed || !t.dueDate || t.dueDate >= today) return t
              n++
              return { ...t, dueDate: today, updatedAt: now() }
            }),
          }))
          get().showToast(`Moved ${n} task${n === 1 ? '' : 's'} to today`, true)
        },

        reorderTasks: (ids) =>
          set((s) => ({
            tasks: s.tasks.map((t) => (ids.includes(t.id) ? { ...t, order: ids.indexOf(t.id) } : t)),
          })),

        // ---- Several tasks at once (all undoable) ----
        completeMany: (ids) => {
          snapshot()
          const stamp = now()
          set((s) => ({
            tasks: s.tasks.map((t) => {
              if (!ids.includes(t.id) || t.completed) return t
              // Repeating tasks move to their next date instead of finishing.
              if (t.recurrence && !t.parentId) {
                return { ...t, dueDate: nextOccurrence(t.dueDate ?? todayStr(), t.recurrence), progress: 0, updatedAt: stamp }
              }
              return { ...t, completed: true, completedAt: stamp, updatedAt: stamp }
            }),
          }))
          get().showToast(`Completed ${ids.length} task${ids.length === 1 ? '' : 's'}`, true)
        },
        deleteMany: (ids) => {
          snapshot()
          set((s) => ({ tasks: s.tasks.filter((t) => !ids.includes(t.id) && !ids.includes(t.parentId ?? '')) }))
          get().showToast(`Deleted ${ids.length} task${ids.length === 1 ? '' : 's'}`, true)
        },
        updateMany: (ids, patch, message) => {
          snapshot()
          const stamp = now()
          set((s) => ({ tasks: s.tasks.map((t) => (ids.includes(t.id) ? { ...t, ...patch, updatedAt: stamp } : t)) }))
          get().showToast(message, true)
        },
        moveMany: (ids, groupId) => {
          snapshot()
          const stamp = now()
          set((s) => ({
            tasks: s.tasks.map((t) =>
              ids.includes(t.id) || ids.includes(t.parentId ?? '') ? { ...t, groupId, updatedAt: stamp } : t,
            ),
          }))
          get().showToast(`Moved to ${get().groups.find((g) => g.id === groupId)?.name}`, true)
        },

        importData: ({ groups, tasks }) => set({ groups, tasks, view: { kind: 'today' }, editingId: null }),
        addImported: (groups, tasks) => {
          snapshot()
          set((s) => ({ groups: [...s.groups, ...groups], tasks: [...s.tasks, ...tasks] }))
          get().showToast(`Imported ${tasks.length} task${tasks.length === 1 ? '' : 's'}`, true)
        },
      }
    },
    {
      name: 'better-tasks',
      version: 1,
      // Only save the data and settings, not temporary UI state.
      partialize: (s) => ({ groups: s.groups, tasks: s.tasks, view: s.view, theme: s.theme, accent: s.accent, showEvents: s.showEvents, hiddenCalendars: s.hiddenCalendars }),
    },
  ),
)

// ---- Small helpers used by the UI ----
export const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order

export const subtasksOf = (tasks: Task[], id: string) => tasks.filter((t) => t.parentId === id).sort(byOrder)

/** The progress to show: 100 when done, from subtasks if chosen, else the manual value. */
export function effectiveProgress(task: Task, tasks: Task[]): number {
  if (task.completed) return 100
  if (task.autoProgress) {
    const subs = subtasksOf(tasks, task.id)
    if (subs.length) return Math.round((100 * subs.filter((s) => s.completed).length) / subs.length)
  }
  return task.progress
}

/** A group's colour; groups made before colours existed get a stable one from their id. */
export const groupColor = (g: Group | undefined, _index?: number) => {
  if (!g) return GROUP_COLORS[0]
  if (g.color) return g.color
  let h = 0
  for (const ch of g.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return GROUP_COLORS[h % GROUP_COLORS.length]
}

/** Sort: earliest due first (no date last), then by time, then manual order. */
export const byDue = (a: Task, b: Task) =>
  (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999') ||
  (a.dueTime ?? '99').localeCompare(b.dueTime ?? '99') ||
  a.order - b.order

export const byPriority = (a: Task, b: Task) => (b.priority ?? 0) - (a.priority ?? 0) || byDue(a, b)
