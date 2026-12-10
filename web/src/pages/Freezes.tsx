import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { format } from 'date-fns'
import { Plus } from 'lucide-react'
import { CheckRow, FieldRow, FormError, ListState } from '../components/admin/adminUi'
import { ChipInput } from '../components/admin/ChipInput'
import { Stamp } from '../components/event/Stamps'
import Toast from '../components/Toast'
import ConfirmDialog from '../components/ui/confirm-dialog'
import { Cell, DataTable, Row } from '../components/ui/data-table'
import { DateTimePicker } from '../components/ui/date-time-picker'
import { Dialog, DialogClose, DialogContent, DialogHeader, DialogTitle } from '../components/ui/dialog'
import { PageBody, Panel, Segmented } from '../components/ui/panel'
import { useAuth, useCan } from '../contexts/auth'
import { useFreezes } from '../hooks/useFreezes'
import { useNow } from '../hooks/useNow'
import { freezesApi, type Freeze } from '../lib/api'
import { apiErrorMessage } from '../lib/errors'
import { getEnvironmentLabel } from '../lib/eventUtils'
import { periodIn, repetition } from '../lib/freezes'
import { Environment } from '../types/api'

type Draft = Omit<Freeze, 'id' | 'startsAt' | 'endsAt'> & { id?: string; startsAt?: Date; endsAt?: Date }

const ENVIRONMENTS = [Environment.PRODUCTION, Environment.PREPRODUCTION, Environment.RECETTE, Environment.UAT, Environment.TNR, Environment.INTEGRATION, Environment.DEVELOPMENT, Environment.MCO]
const blank: Draft = { title: '', strict: true, environments: [Environment.PRODUCTION], services: [] }

function FreezeDialog({ freeze, pending, error, onSave, onClose }: { freeze: Draft; pending: boolean; error: string | null; onSave: (freeze: Omit<Freeze, 'id'> & { id?: string }) => void; onClose: () => void }) {
  const [draft, setDraft] = useState(freeze)
  const [problem, setProblem] = useState<string | null>(null)
  const edit = (changes: Partial<Draft>) => setDraft((d) => ({ ...d, ...changes }))
  const environments = draft.environments ?? []
  const title = freeze.id ? 'Edit the freeze' : 'New freeze'

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const { startsAt, endsAt } = draft
    if (!draft.title.trim()) return setProblem('Title is required')
    if (!startsAt || !endsAt || endsAt <= startsAt) return setProblem('Choose a start, and an end after it')
    const weeks = draft.repeatWeeks ?? 0
    if (weeks && endsAt.getTime() - startsAt.getTime() >= weeks * 7 * 86_400_000) return setProblem('A repeated freeze must end before it comes back')
    // The last day is included, until its end.
    const until = weeks && draft.repeatUntil ? new Date(`${draft.repeatUntil.slice(0, 10)}T23:59:59`) : undefined
    if (until && until < startsAt) return setProblem('The repetition ends before the freeze starts')
    setProblem(null)
    onSave({
      ...draft, title: draft.title.trim(), startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(),
      repeatWeeks: weeks, repeatUntil: until?.toISOString(), timeZone: weeks ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined,
      nextStartsAt: undefined, nextEndsAt: undefined,
    })
  }

  return (
    <Dialog open onClose={onClose} label={title}>
      <DialogContent>
        <DialogHeader><DialogTitle>{title}</DialogTitle><DialogClose onClick={onClose} /></DialogHeader>
        <form onSubmit={submit} className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto p-5" noValidate>
          <FieldRow id="freeze-title" label="Title"><input id="freeze-title" className="input" autoFocus maxLength={120} placeholder="Holidays" value={draft.title} onChange={(e) => edit({ title: e.target.value })} /></FieldRow>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5"><span className="text-label text-muted">Start</span><DateTimePicker label="Start" date={draft.startsAt} setDate={(startsAt) => edit({ startsAt })} /></div>
            <div className="flex flex-col gap-1.5"><span className="text-label text-muted">End</span><DateTimePicker label="End" date={draft.endsAt} setDate={(endsAt) => edit({ endsAt })} /></div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <FieldRow id="freeze-repeat" label="Repeat">
              <select id="freeze-repeat" className="select" value={draft.repeatWeeks ?? 0} onChange={(e) => edit({ repeatWeeks: Number(e.target.value) })}>
                <option value={0}>Once</option><option value={1}>Every week</option><option value={2}>Every 2 weeks</option><option value={4}>Every 4 weeks</option>
              </select>
            </FieldRow>
            {!!draft.repeatWeeks && <FieldRow id="freeze-until" label="Last day (none: no end)"><input id="freeze-until" type="date" className="input" value={draft.repeatUntil?.slice(0, 10) ?? ''} onChange={(e) => edit({ repeatUntil: e.target.value || undefined })} /></FieldRow>}
          </div>
          <div className="flex flex-col items-start gap-1.5">
            <Segmented label="Kind of freeze" options={[{ value: 'strict', label: 'Strict' }, { value: 'soft', label: 'Soft' }]} value={draft.strict ? 'strict' : 'soft'} onChange={(kind) => edit({ strict: kind === 'strict' })} />
            <p className="text-caption text-muted">{draft.strict ? 'Starting a deployment or an operation needs a justification.' : 'Starting is allowed, and noted in the history of the event.'}</p>
          </div>
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-label text-muted">Environments (none: all of them)</legend>
            <div className="grid grid-cols-2 gap-2">
              {ENVIRONMENTS.map((env) => (
                <CheckRow key={env} id={`freeze-${env}`} label={getEnvironmentLabel(env) ?? env} checked={environments.includes(env)} onChange={(on) => edit({ environments: on ? [...environments, env] : environments.filter((e) => e !== env) })} />
              ))}
            </div>
          </fieldset>
          <FieldRow id="freeze-services" label="Services (none: all of them)"><ChipInput id="freeze-services" values={draft.services ?? []} onChange={(services) => edit({ services })} placeholder="Exact service name, then Enter" /></FieldRow>
          <FieldRow id="freeze-description" label="Description"><textarea id="freeze-description" rows={2} className="input h-auto py-2" value={draft.description ?? ''} onChange={(e) => edit({ description: e.target.value })} /></FieldRow>
          <FormError message={problem ?? error} />
          <div className="flex gap-2">
            <button type="submit" className="btn-primary" disabled={pending}>{freeze.id ? 'Save' : 'Create freeze'}</button>
            <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function Freezes() {
  const queryClient = useQueryClient()
  const now = useNow()
  const { principal, inScope } = useAuth()
  const canWrite = useCan('lock:write')
  const query = useFreezes()
  const freezes = query.data ?? []
  const [draft, setDraft] = useState<Draft | null>(null)
  const [deleting, setDeleting] = useState<Freeze | null>(null)
  const [toast, setToast] = useState<{ message: string; tone?: 'error' } | null>(null)
  const done = (message: string) => {
    void queryClient.invalidateQueries({ queryKey: ['freezes'] })
    setDraft(null)
    setDeleting(null)
    setToast({ message })
  }
  const save = useMutation({ mutationFn: freezesApi.save, onSuccess: () => done('Freeze saved') })
  const remove = useMutation({
    mutationFn: freezesApi.remove,
    onSuccess: () => done('Freeze deleted'),
    onError: (err) => { setDeleting(null); setToast({ message: apiErrorMessage(err, 'The freeze could not be deleted'), tone: 'error' }) },
  })
  // A team limited to some services cannot change a freeze that reaches others.
  const canEdit = (freeze: Freeze) => canWrite && (principal.scopeAll || (!!freeze.services?.length && freeze.services.every(inScope)))
  const open = (freeze: Draft) => { save.reset(); setDraft(freeze) }

  return (
    <PageBody>
      <p className="text-small text-muted">A freeze covers the start of deployments and operations. Incidents and drifts are never blocked.</p>
      <Panel title="Freezes" aside={canWrite && <button type="button" className="btn-primary ml-auto" onClick={() => open(blank)}><Plus aria-hidden="true" className="h-4 w-4" />New freeze</button>}>
        {freezes.length === 0 ? (
          <ListState query={query} empty="No freeze" error="Freezes could not be loaded" />
        ) : (
          <DataTable columns={['Freeze', 'State', 'Kind', 'Start', 'End', 'Environments', 'Services', 'By', '']}>
            {freezes.map((freeze) => {
              // A repeated freeze shows its period in force, or the next one.
              const current = periodIn(freeze, now)
              const next = current ?? (freeze.nextStartsAt && freeze.nextEndsAt ? { start: new Date(freeze.nextStartsAt), end: new Date(freeze.nextEndsAt) } : undefined)
              const shown = next ?? { start: new Date(freeze.startsAt), end: new Date(freeze.endsAt) }
              const active = !!current
              const past = !next && (freeze.repeatWeeks ? !!freeze.repeatUntil && new Date(freeze.repeatUntil) <= now : shown.end <= now)
              return (
                <Row key={freeze.id} className={past ? 'text-muted' : undefined}>
                  <Cell className="max-w-[260px] whitespace-normal"><span className="font-semibold">{freeze.title}</span>{freeze.description && <span className="block text-xs text-muted">{freeze.description}</span>}</Cell>
                  <Cell>{active ? <Stamp className="bg-status-run-wash text-status-run">In force</Stamp> : past ? 'Over' : <Stamp className="bg-status-plan-wash text-status-plan">Upcoming</Stamp>}</Cell>
                  <Cell className="whitespace-normal">{freeze.strict ? 'Strict' : 'Soft'}{repetition(freeze) && <span className="block text-xs text-muted">{repetition(freeze)}{freeze.repeatUntil && `, until ${format(new Date(freeze.repeatUntil), 'd MMM yyyy')}`}</span>}</Cell>
                  <Cell className="text-data">{format(shown.start, 'd MMM yyyy HH:mm')}</Cell>
                  <Cell className="text-data">{format(shown.end, 'd MMM yyyy HH:mm')}</Cell>
                  <Cell className="whitespace-normal">{freeze.environments?.map((env) => getEnvironmentLabel(env)).join(', ') || 'All'}</Cell>
                  <Cell className="whitespace-normal">{freeze.services?.join(', ') || 'All'}</Cell>
                  <Cell>{freeze.createdBy || '—'}</Cell>
                  <Cell>
                    {canEdit(freeze) && (
                      <span className="flex justify-end gap-1.5">
                        <button type="button" aria-label={`Edit ${freeze.title}`} className="btn-secondary h-control-sm text-xs" onClick={() => open({ ...freeze, environments: freeze.environments?.map((env) => env.toLowerCase()), startsAt: new Date(freeze.startsAt), endsAt: new Date(freeze.endsAt) })}>Edit</button>
                        <button type="button" aria-label={`Delete ${freeze.title}`} className="btn-ghost h-control-sm text-xs" onClick={() => setDeleting(freeze)}>Delete</button>
                      </span>
                    )}
                  </Cell>
                </Row>
              )
            })}
          </DataTable>
        )}
      </Panel>

      {draft && <FreezeDialog freeze={draft} pending={save.isPending} error={save.isError ? apiErrorMessage(save.error, 'The freeze could not be saved') : null} onSave={(freeze) => save.mutate(freeze)} onClose={() => setDraft(null)} />}
      {deleting && (
        <ConfirmDialog title="Delete the freeze" action="Delete freeze" onConfirm={() => remove.mutate(deleting.id)} onClose={() => setDeleting(null)}>
          {`Delete ${deleting.title}? Deployments start freely again.`}
        </ConfirmDialog>
      )}
      {toast && <Toast {...toast} onClose={() => setToast(null)} />}
    </PageBody>
  )
}
