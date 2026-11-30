import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { byOrder, useStore } from './lib/store'
import { todayStr } from './lib/dates'
import { buzz, focusQuickAdd, useUI, visibleRows } from './lib/ui'
import { sync, useSync } from './lib/sync'
import type { View } from './lib/types'
import { Sidebar } from './components/Sidebar'
import { CompletedView, GroupView, TodayView, UpcomingView } from './components/Views'
import { CalendarView } from './components/CalendarView'
import { TaskEditor } from './components/TaskEditor'
import { HelpDialog, SearchDialog } from './components/Search'
import { Icon, type IconName } from './components/ui'
import { ImportDialog } from './components/Import'
import { SelectionBar } from './components/Selection'

export default function App() {
  const view = useStore((s) => s.view)
  const theme = useStore((s) => s.theme)
  const accent = useStore((s) => s.accent)
  const tasks = useStore((s) => s.tasks)
  const { search, help, drawer, importer, set: setUI } = useUI()

  // Light / dark / match device
  useEffect(() => {
    if (theme === 'system') document.documentElement.removeAttribute('data-theme')
    else document.documentElement.dataset.theme = theme
    const dark =
      theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0d0f14' : '#f6f7fb')
  }, [theme])

  // Accent colour (everything accent-coloured follows this one value)
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accent)
  }, [accent])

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
      if (st.editingId || ui.search || ui.help || ui.importer) return
      if (e.key === 'Escape' && ui.selected) return ui.clearSelect()

      // Moving through tasks: j/k or arrows, then x = done, e/Enter = open, t = today, s = select, Delete
      const row = (document.activeElement as HTMLElement | null)?.closest?.('[data-task-id]') as HTMLElement | null
      const rows = visibleRows()
      const move = (d: number) => {
        e.preventDefault()
        const i = row ? rows.indexOf(row) : d > 0 ? -1 : rows.length
        const next = rows[Math.max(0, Math.min(rows.length - 1, i + d))]
        next?.focus()
        next?.scrollIntoView({ block: 'nearest' })
      }
      if (e.key === 'j' || (row && e.key === 'ArrowDown')) return move(1)
      if (e.key === 'k' || (row && e.key === 'ArrowUp')) return move(-1)
      if (row) {
        const id = row.dataset.taskId!
        const i = rows.indexOf(row)
        const refocus = () => setTimeout(() => visibleRows()[Math.min(i, visibleRows().length - 1)]?.focus(), 400)
        if (e.key === 'Enter' || e.key === 'e') {
          e.preventDefault()
          return st.openTask(id)
        }
        if (e.key === 'x' || e.key === ' ') {
          e.preventDefault()
          st.toggleComplete(id)
          return refocus()
        }
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault()
          st.deleteTask(id)
          return refocus()
        }
        if (e.key === 't') return st.setDue(id, todayStr())
        if (e.key === 's') return ui.toggleSelect(id)
      }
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
      else if (e.key === '3') go({ kind: 'calendar' })
      else if (e.key === '4') go({ kind: 'completed' })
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
        <Pager />
        <BottomNav />
      </main>

      <TaskEditor />
      {search && <SearchDialog />}
      {help && <HelpDialog />}
      {importer && <ImportDialog />}
      <SelectionBar />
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
    { label: 'Calendar', icon: 'calendar', active: view.kind === 'calendar', onClick: () => setView({ kind: 'calendar' }) },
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

/** The page for a given tab. */
function ViewPage({ view }: { view: View }) {
  if (view.kind === 'today') return <TodayView />
  if (view.kind === 'upcoming') return <UpcomingView />
  if (view.kind === 'calendar') return <CalendarView />
  if (view.kind === 'completed') return <CompletedView />
  return <GroupView key={view.id} groupId={view.id} />
}

/** Tabs in swipe order: Today, Upcoming, Calendar, Completed, then each group. */
function useTabOrder(): View[] {
  const groups = useStore((s) => s.groups)
  return [
    { kind: 'today' },
    { kind: 'upcoming' },
    { kind: 'calendar' },
    { kind: 'completed' },
    ...[...groups].sort(byOrder).map((g) => ({ kind: 'group' as const, id: g.id })),
  ]
}
const sameView = (a: View, b: View) => a.kind === b.kind && (a.kind !== 'group' || (b.kind === 'group' && a.id === b.id))

/**
 * Swipeable pages (phones). Drag left/right anywhere to slide to the next or
 * previous tab: the page follows your finger and the next one slides in.
 * Swiping right on Today opens your lists. Pull down at the top to sync now.
 */
function Pager() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const signedIn = useSync((s) => s.status !== 'signed-out')
  const order = useTabOrder()
  const idx = Math.max(0, order.findIndex((v) => sameView(v, view)))

  const box = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const puller = useRef<HTMLDivElement>(null)
  const settling = useRef(false)
  const [peek, setPeek] = useState<-1 | 0 | 1>(0)
  const [refreshing, setRefreshing] = useState(false)
  const g = useRef<{
    x: number
    y: number
    dx: number
    dy: number
    mode: '' | 'h' | 'v' | 'none'
    top: boolean
    lastX: number
    lastT: number
    v: number
  } | null>(null)

  const setTrack = (x: number, animate: boolean) => {
    const el = track.current
    if (!el) return
    el.style.transition = animate ? 'transform .28s cubic-bezier(.2,.8,.2,1)' : 'none'
    el.style.transform = x ? `translateX(${x}px)` : ''
  }
  const setPull = (p: number) => {
    const el = puller.current
    if (!el) return
    el.style.height = `${p}px`
    el.style.opacity = String(Math.min(1, p / 55))
    el.style.transition = p ? 'none' : 'height .2s, opacity .2s'
    const icon = el.firstElementChild as HTMLElement | null
    if (icon) icon.style.transform = `rotate(${p * 4}deg)`
  }

  // Tapping a tab in the bottom bar: no slide, just show it from the top.
  useEffect(() => {
    if (!settling.current) box.current?.querySelector<HTMLElement>('[data-page=current]')?.scrollTo(0, 0)
  }, [idx])

  return (
    <div
      ref={box}
      className="relative flex-1 overflow-hidden"
      style={{ touchAction: 'pan-y' }}
      onTouchStart={(e) => {
        const t = e.target as HTMLElement
        if (settling.current || useUI.getState().selected) return
        if (t.closest('input,textarea,select,[role=menu],[role=dialog],[data-no-swipe]')) return
        const cur = box.current?.querySelector<HTMLElement>('[data-page=current]')
        const x = e.touches[0].clientX
        g.current = {
          x,
          y: e.touches[0].clientY,
          dx: 0,
          dy: 0,
          mode: '',
          top: (cur?.scrollTop ?? 0) <= 0,
          lastX: x,
          lastT: e.timeStamp,
          v: 0,
        }
      }}
      onTouchMove={(e) => {
        const s = g.current
        if (!s) return
        const x = e.touches[0].clientX
        s.dx = x - s.x
        s.dy = e.touches[0].clientY - s.y
        if (!s.mode) {
          if (Math.abs(s.dx) > 10 && Math.abs(s.dx) > Math.abs(s.dy) * 1.2) s.mode = 'h'
          else if (signedIn && s.top && s.dy > 10 && s.dy > Math.abs(s.dx)) s.mode = 'v'
          else if (Math.abs(s.dx) > 10 || Math.abs(s.dy) > 10) s.mode = 'none'
        }
        if (s.mode === 'h') {
          const dir = s.dx < 0 ? 1 : -1
          const hasNext = !!order[idx + dir]
          if (hasNext && peek !== dir) setPeek(dir)
          setTrack(hasNext ? s.dx : s.dx * 0.25, false)
          const dt = e.timeStamp - s.lastT
          if (dt > 0) s.v = (x - s.lastX) / dt
          s.lastX = x
          s.lastT = e.timeStamp
        }
        if (s.mode === 'v') setPull(Math.min(80, s.dy * 0.45))
      }}
      onTouchEnd={() => {
        const s = g.current
        g.current = null
        if (!s) return
        if (s.mode === 'h') {
          const width = box.current?.clientWidth ?? window.innerWidth
          const dir = s.dx < 0 ? 1 : -1
          const target = order[idx + dir]
          const flick = Math.abs(s.v) > 0.45 && Math.abs(s.dx) > 30 && Math.sign(s.v) === Math.sign(s.dx)
          if (target && (Math.abs(s.dx) > width * 0.28 || flick)) {
            settling.current = true
            buzz(8)
            setTrack(-dir * width, true)
            setTimeout(() => {
              flushSync(() => {
                setView(target)
                setPeek(0)
              })
              setTrack(0, false)
              box.current?.querySelector<HTMLElement>('[data-page=current]')?.scrollTo(0, 0)
              settling.current = false
            }, 280)
          } else {
            setTrack(0, true)
            setTimeout(() => setPeek(0), 280)
            if (!target && dir === -1 && s.dx > 70) useUI.getState().set({ drawer: true })
          }
        }
        if (s.mode === 'v' && s.dy * 0.45 > 55) {
          buzz()
          setRefreshing(true)
          sync().finally(() => setTimeout(() => setRefreshing(false), 500))
        }
        setPull(0)
      }}
    >
      <div ref={track} className="absolute inset-0 will-change-transform">
        <div data-page="current" className="absolute inset-0 overflow-x-hidden overflow-y-auto">
          <div ref={puller} className="flex h-0 items-end justify-center overflow-hidden opacity-0 md:hidden">
            <span className="mb-2 grid size-8 place-items-center rounded-full bg-surface text-accent shadow-card">
              <Icon name="repeat" className="size-4" />
            </span>
          </div>
          {refreshing && (
            <div className="anim-fade flex justify-center pt-3 md:hidden">
              <span className="rounded-full bg-surface px-3 py-1 text-xs text-ink-2 shadow-card">Syncing…</span>
            </div>
          )}
          <ViewPage view={view} />
        </div>
        {peek !== 0 && order[idx + peek] && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-y-0 w-full overflow-hidden"
            style={{ left: `${peek * 100}%` }}
          >
            <ViewPage view={order[idx + peek]} />
          </div>
        )}
      </div>
    </div>
  )
}
