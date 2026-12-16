import { Award, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Calendar from '../components/Calendar'
import { Badge, Failed, Field, Head, HoursBar, Loading, Modal, NoteBox, RequestDetail, Stats } from '../components/common'
import { LetterModal } from '../components/Letter'
import { Arrive } from '../components/Motion'
import { useAct, useCourses, useLetters, useMe, useMeta, useRegister, useRequests, type LetterData, type Meta, type Req } from '../lib/api'
import { fmtDate, fmtRange } from '../lib/utils'

const STAGES = ['requested', 'planned', 'submitted', 'approved']
const blank = { event: '', track: 'College fests', date_from: '', date_to: '', sdl: '', courses: [] as string[] }

function Planner({ meta }: { meta: Meta }) {
  const courses = useCourses()
  const act = useAct()
  // A book can open the planner with its track or course already chosen.
  const [from] = useSearchParams()
  const track = from.get('track') ?? '', course = from.get('course')
  const [f, setF] = useState({ ...blank, track: meta.tracks.includes(track) ? track : blank.track, courses: course ? [course] : [] })
  const set = (v: Partial<typeof blank>) => setF(p => ({ ...p, ...v }))
  const hours = (courses.data ?? []).filter(c => f.courses.includes(c.code)).reduce((a, c) => a + c.hours, 0)
  const checks: [string, boolean][] = [
    ['Event name', !!f.event.trim()],
    ['Valid dates', !!f.date_from && !!f.date_to && f.date_to >= f.date_from],
    ['At least one course', f.courses.length > 0],
    ['Self-study plan', !!f.sdl.trim()],
  ]
  const ready = checks.every(c => c[1])
  return (
    <form className="mt-7 grid items-start gap-5 lg:grid-cols-[1.5fr_1fr]" onSubmit={e => {
      e.preventDefault()
      act.mutate({ path: '/requests', body: f, done: 'Request sent to your course in-charge' }, {
        onSuccess: () => { setF(blank); document.getElementById('mine')?.scrollIntoView() },
      })
    }}>
      <div className="card grid gap-7">
        <div className="grid gap-4">
          <h3 className="flex items-center gap-2.5"><span className="num">1</span>Your event</h3>
          <Field label="Event or activity"><input className="input" maxLength={160} placeholder="e.g. Inter-college management fest" value={f.event} onChange={e => set({ event: e.target.value })} /></Field>
          <Field label="Track"><select className="input" value={f.track} onChange={e => set({ track: e.target.value })}>{meta.tracks.map(t => <option key={t}>{t}</option>)}</select></Field>
          <div className="two">
            <Field label="From"><input className="input" type="date" value={f.date_from} onChange={e => set({ date_from: e.target.value })} /></Field>
            <Field label="To"><input className="input" type="date" min={f.date_from} value={f.date_to} onChange={e => set({ date_to: e.target.value })} /></Field>
          </div>
        </div>
        <fieldset className="grid gap-2.5">
          <legend className="mb-3"><h3 className="flex items-center gap-2.5"><span className="num">2</span>Courses you will miss</h3></legend>
          {courses.data?.length === 0 && <p className="note">No courses have been added yet. Ask the academic office.</p>}
          {courses.data?.map(c => (
            <label key={c.code} className="opt">
              <input type="checkbox" checked={f.courses.includes(c.code)} onChange={e => set({ courses: e.target.checked ? [...f.courses, c.code] : f.courses.filter(x => x !== c.code) })} />
              <span><b>{c.code} {c.name}</b><br />{c.concept} · {c.assessment}<br /><small>{c.faculty_name}</small></span><em>+{c.hours} h</em>
            </label>
          ))}
        </fieldset>
        <div className="grid gap-3">
          <h3 className="flex items-center gap-2.5"><span className="num">3</span>How you will cover it</h3>
          <Field label="Self-study plan and request to course in-charge"><textarea className="input" rows={4} maxLength={4000} placeholder="LMS modules, peer notes, compensatory assessment..." value={f.sdl} onChange={e => set({ sdl: e.target.value })} /></Field>
        </div>
      </div>
      <div className="rounded-[22px] bg-sun p-7 lg:sticky lg:top-24">
        <div className="num-display text-8xl leading-none!"><span key={hours} className="roll"><i>{hours}</i></span></div><h3>notional learning hours</h3>
        <ul className="mt-3 mb-5 text-sm">{checks.map(([t, ok]) => <li key={t} className="py-1">{ok ? '●' : '○'} {t}<span className="sr-only">{ok ? ' done' : ' missing'}</span></li>)}</ul>
        <button className="btn navy" disabled={!ready || act.isPending}>Send request →</button>
      </div>
    </form>
  )
}

function LogWork({ r, today, onClose }: { r: Req; today: string; onClose: () => void }) {
  const act = useAct()
  const [f, setF] = useState({ date: today, hours: '1', note: '', link: '' })
  return (
    <Modal title="Log learning hours" onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        act.mutate({ path: `/requests/${r.id}/work`, body: { ...f, hours: Number(f.hours) }, done: 'Hours logged' }, { onSuccess: onClose })
      }}>
        <NoteBox title="Your plan">{r.plan}</NoteBox>
        <div className="two">
          <Field label="Date"><input className="input" type="date" required max={today} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
          <Field label="Hours"><input className="input" type="number" required min="0.5" max="12" step="0.5" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></Field>
        </div>
        <Field label="What did you complete?"><textarea className="input" rows={3} required maxLength={4000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
        <Field label="Link to evidence (optional)"><input className="input" type="url" placeholder="https://" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></Field>
        <button className="btn justify-self-start" disabled={act.isPending}>Log hours</button>
      </form>
    </Modal>
  )
}

function PlanCard({ r, meta, open }: { r: Req; meta: Meta; open: () => void }) {
  const act = useAct()
  const [logging, setLogging] = useState(false)
  const stage = STAGES.indexOf(r.status)
  const short = r.hours_required - r.hours_logged
  return (
    <article className="card flex flex-col gap-3">
      <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="min-w-0 break-words">{r.event}</h3><Badge r={r} /></div>
      <div className="text-[13px] text-muted">{r.id} · {fmtRange(r.date_from, r.date_to)} · {r.courses.map(c => c.code).join(', ')}</div>
      {stage >= 0 && <div className="grid grid-cols-4 gap-1" aria-hidden>{STAGES.map((s, i) => <i key={s} className={`h-[7px] rounded ${i <= stage ? 'bg-green' : 'bg-line'}`} />)}</div>}
      {stage > 0 && <HoursBar r={r} />}
      <NoteBox title="Academic plan">{r.plan && r.plan + (r.plan_due ? `\nDue ${fmtDate(r.plan_due)}` : '')}</NoteBox>
      <NoteBox tone="r" title={r.status === 'declined' ? 'Declined' : 'Sent back'}>{r.returned}</NoteBox>
      <NoteBox tone="g" title="Faculty feedback">{r.feedback}</NoteBox>
      {r.status === 'requested' && <p className="text-sm">Waiting for your course in-charge.</p>}
      {r.status === 'planned' && r.work.length > 0 && (
        <ul className="text-sm">{r.work.map(w => (
          <li key={w.id} className="flex items-start justify-between gap-3 border-b border-line py-2">
            <span className="min-w-0 break-words"><b>{w.hours} h</b> {w.note}</span>
            <button aria-label={`Remove the ${w.hours} h entry from ${fmtDate(w.date)}`} className="rounded p-1 text-muted hover:text-ink" onClick={() => act.mutate({ path: `/requests/${r.id}/work/${w.id}`, method: 'DELETE', done: 'Entry removed' })}><Trash2 size={16} /></button>
          </li>
        ))}</ul>
      )}
      <div className="mt-auto flex flex-wrap gap-2 pt-1">
        {(r.status === 'planned' || r.status === 'approved') && <button className={`btn sm ${r.status === 'approved' || short <= 0 ? 'ghost' : ''}`} onClick={() => setLogging(true)}><Plus size={15} /> Log hours</button>}
        {r.status === 'planned' && <button className="btn sm green" disabled={short > 0 || act.isPending} onClick={() => act.mutate({ path: `/requests/${r.id}/submit`, done: 'Sent for review' })}>{short > 0 ? `${short} h left before review` : 'Send for review'}</button>}
        {r.status === 'approved' && !r.reflection && <a className="btn sm" href="#report">Map to outcomes</a>}
        <button className="btn sm ghost" onClick={open}>Details</button>
        {(r.status === 'requested' || r.status === 'planned') && <button className="px-2 text-[13px] font-semibold underline" onClick={() => confirm('Withdraw this request? You would need to send a new one.') && act.mutate({ path: `/requests/${r.id}/withdraw`, done: 'Request withdrawn' })}>Withdraw</button>}
      </div>
      {logging && <LogWork r={r} today={meta.today} onClose={() => setLogging(false)} />}
    </article>
  )
}

function Report({ list, meta }: { list: Req[]; meta: Meta }) {
  const act = useAct()
  const [picked, setPicked] = useState('')
  const r = list.find(x => x.id === picked) ?? list.find(x => !x.reflection) ?? list[0]
  const [drafts, setDrafts] = useState<Record<string, { outcomes: string[]; reflection: string }>>({})
  if (!r) return <p className="note mt-6 max-w-xl">This opens once a course in-charge approves one of your activities.</p>
  const f = drafts[r.id] ?? { outcomes: r.outcomes, reflection: r.reflection }
  const set = (v: Partial<typeof f>) => setDrafts({ ...drafts, [r.id]: { ...f, ...v } })
  return (
    <form className="card mt-6 grid gap-5" onSubmit={e => {
      e.preventDefault()
      act.mutate({ path: `/requests/${r.id}/report`, body: f, done: 'Report submitted' })
    }}>
      <Field label="Approved activity"><select className="input" value={r.id} onChange={e => setPicked(e.target.value)}>{list.map(x => <option key={x.id} value={x.id}>{x.event}{x.reflection ? ' (reported)' : ''}</option>)}</select></Field>
      <fieldset className="grid gap-2.5 md:grid-cols-2">
        <legend className="mb-2 text-[13px] font-semibold">Programme outcomes you built</legend>
        {Object.entries(meta.outcomes).map(([k, v]) => (
          <label key={k} className="opt"><input type="checkbox" checked={f.outcomes.includes(k)} onChange={e => set({ outcomes: e.target.checked ? [...f.outcomes, k] : f.outcomes.filter(x => x !== k) })} /><span><b>{k}</b> {v}</span></label>
        ))}
      </fieldset>
      <Field label="Reflection and evidence"><textarea className="input" rows={4} required maxLength={4000} placeholder="What you did, which course idea you applied, and the result" value={f.reflection} onChange={e => set({ reflection: e.target.value })} /></Field>
      <button className="btn justify-self-start" disabled={!f.outcomes.length || !f.reflection.trim() || act.isPending}>{r.reflection ? 'Update report' : 'Submit report'}</button>
    </form>
  )
}

export default function Student() {
  const { data: me } = useMe()
  const meta = useMeta()
  const requests = useRequests()
  const register = useRegister()
  const letters = useLetters()
  const [from] = useSearchParams()
  const [openId, setOpenId] = useState(from.get('open') ?? '')
  const [letter, setLetter] = useState<LetterData | null>(null)
  if (meta.isError || requests.isError) return <Failed error={(meta.error ?? requests.error)!} retry={() => { meta.refetch(); requests.refetch() }} />
  if (!me || !meta.data || !requests.data) return <Loading />
  const list = requests.data
  const open = list.find(r => r.id === openId)
  return (
    <>
      <Arrive />
      <section className="pt-9 pb-12"><div className="wrap">
        <Head kicker={[me.usn, me.semester && `Semester ${me.semester}`, me.section && `Section ${me.section}`].filter(Boolean).join(' · ')} title={`Hello, ${me.name}`} />
        <Stats items={[
          ['Requests', list.length], ['Approved', list.filter(r => r.status === 'approved').length],
          ['Learning hours', list.reduce((a, r) => a + r.hours_logged, 0)], ['AoL score this month', register.data?.rows[0]?.score ?? 0, '%'],
        ]} />
        {!!letters.data?.length && (
          <div className="mt-5 flex flex-wrap gap-2">
            {letters.data.map(l => <button key={l.code} className="btn sm green" onClick={() => setLetter(l)}><Award size={16} /> {l.label}</button>)}
          </div>
        )}
      </div></section>

      <section className="sec bg-white" id="plan"><div className="wrap">
        <Head kicker="Steps 1 to 3" title="Event planner" sub="Fill the three blocks. The yellow card shows what is still missing and your learning hours." />
        <Planner meta={meta.data} />
      </div></section>

      <section className="sec" id="mine"><div className="wrap">
        <Head kicker="Steps 4 to 8" title="My plans and feedback" />
        {list.length ? (
          <div className="mt-6 grid gap-4 md:grid-cols-2">{list.map(r => <PlanCard key={r.id} r={r} meta={meta.data} open={() => setOpenId(r.id)} />)}</div>
        ) : <p className="note mt-6 max-w-xl">No requests yet. Use the event planner above.</p>}
        <div className="mt-8" id="calendar"><Calendar requests={list} today={meta.data.today} onOpen={r => setOpenId(r.id)} /></div>
      </div></section>

      <section className="sec bg-white" id="report"><div className="wrap">
        <Head kicker="Steps 9 to 11" title="Connect it to outcomes" sub="Pick the programme outcomes your activity built, then say what you did." />
        <Report list={list.filter(r => r.status === 'approved')} meta={meta.data} />
      </div></section>

      {open && <Modal title={open.event} onClose={() => setOpenId('')} wide><RequestDetail r={open} outcomes={meta.data.outcomes} /></Modal>}
      {letter && <LetterModal letter={letter} onClose={() => setLetter(null)} />}
    </>
  )
}
