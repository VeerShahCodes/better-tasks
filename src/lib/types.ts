// All the data shapes the app uses. Dates are stored as plain strings so they
// are easy to save locally now and to send to a database (Supabase) later.

export type Freq = 'daily' | 'weekly' | 'monthly' | 'yearly'

export interface Recurrence {
  freq: Freq
  interval: number // "every N days/weeks/..."
  weekdays?: number[] // weekly only: 0 = Sunday ... 6 = Saturday
}

export interface Group {
  id: string
  name: string
  order: number
}

export interface Task {
  id: string
  groupId: string
  parentId: string | null // set for subtasks
  title: string
  notes: string
  dueDate: string | null // 'yyyy-MM-dd'
  dueTime: string | null // 'HH:mm'
  progress: number // 0-100, set by hand
  autoProgress: boolean // true = compute progress from subtasks
  completed: boolean
  completedAt: string | null
  recurrence: Recurrence | null
  order: number
  createdAt: string
  updatedAt: string
}

export type View = { kind: 'today' } | { kind: 'group'; id: string }
