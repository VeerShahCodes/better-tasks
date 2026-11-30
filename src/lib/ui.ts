// Temporary screen state (not saved): which pop-ups are open.
import { create } from 'zustand'

export const useUI = create<{
  search: boolean
  help: boolean
  drawer: boolean
  set: (patch: Partial<{ search: boolean; help: boolean; drawer: boolean }>) => void
}>((set) => ({
  search: false,
  help: false,
  drawer: false,
  set: (patch) => set(patch),
}))

/** Put the cursor in the "Add a task" bar. */
export function focusQuickAdd() {
  const el = document.getElementById('quick-add') as HTMLInputElement | null
  el?.focus()
}
