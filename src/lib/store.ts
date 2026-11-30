// The app's single data store. Everything is saved to the device's
// localStorage automatically (the `persist` wrapper). In phase 2 this is the
// one file that changes to talk to Supabase.
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { formatDue, nextOccurrence, todayStr } from './dates'
import type { Group, Task, View } from './types'

const now = () => new Date().toISOString()

// crypto.randomUUID only exists on https/localhost, so keep a fallback.
export const uid = () =>
  globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2)

export const defaultGroups = (): Group[] => [
  { id: uid(), name: 'Daily activities', order: 0 },
  { id: uid(), name: 'Deadlines', order: 1 },
]

export type NewTask = Partial<Task> & { title: string; groupId: string }

interface State {
  groups: Group[]
  tasks: Task[]
  view: View
  editingId: string | null
  toast: string | null

  setView: (view: View) => void
  openTask: (id: string | null) => void
  showToast: (msg: string) => void

  addGroup: (name: string) => string
  renameGroup: (id: string, name: string) => void
  deleteGroup: (id: string) => void
  reorderGroups: (ids: string[]) => void

  addTask: (t: NewTask) => string
  updateTask: (id: string, patch: Partial<Task>) => void
  toggleComplete: (id: string) => void
  deleteTask: (id: string) => void
  deleteCompleted: (groupId: string) => void
  reorderTasks: (ids: string[]) => void

  importData: (data: { groups: Group[]; tasks: Task[] }) => void
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      groups: defaultGroups(),
      tasks: [],
      view: { kind: 'today' },
      editingId: null,
      toast: null,

      setView: (view) => set({ view }),
      openTask: (editingId) => set({ editingId }),
      showToast: (toast) => {
        clearTimeout(toastTimer)
        set({ toast })
        toastTimer = setTimeout(() => set({ toast: null }), 2500)
      },

      // ---- Groups ----
      addGroup: (name) => {
        const id = uid()
        set((s) => ({ groups: [...s.groups, { id, name, order: s.groups.length }] }))
        return id
      },
      renameGroup: (id, name) =>
        set((s) => ({ groups: s.groups.map((g) => (g.id === id ? { ...g, name } : g)) })),
      deleteGroup: (id) =>
        set((s) => ({
          groups: s.groups.filter((g) => g.id !== id),
          tasks: s.tasks.filter((t) => t.groupId !== id),
          view: s.view.kind === 'group' && s.view.id === id ? { kind: 'today' } : s.view,
        })),
      reorderGroups: (ids) =>
        set((s) => ({ groups: s.groups.map((g) => ({ ...g, order: ids.indexOf(g.id) })) })),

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

      toggleComplete: (id) => {
        const task = get().tasks.find((t) => t.id === id)
        if (!task) return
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
          get().showToast(`Nice! Next due ${formatDue(next, null).label}`)
          return
        }
        const completed = !task.completed
        get().updateTask(id, { completed, completedAt: completed ? now() : null })
      },

      deleteTask: (id) =>
        set((s) => ({
          tasks: s.tasks.filter((t) => t.id !== id && t.parentId !== id),
          editingId: s.editingId === id ? null : s.editingId,
        })),

      deleteCompleted: (groupId) =>
        set((s) => {
          const gone = new Set(
            s.tasks.filter((t) => t.groupId === groupId && !t.parentId && t.completed).map((t) => t.id),
          )
          return { tasks: s.tasks.filter((t) => !gone.has(t.id) && !gone.has(t.parentId ?? '')) }
        }),

      reorderTasks: (ids) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (ids.includes(t.id) ? { ...t, order: ids.indexOf(t.id) } : t)),
        })),

      importData: ({ groups, tasks }) => set({ groups, tasks, view: { kind: 'today' }, editingId: null }),
    }),
    {
      name: 'better-tasks',
      version: 1,
      // Only save the data, not temporary UI state.
      partialize: (s) => ({ groups: s.groups, tasks: s.tasks, view: s.view }),
    },
  ),
)

// ---- Small helpers used by the UI ----
export const byOrder = (a: { order: number }, b: { order: number }) => a.order - b.order

export const subtasksOf = (tasks: Task[], id: string) =>
  tasks.filter((t) => t.parentId === id).sort(byOrder)

/** The progress to show: 100 when done, from subtasks if chosen, else the manual value. */
export function effectiveProgress(task: Task, tasks: Task[]): number {
  if (task.completed) return 100
  if (task.autoProgress) {
    const subs = subtasksOf(tasks, task.id)
    if (subs.length) return Math.round((100 * subs.filter((s) => s.completed).length) / subs.length)
  }
  return task.progress
}
