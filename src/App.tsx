import { useEffect } from 'react'
import { useStore } from './lib/store'
import { todayStr } from './lib/dates'
import { focusQuickAdd, useUI } from './lib/ui'
import type { View } from './lib/types'
import { Sidebar } from './components/Sidebar'
import { CompletedView, GroupView, TodayView, UpcomingView } from './components/Views'
import { TaskEditor } from './components/TaskEditor'
import { HelpDialog, SearchDialog } from './components/Search'
import { Icon, type IconName } from './components/ui'

export default function App() {
  const view = useStore((s) => s.view)
  const theme = useStore((s) => s.theme)
  const tasks = useStore((s) => s.tasks)
  const { search, help, drawer, set: setUI } = useUI()

  // Light / dark / match device
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.dataset.theme = theme
    const dark =
      theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d0f14' : '#f6f7fb')
  }, [theme])

  // Number on the home-screen icon: tasks due today or overdue (installed app only).
  useEffect(() => {
    const today = todayStr()
    const n = tasks.filter((t) => !t.parentId && !t.completed && t.dueDate && t.dueDate <= today).length
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }
    ;(n ? nav.setAppBadge?.(n) : nav.clearAppBadge?.())?.catch(() => {})
  }, [tasks])

  // After connecting Google Calendar, Google sends you back with ?calendar=...
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const result = params.get('calendar')
    if (!result) return
    const messages: Record<string, string> = {
      connected: 'Google Calendar connected. Your tasks are being added now.',
      cancelled: 'Google Calendar was not connected.',
      'missing-permission': 'Please tick the calendar permission on Google’s page and try again.',
      error: 'Could not connect Google Calendar. Please try again.',
    }
    useStore.getState().showToast(messages[result] ?? messages.error)
    window.history.replaceState(null, '', window.location.pathname)
  }, [])

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      const typing = el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        setUI({ search: true })
        return
      }
      if (mod && e.key.toLowerCase() === 'z' && !typing && useStore.getState().toast?.canUndo) {
        e.preventDefault()
        useStore.getState().undo()
        return
      }
      if (typing || mod || e.altKey) return
      const st = useStore.getState()
      const ui = useUI.getState()
      if (st.editingId || ui.search || ui.help) return
      const go = (v: View) => {
        e.preventDefault()
        st.setView(v)
      }
      if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
        setUI({ help: true })
      } else if (e.key === 'n' || e.key === 'q') {
        e.preventDefault()
        focusQuickAdd()
      } else if (e.key === '/') {
        e.preventDefault()
        setUI({ search: true })
      } else if (e.key === '1') go({ kind: 'today' })
      else if (e.key === '2') go({ kind: 'upcoming' })
      else if (e.key === '3') go({ kind: 'completed' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setUI])

  return (
    <div className="flex h-dvh bg-bg text-ink">
      {/* Sidebar: always visible on desktop */}
      <aside className="hidden w-72 shrink-0 border-r border-line bg-surface md:block">
        <Sidebar />
      </aside>

      {/* Sidebar: slide-in drawer on phones */}
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="anim-fade absolute inset-0 bg-overlay" onClick={() => setUI({ drawer: false })} />
          <aside className="anim-rise absolute inset-y-0 left-0 w-[82%] max-w-80 border-r border-line bg-surface shadow-pop">
            <Sidebar onNavigate={() => setUI({ drawer: false })} />
          </aside>
        </div>
      )}

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto">
          {view.kind === 'today' && <TodayView />}
          {view.kind === 'upcoming' && <UpcomingView />}
          {view.kind === 'completed' && <CompletedView />}
          {view.kind === 'group' && <GroupView key={view.id} groupId={view.id} />}
        </div>
        <BottomNav />
      </main>

      <TaskEditor />
      {search && <SearchDialog />}
      {help && <HelpDialog />}
      <Toast />
    </div>
  )
}

/** Tab bar along the bottom on phones. */
function BottomNav() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const tasks = useStore((s) => s.tasks)
  const setUI = useUI((s) => s.set)
  const today = todayStr()
  const dueCount = tasks.filter((t) => !t.parentId && !t.completed && t.dueDate && t.dueDate <= today).length

  const tabs: { label: string; icon: IconName; active: boolean; onClick: () => void; badge?: number }[] = [
    { label: 'Today', icon: 'sun', active: view.kind === 'today', onClick: () => setView({ kind: 'today' }), badge: dueCount },
    { label: 'Upcoming', icon: 'upcoming', active: view.kind === 'upcoming', onClick: () => setView({ kind: 'upcoming' }) },
    { label: 'Search', icon: 'search', active: false, onClick: () => setUI({ search: true }) },
    { label: 'Done', icon: 'done', active: view.kind === 'completed', onClick: () => setView({ kind: 'completed' }) },
    { label: 'Lists', icon: 'menu', active: view.kind === 'group', onClick: () => setUI({ drawer: true }) },
  ]

  return (
    <nav className="flex border-t border-line bg-surface/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg md:hidden">
      {tabs.map((t) => (
        <button
          key={t.label}
          type="button"
          onClick={t.onClick}
          className={`relative flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium transition-colors ${
            t.active ? 'text-accent-text' : 'text-ink-3'
          }`}
        >
          <Icon name={t.icon} className="size-[22px]" />
          {t.label}
          {!!t.badge && (
            <span className="absolute top-1 left-1/2 ml-2 min-w-4 rounded-full bg-danger px-1 text-[10px] leading-4 text-white">
              {t.badge}
            </span>
          )}
        </button>
      ))}
    </nav>
  )
}

/** Message at the bottom of the screen, with Undo when it applies. */
function Toast() {
  const toast = useStore((s) => s.toast)
  const undo = useStore((s) => s.undo)
  const dismiss = useStore((s) => s.dismissToast)
  if (!toast) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-[60] flex justify-center px-4 md:bottom-8">
      <div
        key={toast.id}
        className="anim-rise pointer-events-auto flex max-w-md items-center gap-3 rounded-2xl bg-ink py-2.5 pr-2 pl-4 text-sm text-bg shadow-pop"
      >
        <span className="min-w-0 flex-1">{toast.message}</span>
        {toast.canUndo && (
          <button type="button" onClick={undo} className="rounded-lg px-2.5 py-1 font-semibold text-accent hover:bg-white/10">
            Undo
          </button>
        )}
        <button type="button" onClick={dismiss} className="grid size-7 place-items-center rounded-lg opacity-60 hover:opacity-100" aria-label="Dismiss">
          <Icon name="x" className="size-4" />
        </button>
      </div>
    </div>
  )
}
