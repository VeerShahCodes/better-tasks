// Little motivators: the weekly stats card and confetti when Today is cleared.
import { useEffect, useState } from 'react'
import { addDays, format } from 'date-fns'
import { useStore } from '../lib/store'
import { toDateStr } from '../lib/dates'
import { ACCENTS } from '../lib/types'
import { Icon } from './ui'

const localDay = (iso: string) => toDateStr(new Date(iso))

/** Tasks finished in each of the last 7 days, plus your streak. */
export function StatsCard() {
  const tasks = useStore((s) => s.tasks)
  const counts = new Map<string, number>()
  for (const t of tasks) {
    if (t.parentId || !t.completed || !t.completedAt) continue
    const d = localDay(t.completedAt)
    counts.set(d, (counts.get(d) ?? 0) + 1)
  }
  const days = Array.from({ length: 7 }, (_, i) => addDays(new Date(), i - 6))
  const values = days.map((d) => counts.get(toDateStr(d)) ?? 0)
  const max = Math.max(1, ...values)
  const week = values.reduce((a, b) => a + b, 0)

  // Streak: days in a row with at least one finished task (today counts if you've done one).
  let streak = 0
  let d = new Date()
  if (!counts.get(toDateStr(d))) d = addDays(d, -1)
  while (counts.get(toDateStr(d))) {
    streak++
    d = addDays(d, -1)
  }

  return (
    <div className="mb-6 flex items-end gap-5 rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="min-w-0 shrink-0">
        <div className="text-xs font-semibold tracking-wide text-ink-3 uppercase">This week</div>
        <div className="mt-1 text-3xl font-bold text-ink tabular-nums">{week}</div>
        <div className="text-xs text-ink-3">tasks done</div>
        <div className={`mt-3 flex items-center gap-1.5 text-sm font-medium ${streak ? 'text-warn' : 'text-ink-3'}`}>
          <Icon name="sparkle" className="size-4" />
          {streak ? `${streak}-day streak` : 'No streak yet'}
        </div>
      </div>
      <div className="flex h-28 flex-1 items-end justify-between gap-1.5">
        {days.map((day, i) => (
          <div key={i} className="flex flex-1 flex-col items-center gap-1.5">
            <span className="text-[10px] text-ink-3 tabular-nums">{values[i] || ''}</span>
            <div
              className={`w-full max-w-7 rounded-md transition-all duration-500 ${i === 6 ? 'bg-accent' : 'bg-accent/35'}`}
              style={{ height: `${Math.max(4, (values[i] / max) * 72)}px` }}
            />
            <span className={`text-[11px] ${i === 6 ? 'font-semibold text-ink' : 'text-ink-3'}`}>{format(day, 'EEEEE')}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

/** A short burst of confetti. Change `fire` to set it off. */
export function Confetti({ fire }: { fire: number }) {
  const [pieces, setPieces] = useState<{ id: number; left: number; delay: number; color: string; size: number; spin: number }[]>([])
  useEffect(() => {
    if (!fire) return
    setPieces(
      Array.from({ length: 70 }, (_, i) => ({
        id: fire * 100 + i,
        left: Math.random() * 100,
        delay: Math.random() * 0.35,
        color: ACCENTS[i % ACCENTS.length].color,
        size: 6 + Math.random() * 6,
        spin: Math.random() * 720 - 360,
      })),
    )
    const t = setTimeout(() => setPieces([]), 2200)
    return () => clearTimeout(t)
  }, [fire])
  if (!pieces.length) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-[70] overflow-hidden" aria-hidden>
      {pieces.map((p) => (
        <span
          key={p.id}
          className="confetti absolute -top-4 rounded-[2px]"
          style={
            {
              left: `${p.left}%`,
              width: p.size,
              height: p.size * 0.45,
              background: p.color,
              animationDelay: `${p.delay}s`,
              '--spin': `${p.spin}deg`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  )
}
