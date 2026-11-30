// "Import" pop-up: bring in Google Tasks, or restore a Better Tasks backup.
import { useEffect, useRef, useState } from 'react'
import { useStore } from '../lib/store'
import { useUI } from '../lib/ui'
import { convert, fetchFromGoogle, preloadGoogle, readTakeout, type GList, type ImportResult } from '../lib/googleImport'
import { Dialog, Icon } from './ui'

export function ImportDialog() {
  const close = () => useUI.getState().set({ importer: false })
  const addImported = useStore((s) => s.addImported)
  const importData = useStore((s) => s.importData)
  const setView = useStore((s) => s.setView)
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<ImportResult | null>(null)

  useEffect(() => {
    preloadGoogle()
  }, [])

  function prepare(lists: GList[]) {
    const { groups, tasks } = useStore.getState()
    setPreview(convert(lists, { groups, tasks }))
  }

  async function fromGoogle() {
    setBusy(true)
    setError('')
    try {
      prepare(await fetchFromGoogle())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong')
    } finally {
      setBusy(false)
    }
  }

  async function fromFile(file: File) {
    setError('')
    try {
      const json = JSON.parse(await file.text())
      // A Better Tasks backup?
      if (Array.isArray(json.groups) && Array.isArray(json.tasks)) {
        if (confirm('This is a Better Tasks backup. Replace all current tasks with it?')) {
          importData(json)
          close()
        }
        return
      }
      const lists = readTakeout(json)
      if (!lists) throw new Error("That file isn't a Google Tasks export (Tasks.json) or a Better Tasks backup.")
      prepare(lists)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that file')
    }
  }

  function confirmImport() {
    if (!preview) return
    addImported(preview.groups, preview.tasks)
    if (preview.groups[0]) setView({ kind: 'group', id: preview.groups[0].id })
    close()
  }

  const open = preview?.tasks.filter((t) => !t.completed && !t.parentId).length ?? 0
  const done = preview?.tasks.filter((t) => t.completed && !t.parentId).length ?? 0
  const subs = preview?.tasks.filter((t) => t.parentId).length ?? 0

  return (
    <Dialog onClose={close}>
      <div className="flex items-center justify-between border-b border-line px-5 py-4">
        <h2 className="text-lg font-semibold text-ink">Import tasks</h2>
        <button type="button" onClick={close} className="grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-surface-2" aria-label="Close">
          <Icon name="x" />
        </button>
      </div>

      <div className="space-y-3 p-5">
        {!preview ? (
          <>
            <button
              type="button"
              disabled={busy}
              onClick={fromGoogle}
              className="flex w-full items-center gap-3 rounded-xl border border-line bg-surface-2 p-4 text-left hover:border-accent disabled:opacity-60"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-accent-ink">
                <Icon name="done" />
              </span>
              <span>
                <span className="block font-medium text-ink">{busy ? 'Reading your Google Tasks…' : 'From Google Tasks'}</span>
                <span className="text-sm text-ink-3">Sign in with Google (read-only). Each list becomes a group.</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center gap-3 rounded-xl border border-line p-4 text-left hover:bg-surface-2"
            >
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-surface-3 text-ink-2">
                <Icon name="notes" />
              </span>
              <span>
                <span className="block font-medium text-ink">From a file</span>
                <span className="text-sm text-ink-3">A Google Takeout “Tasks.json”, or a Better Tasks backup.</span>
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) fromFile(f)
                e.target.value = ''
              }}
            />
            <p className="text-xs text-ink-3">Importing again later only adds tasks you don't have yet. Nothing in Google is changed.</p>
          </>
        ) : (
          <>
            <p className="text-sm text-ink-2">
              Found <b>{preview.found.lists}</b> list{preview.found.lists === 1 ? '' : 's'} with <b>{preview.found.tasks}</b> task
              {preview.found.tasks === 1 ? '' : 's'} ({preview.found.completed} completed).
            </p>
            {preview.found.tasks === 0 && (
              <p className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
                Google returned no tasks. If you have more than one Google account, go Back and pick the account that has
                your Google Tasks.
              </p>
            )}
            {preview.tasks.length ? (
              <div className="rounded-xl bg-accent-soft p-4 text-sm text-ink">
                <p className="mb-2 font-medium">Ready to import:</p>
                <ul className="space-y-1 text-ink-2">
                  <li>
                    {open} open task{open === 1 ? '' : 's'}, {done} completed{subs ? `, ${subs} subtasks` : ''}
                  </li>
                  <li>
                    from {preview.lists} list{preview.lists === 1 ? '' : 's'}
                    {preview.groups.length ? ` (${preview.groups.length} new group${preview.groups.length === 1 ? '' : 's'}: ${preview.groups.map((g) => g.name).join(', ')})` : ''}
                  </li>
                  {preview.skipped > 0 && <li>{preview.skipped} already imported before (skipped)</li>}
                </ul>
              </div>
            ) : (
              <p className="rounded-xl bg-surface-2 p-4 text-sm text-ink-2">
                Nothing new to import{preview.skipped ? ` — all ${preview.skipped} tasks are already here` : ''}.
              </p>
            )}
            <div className="flex gap-2">
              <button type="button" onClick={() => setPreview(null)} className="flex-1 rounded-xl border border-line py-2.5 text-ink-2 hover:bg-surface-2">
                Back
              </button>
              {preview.tasks.length > 0 && (
                <button type="button" onClick={confirmImport} className="flex-1 rounded-xl bg-accent py-2.5 font-medium text-accent-ink hover:opacity-90">
                  Import {preview.tasks.length}
                </button>
              )}
            </div>
          </>
        )}
        {error && <p className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  )
}
