import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { ImagePlus, Plus, X } from 'lucide-react'
import { useState, type ChangeEvent, type ReactNode } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Failed, Field, Head, Loading } from '../components/common'
import { api, useAct, useEvent, useMe, useMeta, type Audience, type EventDetail, type Question } from '../lib/api'
import { shrink } from '../lib/picture'
import { plural } from '../lib/utils'

const jobIdeas = ['Registration desk', 'Stage', 'Hospitality', 'Photography', 'Sound and lights', 'Crowd guidance', 'Decoration', 'Social media']

const Part = ({ n, title, children }: { n: number; title: string; children: ReactNode }) => (
  <fieldset className="grid gap-4"><legend className="mb-4"><h3 className="flex items-center gap-2.5"><span className="num">{n}</span>{title}</h3></legend>{children}</fieldset>
)

function Form({ old, forum }: { old?: EventDetail; forum: boolean }) {
  const { data: meta } = useMeta()
  const navigate = useNavigate()
  const asks = useSearchParams()[0].get('day') ?? '', day = meta && /^\d{4}-\d\d-\d\d$/.test(asks) && asks >= meta.today ? asks : ''   // picked in the calendar
  const act = useAct<{ id: string; told?: number }>(), picture = useAct()
  const [f, setF] = useState({
    title: old?.title ?? '', about: old?.about ?? '', kind: old?.kind ?? '', date_from: old?.date_from ?? day, date_to: old?.date_to ?? day, time_from: old?.time_from ?? '', time_to: old?.time_to ?? '',
    venue: old?.venue ?? '', map_link: old?.map_link ?? '', seats: String(old?.seats ?? ''), register_by: old?.register_by ?? '', hours: String(old?.hours || ''),
  })
  const [who, setWho] = useState<Audience>(old?.audience ?? { semesters: [], specializations: [], members_only: false })
  const [jobs, setJobs] = useState((old?.jobs ?? []).map((j, key) => ({ key, name: j.name, need: String(j.need), taken: j.taken })))
  const [asked, setAsked] = useState((old?.questions ?? []).map(q => ({ ...q, choices: q.options.join('\n') })))
  const ask = (id: string, v: Partial<(typeof asked)[number]>) => setAsked(list => list.map(q => q.id === id ? { ...q, ...v } : q))
  const [poster, setPoster] = useState('')
  const reach = useQuery({ queryKey: ['reach', who], queryFn: () => api<{ students: number; specializations: string[] }>('/event-reach' + (old ? `?event_id=${old.id}` : ''), 'POST', who), placeholderData: keepPreviousData })
  if (!meta) return <Loading />

  const set = (v: Partial<typeof f>) => setF(p => ({ ...p, ...v }))
  const bind = (k: keyof typeof f) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => set({ [k]: e.target.value }) })
  const flip = (list: 'semesters' | 'specializations', v: string) => setWho(w => ({ ...w, [list]: w[list].includes(v) ? w[list].filter(x => x !== v) : [...w[list], v] }))
  const change = (key: number, v: { name?: string; need?: string }) => setJobs(list => list.map(j => j.key === key ? { ...j, ...v } : j))
  const chips = (list: 'semesters' | 'specializations', all: string[]) => all.map(v => <button key={v} type="button" className={`chip ${who[list].includes(v) ? 'on' : ''}`} aria-pressed={who[list].includes(v)} onClick={() => flip(list, v)}>{v}</button>)
  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (chosen) await shrink(chosen, 1400).then(setPoster, (error: Error) => toast.error(error.message))
  }
  const send = async (approval: boolean) => {
    const body = {
      ...f, time_from: f.time_from || null, time_to: f.time_to || null, register_by: f.register_by || null, seats: f.seats ? Number(f.seats) : null,
      hours: jobs.length ? Number(f.hours || 0) : 0, jobs: jobs.map(j => ({ name: j.name, need: Number(j.need) })), audience: who,
      questions: asked.map(({ choices, ...q }) => ({ ...q, options: q.kind === 'choice' ? choices.split('\n').map(o => o.trim()).filter(Boolean) : [] })),
    }
    const r = await act.mutateAsync({ path: '/events' + (old ? `/${old.id}` : approval ? '?approval=true' : ''), method: old ? 'PUT' : 'POST', body }).catch(() => null)   // the reason is already on screen
    if (!r) return
    if (poster) await picture.mutateAsync({ path: `/events/${r.id}/poster`, method: 'PUT', body: { image: poster } }).catch(() => null)
    toast.success(old ? 'Event saved' : approval ? 'Sent for approval. Students do not see it yet.' : `Posted. ${plural(r.told ?? 0, 'student')} told.`)
    navigate(`/events/${r.id}`, { replace: true })
  }
  const groups = [...new Set([...(reach.data?.specializations ?? []), ...who.specializations])]
  return (
    <form className="mt-7 grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]" onSubmit={e => { e.preventDefault(); send((e.nativeEvent as SubmitEvent).submitter?.id === 'ask') }}>
      <div className="card grid min-w-0 gap-9">
        <Part n={1} title="What is it?">
          <Field label="Name of the event"><input {...bind('title')} required maxLength={160} placeholder="e.g. Mock Stock Exchange" /></Field>
          <Field label="Kind"><select {...bind('kind')} required><option value="">Choose</option>{Object.keys(meta.event_kinds).map(k => <option key={k}>{k}</option>)}</select></Field>
          <Field label="What happens, and why should students come?"><textarea {...bind('about')} required rows={5} maxLength={4000} /></Field>
          <div className="flex flex-wrap items-center gap-3">
            <label className="btn sm ghost cursor-pointer focus-within:outline-2 focus-within:outline-offset-2"><ImagePlus size={16} aria-hidden />{poster || old?.poster ? 'Change poster' : 'Add a poster (optional)'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={choose} /></label>
            {poster && <img src={`data:image/jpeg;base64,${poster}`} alt="Your poster" className="h-24 rounded-lg border border-line" />}
          </div>
        </Part>
        <Part n={2} title="When and where?">
          <div className="grid gap-3.5 sm:grid-cols-2">
            <Field label="From"><input {...bind('date_from')} type="date" required min={old ? undefined : meta.today} onChange={e => set({ date_from: e.target.value, date_to: f.date_to < e.target.value ? e.target.value : f.date_to })} /></Field>
            <Field label="To"><input {...bind('date_to')} type="date" required min={f.date_from || meta.today} /></Field>
            <Field label="Starts at (optional)"><input {...bind('time_from')} type="time" /></Field>
            <Field label="Ends at (optional)"><input {...bind('time_to')} type="time" /></Field>
          </div>
          <div className="two">
            <Field label="Venue"><input {...bind('venue')} required maxLength={160} placeholder="e.g. Seminar hall, 2nd floor" /></Field>
            <Field label="Link to a map (optional)"><input {...bind('map_link')} type="url" maxLength={500} placeholder="https://maps.google.com/..." /></Field>
          </div>
        </Part>
        <Part n={3} title="Who is it for?">
          {forum && <label className="opt"><input type="checkbox" checked={who.members_only} onChange={e => setWho({ semesters: [], specializations: [], members_only: e.target.checked })} /><span><b>Only our own members</b><br />For meetings and practice. Nobody else sees it, apart from faculty.</span></label>}
          {!who.members_only && (
            <>
              <div><p className="mb-2 text-[13px] font-semibold">Semesters. Choose none for all of them.</p><div className="flex flex-wrap gap-2">{chips('semesters', meta.semesters)}</div></div>
              {groups.length > 0 && <div><p className="mb-2 text-[13px] font-semibold">Specializations. Choose none for all of them.</p><div className="flex flex-wrap gap-2">{chips('specializations', groups)}</div></div>}
            </>
          )}
          <div className="two">
            <Field label="Seats (optional)"><input {...bind('seats')} type="number" min={1} max={20000} placeholder="No limit" /></Field>
            <Field label="Sign up until (optional)"><input {...bind('register_by')} type="date" min={old ? undefined : meta.today} max={f.date_to || undefined} /></Field>
          </div>
        </Part>
        <Part n={4} title="Do you want volunteers?">
          {jobs.length === 0 && <p className="text-sm text-muted">Add the jobs you need help with. Students pick one, and nobody can take a place that is gone.</p>}
          <datalist id="jobs">{jobIdeas.map(j => <option key={j} value={j} />)}</datalist>
          {jobs.map((j, i) => (
            <div key={j.key} className="grid grid-cols-[1fr_92px_auto] items-end gap-2.5">
              <Field label={`Job ${i + 1}`}><input className="input" required maxLength={60} list="jobs" value={j.name} readOnly={j.taken > 0} title={j.taken > 0 ? 'Someone already has this job, so its name stays' : undefined} onChange={e => change(j.key, { name: e.target.value })} placeholder="e.g. Registration desk" /></Field>
              <Field label="How many"><input className="input" type="number" required min={Math.max(1, j.taken)} max={500} value={j.need} onChange={e => change(j.key, { need: e.target.value })} /></Field>
              <button type="button" className="mb-1.5 rounded-full p-2 hover:bg-paper" disabled={j.taken > 0} aria-label={`Remove job ${i + 1}`} onClick={() => setJobs(jobs.filter(x => x.key !== j.key))}><X size={18} /></button>
            </div>
          ))}
          <button type="button" className="btn sm ghost justify-self-start" disabled={jobs.length >= 12} onClick={() => setJobs([...jobs, { key: Date.now(), name: '', need: '4', taken: 0 }])}><Plus size={15} aria-hidden /> Add a job</button>
          {jobs.length > 0 && <div className="max-w-64"><Field label="Volunteer hours each one earns"><input {...bind('hours')} type="number" min={0} max={100} step="0.5" placeholder="0" /></Field></div>}
        </Part>
        <Part n={5} title="Your form">
          <p className="text-sm text-muted">Name, register number, class, section and semester are filled in by themselves. Add anything else you want to ask, such as a team name or a phone number.</p>
          {asked.map((q, i) => (
            <div key={q.id} className="grid gap-3 rounded-2xl bg-paper p-4">
              <div className="flex items-end gap-2.5">
                <div className="min-w-0 flex-1"><Field label={`Question ${i + 1}`}><input className="input bg-surface!" required maxLength={300} value={q.text} onChange={e => ask(q.id, { text: e.target.value })} placeholder="e.g. What is the name of your team?" /></Field></div>
                <button type="button" className="mb-1.5 rounded-full p-2 hover:bg-surface" aria-label={`Remove question ${i + 1}`} onClick={() => setAsked(asked.filter(x => x.id !== q.id))}><X size={18} /></button>
              </div>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                <select className="input w-auto! bg-surface!" aria-label={`Kind of answer ${i + 1}`} value={q.kind} onChange={e => ask(q.id, { kind: e.target.value as Question['kind'] })}><option value="short">Short answer</option><option value="long">Long answer</option><option value="choice">Pick one</option></select>
                <label className="flex items-center gap-2"><input type="checkbox" checked={q.required} onChange={e => ask(q.id, { required: e.target.checked })} /> Must be answered</label>
              </div>
              {q.kind === 'choice' && <Field label="Choices, one on each line"><textarea className="input bg-surface!" required rows={3} value={q.choices} onChange={e => ask(q.id, { choices: e.target.value })} placeholder={'Solo\nGroup'} /></Field>}
            </div>
          ))}
          <button type="button" className="btn sm ghost justify-self-start" disabled={asked.length >= 20} onClick={() => setAsked([...asked, { id: 'q' + Math.random().toString(36).slice(2, 10).padEnd(6, '0'), text: '', kind: 'short', options: [], required: true, choices: '' }])}><Plus size={15} aria-hidden /> Add a question</button>
        </Part>
      </div>
      <div className="rounded-[22px] bg-sun p-7 lg:sticky lg:top-24">
        <div className="num-display text-8xl leading-none!"><span key={reach.data?.students} className="roll"><i>{reach.data?.students ?? 0}</i></span></div>
        <h3>{reach.data?.students === 1 ? 'student' : 'students'} this event is for</h3>
        <p className="mt-2 mb-5 text-sm">{old?.status === 'waiting' ? 'They are told when the event is approved or posted.' : old ? 'If the date, time or place changes, everyone who signed up is told.' : 'They are told as soon as you post it, and asked if they want to take part.'}{!!reach.data && reach.data.students === 0 && ' Nobody matches this choice yet, so check the semesters.'}</p>
        {forum && !old && <><button id="ask" className="btn navy w-full" disabled={act.isPending || picture.isPending}>Send for approval</button><p className="mt-2 mb-4 text-[13px]">Your faculty coordinator and the academic office see it first. Or do not wait:</p></>}
        <button className={`btn ${forum && !old ? 'ghost w-full' : 'navy'}`} disabled={act.isPending || picture.isPending}>{act.isPending || picture.isPending ? 'Saving…' : old ? 'Save changes' : forum ? 'Post now without approval' : 'Post this event'}</button>
      </div>
    </form>
  )
}

/** Posting an event, or changing one that is already posted. */
export default function EventForm() {
  const { id } = useParams()
  const { data: me } = useMe()
  if (!me) return <Loading />
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker={me.role === 'forum' ? me.name : me.role === 'faculty' ? 'Faculty coordinator' : 'Academic office'} title={id ? me.role === 'forum' ? 'Edit your event' : 'Edit this event' : 'Post an event'} sub={id ? undefined : 'Fill this in once. The students it is for are told at once, and you see who takes part and who volunteers.'} />
      {id ? <Edit id={id} forum={me.role === 'forum'} /> : <Form forum={me.role === 'forum'} />}
    </div></section>
  )
}

function Edit({ id, forum }: { id: string; forum: boolean }) {
  const event = useEvent(id)
  if (event.isError) return <Failed error={event.error} retry={event.refetch} />
  if (!event.data) return <Loading />
  if (!event.data.fix) return <Navigate to={`/events/${id}`} replace />
  return <Form old={event.data} forum={!!event.data.forum_id && (forum || event.data.audience.members_only)} />
}
