import { ArrowDown, ArrowLeft, ArrowUp, Copy, ExternalLink, Link2, MessageCircle, Plus, Settings2, Trash2, X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Code } from '../components/Code'
import { Failed, Field, Loading } from '../components/common'
import { FormInput } from '../components/FormInput'
import { Big } from '../components/Motion'
import { useAct, useEvents, useMeta } from '../lib/api'
import { tone } from '../lib/campus'
import { bodyOf, field, kinds, linkOf, newId, useForm, type CampusForm, type FormBody, type FormDetail, type FormField, type Kind } from '../lib/forms'
import { fmtRange } from '../lib/utils'
import { State } from './Forms'

const Answers = lazy(() => import('./FormAnswers'))   // it brings the charts with it

const names: Kind[] = ['short', 'long', 'email', 'phone', 'number', 'date', 'choice', 'many', 'rating']

/** The panel at the side: everything about the field that is chosen. */
function FieldSettings({ f, onChange, onClose }: { f: FormField; onChange: (v: Partial<FormField>) => void; onClose: () => void }) {
  const picks = f.kind === 'choice' || f.kind === 'many'
  const label = useRef<HTMLInputElement>(null)
  useEffect(() => { if (matchMedia('(min-width: 1024px)').matches) label.current?.select() }, [f.id])
  return (
    <>
      <div className="flex items-center justify-between"><h3>Edit field</h3><button type="button" className="rounded-full p-1.5 hover:bg-paper" onClick={onClose} aria-label="Close the field settings"><X size={20} /></button></div>
      <Field label="Question or label"><input ref={label} className="input" maxLength={300} value={f.label} onChange={e => onChange({ label: e.target.value })} /></Field>
      <Field label="Kind of answer">
        <select className="input" value={f.kind} onChange={e => { const kind = e.target.value as Kind; onChange({ kind, placeholder: kinds[kind].placeholder, options: ['choice', 'many'].includes(kind) && !f.options.length ? ['Choice 1', 'Choice 2'] : f.options }) }}>{names.map(k => <option key={k} value={k}>{kinds[k].name}</option>)}</select>
      </Field>
      {picks && (
        <fieldset className="grid gap-2">
          <legend className="mb-1.5 text-[13px] font-semibold">Choices</legend>
          {f.options.map((o, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <input className="input" aria-label={`Choice ${i + 1}`} maxLength={100} value={o} onChange={e => onChange({ options: f.options.map((x, k) => (k === i ? e.target.value : x)) })} />
              <button type="button" className="rounded-full p-2 hover:bg-paper" aria-label={`Remove choice ${i + 1}`} disabled={f.options.length <= 2} onClick={() => onChange({ options: f.options.filter((_, k) => k !== i) })}><X size={16} /></button>
            </div>
          ))}
          <button type="button" className="btn sm ghost justify-self-start" disabled={f.options.length >= 30} onClick={() => onChange({ options: [...f.options, `Choice ${f.options.length + 1}`] })}><Plus size={15} aria-hidden /> Add a choice</button>
        </fieldset>
      )}
      {!picks && !['rating', 'date'].includes(f.kind) && <Field label="Hint inside the box"><input className="input" maxLength={120} value={f.placeholder} onChange={e => onChange({ placeholder: e.target.value })} /></Field>}
      <Field label="Help text under the label"><input className="input" maxLength={300} value={f.help} onChange={e => onChange({ help: e.target.value })} placeholder="Optional" /></Field>
      <label className="flex items-center justify-between gap-3 text-sm font-semibold">Must be answered<input type="checkbox" className="switch" checked={f.required} onChange={e => onChange({ required: e.target.checked })} /></label>
    </>
  )
}

/** The same panel while no field is chosen: the form itself. */
function FormSettings({ f, set }: { f: FormBody; set: (v: Partial<FormBody>) => void }) {
  const { data: meta } = useMeta(), events = useEvents()
  const own = events.data?.filter(e => e.manage && ((e.status !== 'cancelled' && e.date_to >= (meta?.today ?? '')) || e.id === f.event_id)) ?? []
  return (
    <>
      <h3 className="flex items-center gap-2"><Settings2 size={19} aria-hidden /> About this form</h3>
      <Field label="Name of the form"><input className="input" maxLength={160} value={f.title} onChange={e => set({ title: e.target.value })} /></Field>
      <Field label="A few words at the top"><textarea className="input" rows={3} maxLength={4000} value={f.about} onChange={e => set({ about: e.target.value })} placeholder="What it is for, and what happens next" /></Field>
      <Field label="Is it to register for an event?">
        <select className="input" value={f.event_id} onChange={e => set({ event_id: e.target.value })}><option value="">No event</option>{own.map(e => <option key={e.id} value={e.id}>{e.title}, {fmtRange(e.date_from, e.date_to)}</option>)}</select>
      </Field>
      {f.event_id && <p className="-mt-2 text-[13px] text-muted">The date and place of the event show at the top. These registrations stay with this form. They are not added to the sign-ups on the event's own page.</p>}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Last day"><input type="date" className="input px-2!" value={f.closes_on ?? ''} onChange={e => set({ closes_on: e.target.value || null })} /></Field>
        <Field label="Most answers"><input type="number" className="input" min={1} max={5000} placeholder="No limit" value={f.limit ?? ''} onChange={e => set({ limit: e.target.value ? Math.min(5000, Math.max(1, Math.round(Number(e.target.value)))) : null })} /></Field>
      </div>
      <Field label="What they read after sending"><textarea className="input" rows={2} maxLength={600} value={f.thanks} onChange={e => set({ thanks: e.target.value })} /></Field>
      <fieldset><legend className="mb-2 text-[13px] font-semibold">Colour</legend>
        <div className="flex flex-wrap gap-2">{meta?.forum_colors.map(c => <label key={c} className="cursor-pointer"><input type="radio" name="color" className="peer sr-only" checked={f.color === c} onChange={() => set({ color: c })} /><span className="block size-9 rounded-full border-3 border-surface outline-2 outline-transparent peer-checked:outline-head peer-focus-visible:outline-link" style={{ background: tone(c).background }} /><span className="sr-only">{c}</span></label>)}</div>
      </fieldset>
    </>
  )
}

const copy = (url: string) => navigator.clipboard.writeText(url).then(() => toast.success('Link copied'), () => toast.error('Select the link and copy it.'))

function ShareForm({ f, busy, onStatus }: { f: CampusForm; busy: boolean; onStatus: (s: FormBody['status']) => void }) {
  const { data: meta } = useMeta(), url = linkOf(f)
  if (f.status === 'draft') return (
    <div className="card mt-6 max-w-2xl"><h3 className="text-2xl!">Ready to share?</h3><p className="mt-2">The link starts to work as soon as you share the form. You can still change the form later.</p><button className="btn sun mt-5" disabled={busy || !f.fields.length} onClick={() => onStatus('open')}>Share the form</button></div>
  )
  return (
    <div className="mt-6 grid items-start gap-5 md:grid-cols-[1fr_280px]">
      <div className="card grid gap-4">
        <h3 className="text-2xl!">Send this link</h3>
        <p className="text-sm">It opens this form and nothing else. Whoever has it can answer without a login, and cannot see the answers.</p>
        <Field label="Link of the form"><input className="input" readOnly value={url} onFocus={e => e.target.select()} /></Field>
        <div className="flex flex-wrap gap-2">
          <button className="btn sm" onClick={() => copy(url)}><Link2 size={15} aria-hidden /> Copy the link</button>
          <a className="btn sm green" href={`https://wa.me/?text=${encodeURIComponent(`${f.title}\n${url}`)}`} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden /> Share on WhatsApp</a>
          <a className="btn sm ghost" href={url} target="_blank" rel="noreferrer"><ExternalLink size={15} aria-hidden /> Open it</a>
        </div>
        {meta?.demo && <p className="note">This is a practice account. The link works only in this browser, and only until you sign out.</p>}
        {f.shut && <p className="note r">{f.shut} Whoever opens the link reads this too.</p>}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4 text-sm">
          <span>{f.status === 'open' ? 'Got enough answers? Close it, and open it again whenever you like.' : 'Nobody can answer while it is closed.'}</span>
          <button className="btn sm ghost" disabled={busy} onClick={() => onStatus(f.status === 'open' ? 'closed' : 'open')}>{f.status === 'open' ? 'Close the form' : 'Open it again'}</button>
        </div>
      </div>
      <div className="card light grid gap-3 bg-[#fff]! text-center"><Code text={url} label="QR code that opens the form" /><p className="text-sm">Show this on a poster or a slide. A phone camera opens the form.</p></div>
    </div>
  )
}

function Builder({ saved }: { saved: FormDetail }) {
  const [params, setParams] = useSearchParams()
  const show = params.get('show') ?? 'build'
  const go = (to: string) => setParams(to === 'build' ? {} : { show: to }, { replace: true })
  const act = useAct<CampusForm>(), gone = useAct(), navigate = useNavigate()
  const [f, setF] = useState<FormBody>(() => bodyOf(saved))
  const [at, setAt] = useState('')
  const [adding, setAdding] = useState(false)
  const dirty = JSON.stringify(f) !== JSON.stringify(bodyOf(saved))
  useEffect(() => {
    if (!dirty) return
    const stay = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', stay)
    return () => removeEventListener('beforeunload', stay)
  }, [dirty])

  // On a phone the settings cover the lower half, so the chosen field moves up to stay in sight.
  useEffect(() => { if (at && matchMedia('(max-width: 1023px)').matches) document.getElementById(at)?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }) }, [at])

  const set = (v: Partial<FormBody>) => setF(old => ({ ...old, ...v }))
  const change = (id: string, v: Partial<FormField>) => setF(old => ({ ...old, fields: old.fields.map(x => (x.id === id ? { ...x, ...v } : x)) }))
  const move = (i: number, by: number) => setF(old => { const fields = [...old.fields]; fields.splice(i + by, 0, ...fields.splice(i, 1)); return { ...old, fields } })
  const put = (x: FormField, i = f.fields.length) => { setF(old => ({ ...old, fields: [...old.fields.slice(0, i), x, ...old.fields.slice(i)] })); setAt(x.id); setAdding(false) }
  const chosen = f.fields.find(x => x.id === at)
  const save = (status = f.status, then?: () => void) => {
    const wrong = f.fields.find(x => !x.label.trim() || (['choice', 'many'].includes(x.kind) && new Set(x.options.map(o => o.trim())).size < x.options.length) || x.options.some(o => !o.trim()))
    if (!f.title.trim()) { setAt(''); return toast.error('Give the form a name.') }
    if (wrong) { setAt(wrong.id); go('build'); return toast.error(wrong.label.trim() ? `“${wrong.label}” has two equal choices, or an empty one.` : 'One field has no label yet.') }
    const body = { ...f, status }
    act.mutate({ path: `/forms/${saved.id}`, method: 'PUT', body, done: status === 'open' && saved.status !== 'open' ? 'Your form is open. Send the link.' : status === 'closed' && saved.status !== 'closed' ? 'Form closed' : 'Form saved' }, { onSuccess: r => { setF(bodyOf(r)); then?.() } })
  }
  const settings = chosen ? <FieldSettings f={chosen} onChange={v => change(chosen.id, v)} onClose={() => setAt('')} /> : <FormSettings f={f} set={set} />
  return (
    <section className={`pt-7 pb-16 ${chosen && show === 'build' ? 'max-lg:pb-[60dvh]' : ''}`}><div className="wrap">
      <Link to="/forms" className="inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"><ArrowLeft size={16} aria-hidden /> All forms</Link>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3"><h2 className="min-w-0 text-3xl! break-words">{f.title || 'No name yet'}</h2><State f={saved} /></div>
        <div className="flex flex-wrap items-center gap-2.5">
          {dirty && <span className="text-sm text-muted" role="status">Not saved yet</span>}
          <button className="btn sm ghost" disabled={!dirty || act.isPending} onClick={() => save()}>{act.isPending ? 'Saving…' : 'Save'}</button>
          {saved.status === 'draft' && <button className="btn sm sun" disabled={act.isPending || !f.fields.length} onClick={() => save('open', () => go('share'))}>Save and share</button>}
        </div>
      </div>
      <div className="mt-5 flex gap-2" role="group" aria-label="Parts of the form">{[['build', 'Build'], ['share', 'Share'], ['answers', `Answers · ${saved.answers}`]].map(([k, label]) => <button key={k} className={`chip ${show === k ? 'on' : 'bg-surface'}`} aria-pressed={show === k} onClick={() => go(k)}>{label}</button>)}</div>

      {show === 'share' && <>{dirty && <p className="note mt-5">You have changes that are not saved. Whoever opens the link sees the saved form.</p>}<ShareForm f={saved} busy={act.isPending} onStatus={s => save(s)} /></>}
      {show === 'answers' && <Suspense fallback={<Loading />}><Answers f={saved} /></Suspense>}
      {show === 'build' && (
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="rounded-[26px] bg-tint-sand p-3 sm:p-7">
            <div className="mx-auto max-w-2xl overflow-hidden rounded-[22px] bg-surface shadow-[0_14px_40px_rgba(18,28,59,.1)]">
              <button type="button" className="block w-full px-6 py-6 text-left" style={tone(f.color)} onClick={() => setAt('')}><Big text={f.title || 'No name yet'} max="34px" as="span" />{f.about && <span className="mt-2 block text-sm break-words whitespace-pre-line">{f.about}</span>}</button>
              <ol className="grid gap-1.5 p-3 sm:p-4">
                {f.fields.map((x, i) => (
                  <li key={x.id} id={x.id} className={`relative scroll-mt-20 rounded-2xl border-2 p-3.5 ${x.id === at ? 'border-link bg-paper' : 'border-transparent hover:border-line'}`}>
                    <button type="button" className="absolute inset-0 z-1 rounded-2xl" aria-label={`Edit ${x.label || `field ${i + 1}`}`} aria-pressed={x.id === at} onClick={() => setAt(x.id)} />
                    <div inert><FormInput f={x} value={x.kind === 'many' ? [] : ''} /></div>
                    {x.id === at && (
                      <div className="relative z-2 mt-3 flex flex-wrap items-center gap-1">
                        {([['Move up', ArrowUp, () => move(i, -1), i === 0], ['Move down', ArrowDown, () => move(i, 1), i === f.fields.length - 1], ['Make a copy', Copy, () => put({ ...x, id: newId() }, i + 1), f.fields.length >= 40], ['Remove', Trash2, () => { set({ fields: f.fields.filter(y => y.id !== x.id) }); setAt('') }, false]] as const).map(([label, Icon, run, no]) => (
                          <button key={label} type="button" className="rounded-full bg-surface p-2.5 disabled:opacity-35" aria-label={`${label}: ${x.label}`} title={label} disabled={no} onClick={run}><Icon size={16} /></button>
                        ))}
                        {x.kind !== 'short' && <span className="ml-auto text-[13px] text-muted">{kinds[x.kind].name}</span>}
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              <div className="px-4 pb-5 sm:px-5">
                {adding || !f.fields.length ? (
                  <div className="rounded-2xl border-2 border-dashed border-line p-3">
                    <p className="mb-2 px-1 text-sm font-semibold">What do you want to ask for?</p>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{names.map(k => { const Icon = kinds[k].icon; return <button key={k} type="button" className="flex items-center gap-2 rounded-xl bg-paper px-3 py-2.5 text-left text-sm font-semibold hover:bg-tint-sky" onClick={() => put(field(k))}><Icon size={17} className="flex-none text-link" aria-hidden />{kinds[k].name}</button> })}</div>
                  </div>
                ) : <button type="button" className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-line py-3 text-sm font-semibold hover:border-link" disabled={f.fields.length >= 40} onClick={() => setAdding(true)}><Plus size={17} aria-hidden /> Add a field</button>}
              </div>
            </div>
          </div>
          <aside aria-label="Settings" className={`grid gap-4 rounded-[22px] bg-surface p-5 shadow-[0_14px_40px_rgba(18,28,59,.07)] lg:sticky lg:top-24 lg:max-h-[calc(100dvh-7rem)] lg:overflow-y-auto ${chosen ? 'field-sheet' : ''}`}>
            {settings}
            {!chosen && <button type="button" className="justify-self-start border-t border-line pt-4 text-[13px] font-semibold underline" disabled={gone.isPending} onClick={() => confirm(`Delete “${saved.title}”${saved.answers ? ` and its ${saved.answers} answers` : ''}? It cannot be undone.`) && gone.mutate({ path: `/forms/${saved.id}`, method: 'DELETE', done: 'Form deleted' }, { onSuccess: () => navigate('/forms') })}>Delete this form</button>}
          </aside>
        </div>
      )}
    </div></section>
  )
}

/** One form: build it, share it, read the answers. */
export default function FormBuilder() {
  const { id = '' } = useParams()
  const live = useSearchParams()[0].get('show') === 'answers'
  const form = useForm(id, live)
  if (form.isError) return <Failed error={form.error} />
  if (!form.data) return <Loading />
  return <Builder key={id} saved={form.data} />
}
