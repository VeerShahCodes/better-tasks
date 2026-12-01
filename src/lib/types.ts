// All the data shapes the app uses. Dates are stored as plain strings so they
// are easy to save locally and to send to the database (Supabase).
// New fields are optional so older saved data keeps working.

export type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface Recurrence {
  freq: Freq
  interval: number // "every N days/weeks/..."
  weekdays?: number[] // weekly only: 0 = Sunday ... 6 = Saturday
}

export type GroupSort = 'manual' | 'due' | 'priority'

export interface Group {
  id: string
  name: string
  order: number
  color?: string // one of GROUP_COLORS
  sort?: GroupSort
}

/** 0 = none, 1 = low, 2 = medium, 3 = high */
export type Priority = 0 | 1 | 2 | 3

export interface Task {
  id: string
  groupId: string
  parentId: string | null // set for subtasks
  title: string
  notes: string
  dueDate: string | null // 'yyyy-MM-dd'
  dueTime: string | null // 'HH:mm'
  /** Optional end time on the same day ('HH:mm'), so a task can work like an event. */
  endTime?: string | null
  progress: number // 0-100, set by hand
  autoProgress: boolean // true = compute progress from subtasks
  completed: boolean
  completedAt: string | null
  recurrence: Recurrence | null
  priority?: Priority
  /** Minutes before the due time to notify (via Google Calendar); null = no reminder. */
  reminder?: number | null
  order: number
  createdAt: string
  updatedAt: string
}

export type View =
  | { kind: 'today' }
  | { kind: 'upcoming' }
  | { kind: 'calendar' }
  | { kind: 'completed' }
  | { kind: 'group'; id: string }

export const GROUP_COLORS = ['#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#64748b']

/** Accent colours you can pick in the sidebar. */
export const ACCENTS: { name: string; color: string }[] = [
  { name: 'Indigo', color: '#4f6cf7' },
  { name: 'Blue', color: '#2f80ed' },
  { name: 'Purple', color: '#8b5cf6' },
  { name: 'Pink', color: '#e84393' },
  { name: 'Red', color: '#e5484d' },
  { name: 'Orange', color: '#f2711c' },
  { name: 'Green', color: '#16a34a' },
  { name: 'Teal', color: '#0d9488' },
]

export const PRIORITY_COLORS: Record<Priority, string> = { 0: '', 1: '#3b82f6', 2: '#f59e0b', 3: '#ef4444' }
export const PRIORITY_LABELS: Record<Priority, string> = { 0: 'None', 1: 'Low', 2: 'Medium', 3: 'High' }
