// Google Calendar events shown next to your tasks, and a day "agenda" that
// puts both in time order.
import { connectCalendar } from '../lib/sync'
import { eventTime, startMinutes, useEvents, type CalEvent } from '../lib/events'
import { useStore } from '../lib/store'
import type { Task } from '../lib/types'
import { TaskRow } from './TaskRow'
import { Icon } from './ui'

/** One calendar event. Tapping it opens it in Google Calendar. */
export function EventRow({ event, day }: { event: CalEvent; day: string }) {
  return (
    <a
      href={event.link || undefined}
      target="_blank"
      rel="noreferrer"
      data-row
      className="flex items-stretch gap-3 bg-surface py-3 pr-3 pl-3 active:bg-surface-2 md:hover:bg-surface-2/70"
    >
      <span className="my-0.5 w-[3px] shrink-0 rounded-full" style={{ background: event.color }} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] leading-snug text-ink">{event.title}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-ink-3">
          <span className="flex items-center gap-1 font-medium text-ink-2">
            <Icon name="clock" className="size-3.5" />
            {eventTime(event, day)}
          </span>
          {event.location && <span className="max-w-[60%] truncate">{event.location}</span>}
          <span>{event.calendar}</span>
        </span>
      </span>
    </a>
  )
}

type Item = { kind: 'event'; e: CalEvent; at: number } | { kind: 'task'; t: Task; at: number }

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number)
  return h * 60 + m
}

/**
 * Everything on one day in time order: all-day events first, then timed
 * events and tasks with a time, then tasks without a time.
 */
export function DayAgenda({
  day,
  tasks,
  events,
  showGroup = true,
}: {
  day: string
  tasks: Task[]
  events: CalEvent[]
  showGroup?: boolean
}) {
  const items: Item[] = [
    ...events.map((e): Item => ({ kind: 'event', e, at: startMinutes(e, day) })),
    ...tasks.map((t): Item => ({ kind: 'task', t, at: t.dueTime ? toMin(t.dueTime) : 24 * 60 + (t.completed ? 1 : 0) })),
  ].sort((a, b) => a.at - b.at)
  return (
    <>
      {items.map((it) =>
        it.kind === 'event' ? (
          <EventRow key={it.e.id} event={it.e} day={day} />
        ) : (
          <TaskRow key={it.t.id} task={it.t} showGroup={showGroup} showDate={it.t.dueTime ? 'time' : false} />
        ),
      )}
    </>
  )
}

/** Invite to show Google Calendar events, for connections made before this was possible. */
export function EventsPermissionCard() {
  const status = useEvents((s) => s.status)
  const showEvents = useStore((s) => s.showEvents)
  const showToast = useStore((s) => s.showToast)
  if (status !== 'needs-permission' || !showEvents) return null
  return (
    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent-soft p-4">
      <Icon name="calendar" className="size-6 shrink-0 text-accent-text" />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium text-ink">See your Google Calendar here too</div>
        <div className="text-ink-2">Allow read-only access once and your events appear next to your tasks.</div>
      </div>
      <button
        type="button"
        onClick={() => connectCalendar().catch((e) => showToast(e instanceof Error ? e.message : 'Could not open Google'))}
        className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-accent-ink"
      >
        Allow
      </button>
    </div>
  )
}
