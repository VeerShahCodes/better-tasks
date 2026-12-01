// Temporary screen state (not saved): which pop-ups are open and which tasks
// are selected.
import { create } from 'zustand'

interface UIState {
  search: boolean
  help: boolean
  drawer: boolean
  importer: boolean
  /** Selected task ids while in "select" mode, or null when not selecting. */
  selected: string[] | null
  set: (patch: Partial<Pick<UIState, 'search' | 'help' | 'drawer' | 'importer'>>) => void
  toggleSelect: (id: string) => void
  selectMany: (ids: string[]) => void
  clearSelect: () => void
}

export const useUI = create<UIState>((set) => ({
  search: false,
  help: false,
  drawer: false,
  importer: false,
  selected: null,
  set: (patch) => set(patch),
  toggleSelect: (id) =>
    set((s) => {
      const cur = s.selected ?? []
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
      return { selected: next.length ? next : null }
    }),
  selectMany: (ids) => set({ selected: ids.length ? ids : null }),
  clearSelect: () => set({ selected: null }),
}))

/** Put the cursor in the "Add a task" bar. */
export function focusQuickAdd() {
  const el = document.getElementById('quick-add') as HTMLInputElement | null
  el?.focus()
}

/** A tiny vibration on phones that support it (Android). */
export function buzz(ms: number | number[] = 12) {
  try {
    navigator.vibrate?.(ms)
  } catch {
    /* not supported */
  }
}

/** Task rows currently on screen, top to bottom. */
export const visibleRows = () => [...document.querySelectorAll<HTMLElement>('[data-page=current] [data-task-id]')]
