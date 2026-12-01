import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { byOrder, groupColor, useStore } from './lib/store'
import { todayStr } from './lib/dates'
import { buzz, focusQuickAdd, useUI, visibleRows } from './lib/ui'
import { pagerNav, pagerPos, rubber, spring } from './lib/motion'
import { sync, useSync } from './lib/sync'
import { loadEvents, useEvents } from './lib/events'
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
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0b0c0f' : '#f5f6f8')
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
    if (result === 'connected') loadEvents()
  }, [])

  // Your Google Calendar events: load on start, and again when you come back to the app.
  const signedIn = useSync((s) => s.status !== 'signed-out')
  useEffect(() => {
    if (!signedIn) return
    loadEvents()
    const refresh = () => {
      if (document.visibilityState === 'visible' && Date.now() - useEvents.getState().loadedAt > 5 * 60_000) loadEvents()
    }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [signedIn])

  // Phone back button / back gesture closes whatever is open instead of leaving the app.
  const editingId = useStore((s) => s.editingId)
  const selected = useUI((s) => s.selected)
  const overlayOpen = !!editingId || drawer || search || help || importer || !!selected
  const pushed = useRef(false)
  useEffect(() => {
    if (overlayOpen && !pushed.current) {
      window.history.pushState({ overlay: true }, '')
      pushed.current = true
    } else if (!overlayOpen && pushed.current) {
      pushed.current = false
      window.history.back()
    }
  }, [overlayOpen])
  useEffect(() => {
    const onPop = () => {
      if (!pushed.current) return
      pushed.current = false
      const ui = useUI.getState()
      const st = useStore.getState()
      if (st.editingId) st.openTask(null)
      else if (ui.search || ui.help || ui.importer) ui.set({ search: false, help: false, importer: false })
      else if (ui.drawer) ui.set({ drawer: false })
      else if (ui.selected) ui.clearSelect()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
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
      {drawer && <Drawer />}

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

/** Re-render only when the nearest tab changes while the pager moves. */
function useNearestTab() {
  const [n, setN] = useState(() => Math.round(pagerPos.get()))
  useEffect(() => pagerPos.subscribe((p) => setN(Math.round(p))), [])
  return n
}

/**
 * Tab bar along the bottom on phones. A highlight slides under the icons as
 * you swipe between pages, and the tab you're heading to lights up.
 */
function BottomNav() {
  const tasks = useStore((s) => s.tasks)
  const setUI = useUI((s) => s.set)
  const today = todayStr()
  const dueCount = tasks.filter((t) => !t.parentId && !t.completed && t.dueDate && t.dueDate <= today).length
  const nearest = Math.min(4, useNearestTab())
  const pill = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const place = (p: number) => {
      if (pill.current) pill.current.style.transform = `translateX(${Math.max(0, Math.min(4, p)) * 100}%)`
    }
    place(pagerPos.get())
    return pagerPos.subscribe(place)
  }, [])

  const tabs: { label: string; icon: IconName; onClick: () => void; badge?: number }[] = [
    { label: 'Today', icon: 'sun', onClick: () => pagerNav.goTo?.(0), badge: dueCount },
    { label: 'Upcoming', icon: 'upcoming', onClick: () => pagerNav.goTo?.(1) },
    { label: 'Calendar', icon: 'calendar', onClick: () => pagerNav.goTo?.(2) },
    { label: 'Done', icon: 'done', onClick: () => pagerNav.goTo?.(3) },
    { label: 'Lists', icon: 'menu', onClick: () => setUI({ drawer: true }) },
  ]

  return (
    <nav className="relative border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden">
      <div className="relative flex px-1.5">
        {/* The sliding highlight */}
        <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1.5 w-[calc((100%-0.75rem)/5)] will-change-transform" ref={pill}>
          <span className="absolute inset-x-2 top-1.5 h-8 rounded-full bg-accent-soft" />
        </span>
        {tabs.map((t, i) => {
          const active = nearest === i
          return (
            <button
              key={t.label}
              type="button"
              onClick={() => {
                buzz(6)
                t.onClick()
              }}
              aria-current={active ? 'page' : undefined}
              className={`relative flex flex-1 flex-col items-center gap-1 pt-2 pb-1.5 text-[10.5px] font-semibold tracking-wide transition-colors duration-200 ${
                active ? 'text-accent-text' : 'text-ink-3'
              }`}
            >
              <span className={`grid h-6 place-items-center transition-transform duration-300 ease-[cubic-bezier(.3,1.6,.5,1)] ${active ? 'scale-110' : ''}`}>
                <Icon name={t.icon} className="size-[22px]" />
              </span>
              {t.label}
              {!!t.badge && (
                <span className="absolute top-1 left-1/2 ml-2.5 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] leading-4 font-semibold text-white ring-2 ring-surface">
                  {t.badge}
                </span>
              )}
            </button>
          )
        })}
      </div>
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
const viewKey = (v: View) => (v.kind === 'group' ? `g-${v.id}` : v.kind)

function useIsPhone() {
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 767px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const on = () => setPhone(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return phone
}

/**
 * Swipeable pages (phones). The pages on either side are always ready, so
 * they slide in with your finger. Letting go hands your finger's speed to a
 * spring, so a quick flick glides over and a slow drag settles gently. You
 * can grab a page again mid-slide. Swiping right on Today opens your lists;
 * pulling down at the top syncs.
 */
function Pager() {
  const view = useStore((s) => s.view)
  const setView = useStore((s) => s.setView)
  const signedIn = useSync((s) => s.status !== 'signed-out')
  const phone = useIsPhone()
  const order = useTabOrder()
  const idx = Math.max(0, order.findIndex((v) => sameView(v, view)))

  // Latest values for the touch handlers (which outlive a render).
  const live = useRef({ order, idx })
  live.current = { order, idx }

  const box = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const puller = useRef<HTMLDivElement>(null)
  const offset = useRef(0) // px the track is moved by
  const stopAnim = useRef<(() => void) | null>(null)
  const pending = useRef<View | null>(null) // the tab we're sliding to
  // When jumping to a far tab, it's shown right next to the current one.
  const [jump, setJump] = useState<{ dir: -1 | 1; view: View } | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  const g = useRef<{
    x: number
    y: number
    dx: number
    dy: number
    base: number
    mode: '' | 'h' | 'v' | 'none'
    top: boolean
    samples: { x: number; t: number }[]
  } | null>(null)

  const width = () => box.current?.clientWidth || window.innerWidth

  const setOffset = (x: number) => {
    offset.current = x
    if (track.current) track.current.style.transform = x ? `translate3d(${x}px,0,0)` : ''
    // While a far jump is shown next door, the tab bar glides straight to it.
    const { order: o, idx: i } = live.current
    const p = pending.current
    const targetIdx = p ? o.findIndex((v) => sameView(v, p)) : -1
    const span = targetIdx >= 0 ? targetIdx - i : 1
    pagerPos.set(i - (x / width()) * Math.abs(span || 1))
  }

  // Keep the tab bars in sync when the tab changes some other way.
  useEffect(() => {
    if (!stopAnim.current && !g.current) pagerPos.set(idx)
  }, [idx])

  /** Finish a slide: the page we slid to becomes the current one. */
  const commit = (target: View) => {
    pending.current = null
    stopAnim.current = null
    flushSync(() => {
      setView(target)
      setJump(null)
    })
    setOffset(0)
  }

  /** Spring the track to `to` px (from wherever it is), then commit if moving to a page. */
  const slide = (to: number, velocity: number, target: View | null) => {
    stopAnim.current?.()
    pending.current = target
    stopAnim.current = spring(offset.current, to, velocity, setOffset, () => {
      if (target) commit(target)
      else stopAnim.current = null
    })
  }

  /** Finish whatever slide is running right away. */
  const settleNow = () => {
    if (!stopAnim.current) return
    stopAnim.current()
    stopAnim.current = null
    if (pending.current) commit(pending.current)
    else setOffset(0)
  }

  // Tabs in the bars slide to their page (any distance) instead of jumping.
  useEffect(() => {
    pagerNav.goTo = (to: number) => {
      settleNow()
      const { order: o, idx: i } = live.current
      const target = o[to]
      if (!target) return
      if (to === i) {
        box.current?.querySelector('[data-page=current]')?.scrollTo({ top: 0, behavior: 'smooth' })
        return
      }
      if (!phone) return setView(target)
      const dir = (to > i ? 1 : -1) as 1 | -1
      if (Math.abs(to - i) > 1) {
        pending.current = target
        flushSync(() => setJump({ dir, view: target }))
      }
      slide(-dir * width(), 0, target)
    }
    return () => {
      pagerNav.goTo = null
    }
  })

  const setPull = (p: number) => {
    const el = puller.current
    if (!el) return
    el.style.height = `${p}px`
    el.style.opacity = String(Math.min(1, p / 55))
    el.style.transition = p ? 'none' : 'height .2s, opacity .2s'
    const icon = el.firstElementChild as HTMLElement | null
    if (icon) icon.style.transform = `rotate(${p * 4}deg)`
  }

  // Pages to draw: the current one plus its neighbours (phones only).
  const pages: { view: View; at: number }[] = [{ view, at: 0 }]
  if (phone) {
    for (const d of [-1, 1] as const) {
      if (jump?.dir === d) pages.push({ view: jump.view, at: d })
      else if (order[idx + d]) pages.push({ view: order[idx + d], at: d })
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <TabStrip order={order} />
      <div
        ref={box}
        className="relative min-h-0 flex-1 overflow-hidden"
        style={{ touchAction: 'pan-y' }}
        onTouchStart={(e) => {
          const t = e.target as HTMLElement
          if (!phone || useUI.getState().selected) return
          if (t.closest('input,textarea,select,[role=menu],[role=dialog],[data-no-swipe]')) return
          // Grabbing a page mid-slide: stop it and carry on from there.
          const grabbing = !!stopAnim.current
          if (grabbing) {
            stopAnim.current?.()
            stopAnim.current = null
          }
          if (jump && grabbing && pending.current) {
            // A far jump can't be dragged back halfway; finish it first.
            commit(pending.current)
          } else pending.current = null
          const cur = box.current?.querySelector<HTMLElement>('[data-page=current]')
          const x = e.touches[0].clientX
          g.current = {
            x,
            y: e.touches[0].clientY,
            dx: 0,
            dy: 0,
            base: offset.current,
            mode: grabbing && offset.current ? 'h' : '',
            top: (cur?.scrollTop ?? 0) <= 0,
            samples: [{ x, t: e.timeStamp }],
          }
        }}
        onTouchMove={(e) => {
          const s = g.current
          if (!s) return
          const x = e.touches[0].clientX
          s.dx = x - s.x
          s.dy = e.touches[0].clientY - s.y
          if (!s.mode) {
            if (Math.abs(s.dx) > 8 && Math.abs(s.dx) > Math.abs(s.dy) * 1.1) {
              s.mode = 'h'
              s.x = x // start from here so the page doesn't jump
              s.dx = 0
            } else if (signedIn && s.top && s.dy > 10 && s.dy > Math.abs(s.dx)) s.mode = 'v'
            else if (Math.abs(s.dx) > 10 || Math.abs(s.dy) > 10) s.mode = 'none'
          }
          if (s.mode === 'h') {
            const w = width()
            const raw = Math.max(-w, Math.min(w, s.base + s.dx))
            const dir = raw < 0 ? 1 : -1
            const { order: o, idx: i } = live.current
            setOffset(o[i + dir] ? raw : rubber(raw, w))
            s.samples.push({ x, t: e.timeStamp })
            while (s.samples.length > 2 && e.timeStamp - s.samples[0].t > 90) s.samples.shift()
          }
          if (s.mode === 'v') setPull(Math.min(80, s.dy * 0.45))
        }}
        onTouchEnd={(e) => {
          const s = g.current
          g.current = null
          if (!s) return
          if (s.mode === 'h') {
            const w = width()
            const first = s.samples[0]
            const lastS = s.samples[s.samples.length - 1]
            const dt = e.timeStamp - first.t
            // px per second, ignoring a finger that stopped before lifting
            const v = dt > 0 && e.timeStamp - lastS.t < 60 ? ((lastS.x - first.x) / dt) * 1000 : 0
            const x = offset.current
            const dir = (x < 0 ? 1 : -1) as 1 | -1
            const { order: o, idx: i } = live.current
            const target = o[i + dir]
            // Where the page would coast to with this speed.
            const projected = x + v * 0.18
            const goes = target && Math.sign(projected) === Math.sign(x) && Math.abs(projected) > w * 0.4
            if (goes) {
              buzz(6)
              slide(-dir * w, v, target)
            } else {
              slide(0, v, null)
              if (!target && dir === -1 && (s.dx > 70 || v > 600)) useUI.getState().set({ drawer: true })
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
          {pages.map(({ view: v, at }) => (
            <div
              key={viewKey(v)}
              data-page={at === 0 ? 'current' : undefined}
              aria-hidden={at !== 0 || undefined}
              inert={at !== 0}
              className="absolute inset-y-0 w-full overflow-x-hidden overflow-y-auto overscroll-contain"
              style={{ left: `${at * 100}%` }}
            >
              {at === 0 && (
                <>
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
                </>
              )}
              <ViewPage view={v} />
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * Names of all tabs along the top (phones). An underline follows your finger
 * from tab to tab, so you can always see where a swipe will take you.
 */
function TabStrip({ order }: { order: View[] }) {
  const groups = useStore((s) => s.groups)
  const nearest = useNearestTab()
  const ref = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const place = (p: number) => {
      const strip = ref.current
      const tabs = strip?.querySelectorAll<HTMLElement>('[data-tab]')
      if (!strip || !tabs?.length || !bar.current) return
      const pos = Math.max(0, Math.min(tabs.length - 1, p))
      const a = tabs[Math.floor(pos)]
      const b = tabs[Math.ceil(pos)]
      const f = pos - Math.floor(pos)
      const left = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * f
      const w = a.offsetWidth + (b.offsetWidth - a.offsetWidth) * f
      bar.current.style.transform = `translateX(${left + 12}px)`
      bar.current.style.width = `${Math.max(8, w - 24)}px`
      strip.scrollLeft = left + w / 2 - strip.clientWidth / 2
    }
    const onResize = () => place(pagerPos.get())
    onResize()
    const off = pagerPos.subscribe(place)
    window.addEventListener('resize', onResize)
    return () => {
      off()
      window.removeEventListener('resize', onResize)
    }
  }, [order.length, groups])

  const names: Record<string, string> = { today: 'Today', upcoming: 'Upcoming', calendar: 'Calendar', completed: 'Done' }
  return (
    <div className="shrink-0 border-b border-line bg-surface/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl md:hidden">
      <div ref={ref} data-no-swipe className="no-scrollbar relative flex overflow-x-auto px-1">
        {order.map((v, i) => {
          const g = v.kind === 'group' ? groups.find((x) => x.id === v.id) : undefined
          const active = i === nearest
          return (
            <button
              key={viewKey(v)}
              type="button"
              data-tab
              onClick={() => pagerNav.goTo?.(i)}
              className={`flex shrink-0 items-center gap-1.5 px-3 pt-3 pb-2.5 text-[14px] transition-colors duration-200 ${
                active ? 'font-semibold text-ink' : 'font-medium text-ink-3'
              }`}
            >
              {g && <span className="size-1.5 rounded-full" style={{ background: groupColor(g) }} />}
              {g ? g.name : names[v.kind]}
            </button>
          )
        })}
        <span ref={bar} aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-t-full bg-accent will-change-transform" />
      </div>
    </div>
  )
}

/** The lists drawer on phones. Swipe it left (or tap outside) to close. */
function Drawer() {
  const setUI = useUI((s) => s.set)
  const panel = useRef<HTMLElement>(null)
  const shade = useRef<HTMLDivElement>(null)
  const pos = useRef(0)
  const stop = useRef<(() => void) | null>(null)
  const g = useRef<{ x: number; y: number; dx: number; mode: '' | 'h' | 'none'; samples: { x: number; t: number }[] } | null>(null)
  const place = (x: number) => {
    pos.current = x
    const p = panel.current
    if (!p) return
    p.style.transform = x ? `translate3d(${x}px,0,0)` : ''
    if (shade.current) shade.current.style.opacity = String(Math.max(0, 1 + x / (p.clientWidth || 300)))
  }
  const close = () => {
    const w = panel.current?.clientWidth ?? 300
    stop.current?.()
    stop.current = spring(pos.current, -w, 0, place, () => setUI({ drawer: false }))
  }
  return (
    <div
      className="fixed inset-0 z-40 md:hidden"
      onTouchStart={(e) => {
        stop.current?.()
        const x = e.touches[0].clientX
        g.current = { x, y: e.touches[0].clientY, dx: 0, mode: '', samples: [{ x, t: e.timeStamp }] }
      }}
      onTouchMove={(e) => {
        const s = g.current
        if (!s) return
        const x = e.touches[0].clientX
        s.dx = x - s.x
        const dy = e.touches[0].clientY - s.y
        if (!s.mode) {
          if (Math.abs(s.dx) > 8 && Math.abs(s.dx) > Math.abs(dy)) {
            s.mode = 'h'
            s.x = x
            s.dx = 0
          } else if (Math.abs(dy) > 10) s.mode = 'none'
        }
        if (s.mode === 'h') {
          place(s.dx < 0 ? s.dx : rubber(s.dx, 300) * 0.3)
          s.samples.push({ x, t: e.timeStamp })
          while (s.samples.length > 2 && e.timeStamp - s.samples[0].t > 90) s.samples.shift()
        }
      }}
      onTouchEnd={(e) => {
        const s = g.current
        g.current = null
        if (!s || s.mode !== 'h') return
        const w = panel.current?.clientWidth ?? 300
        const a = s.samples[0]
        const b = s.samples[s.samples.length - 1]
        const dt = e.timeStamp - a.t
        const v = dt > 0 && e.timeStamp - b.t < 60 ? ((b.x - a.x) / dt) * 1000 : 0
        if (pos.current + v * 0.18 < -w * 0.4) {
          stop.current = spring(pos.current, -w, v, place, () => setUI({ drawer: false }))
        } else stop.current = spring(pos.current, 0, v, place)
      }}
    >
      <div ref={shade} className="anim-fade absolute inset-0 bg-overlay" onClick={close} />
      <aside
        ref={panel}
        className="anim-drawer absolute inset-y-0 left-0 w-[84%] max-w-80 border-r border-line bg-surface shadow-pop will-change-transform"
      >
        <Sidebar onNavigate={() => setUI({ drawer: false })} />
      </aside>
    </div>
  )
}
