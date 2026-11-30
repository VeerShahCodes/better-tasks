import { useState } from 'react'
import { useStore } from './lib/store'
import { Sidebar } from './components/Sidebar'
import { GroupView, TodayView } from './components/Views'
import { TaskEditor } from './components/TaskEditor'
import { Icon } from './components/ui'

export default function App() {
  const view = useStore((s) => s.view)
  const toast = useStore((s) => s.toast)
  const [drawer, setDrawer] = useState(false)

  return (
    <div className="flex h-dvh">
      {/* Sidebar: always visible on desktop */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-200 bg-white md:block">
        <Sidebar />
      </aside>

      {/* Sidebar: slide-in drawer on phones */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-slate-900/30" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-white shadow-xl">
            <Sidebar onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-slate-200 bg-white px-2 pt-[env(safe-area-inset-top)] md:hidden">
          <button
            type="button"
            onClick={() => setDrawer(true)}
            className="grid size-11 place-items-center rounded-lg text-slate-600"
            aria-label="Open menu"
          >
            <Icon name="menu" />
          </button>
          <span className="font-semibold">Better Tasks</span>
        </header>

        <div className="flex-1 overflow-y-auto">
          {view.kind === 'today' ? <TodayView /> : <GroupView groupId={view.id} />}
        </div>
      </main>

      <TaskEditor />

      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4">
          <div className="rounded-xl bg-slate-900 px-4 py-2.5 text-sm text-white shadow-lg">{toast}</div>
        </div>
      )}
    </div>
  )
}
