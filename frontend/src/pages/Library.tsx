import { Check, Plus, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Badge, Failed, Field, Head, HoursBar, Loading, Modal, NoteBox, RequestDetail, Stats } from '../components/common'
import { Cover } from '../components/Cover'
import { OpenBook, type Page } from '../components/OpenBook'
import { useAct, useCourses, useMeta, useRequests, type Meta, type Req } from '../lib/api'
import { subjects, type Subject } from '../lib/books'
import { fmtDate, fmtDay, fmtRange } from '../lib/utils'
import '../room.css'

const done = (r: Req, i: number) => r.status !== 'planned' || r.work.some(w => w.activity === i)
const left = (r: Req) => r.activities.filter((_, i) => !done(r, i)).length
const missedDays = (list: Req[]) => [...new Set(list.flatMap(r => r.courses.flatMap(c => c.days.map(d => c.code + d))))].length

function LogWork({ r, activity, today, onClose }: { r: Req; activity: number | null; today: string; onClose: () => void }) {
  const act = useAct()
  // Suggest an equal share of the hours that are left, in half hours.
  const share = Math.ceil((Math.max(0.5, r.hours_required - r.hours_logged) / Math.max(1, left(r))) * 2) / 2
  const [f, setF] = useState({ date: today, hours: String(Math.min(12, share)), note: activity === null ? '' : r.activities[activity].slice(0, 4000), link: '' })
  return (
    <Modal title={activity === null ? 'Add study hours' : 'Activity done'} onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        act.mutate({ path: `/requests/${r.id}/work`, body: { ...f, hours: Number(f.hours), activity }, done: activity === null ? 'Hours added' : 'Activity done' }, { onSuccess: onClose })
      }}>
        <Field label="What did you do?"><textarea className="input" rows={3} required maxLength={4000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
        <div className="two">
          <Field label="Hours it took"><input className="input" type="number" required min="0.5" max="12" step="0.5" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></Field>
          <Field label="Date"><input className="input" type="date" required max={today} value={f.date} onChange={e => setF({ ...f, date: e.target.value })} /></Field>
        </div>
        <Field label="Link to your work (optional)"><input className="input" type="url" maxLength={500} placeholder="https://" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></Field>
        <button className="btn justify-self-start" disabled={act.isPending}>{activity === null ? 'Add hours' : 'Mark as done'}</button>
      </form>
    </Modal>
  )
}

function Report({ r, meta, onClose }: { r: Req; meta: Meta; onClose: () => void }) {
  const act = useAct()
  const [f, setF] = useState({ outcomes: r.outcomes, reflection: r.reflection })
  return (
    <Modal title="What did you learn?" onClose={onClose} wide>
      <form className="grid gap-5" onSubmit={e => { e.preventDefault(); act.mutate({ path: `/requests/${r.id}/report`, body: f, done: 'Report saved' }, { onSuccess: onClose }) }}>
        <fieldset className="grid gap-2.5 md:grid-cols-2">
          <legend className="mb-2 text-[13px] font-semibold">Programme outcomes you built at {r.event}</legend>
          {Object.entries(meta.outcomes).map(([k, v]) => (
            <label key={k} className="opt"><input type="checkbox" checked={f.outcomes.includes(k)} onChange={e => setF({ ...f, outcomes: e.target.checked ? [...f.outcomes, k] : f.outcomes.filter(x => x !== k) })} /><span><b>{k}</b> {v}</span></label>
          ))}
        </fieldset>
        <Field label="What you did, and the class idea you used"><textarea className="input" rows={4} required maxLength={4000} value={f.reflection} onChange={e => setF({ ...f, reflection: e.target.value })} /></Field>
        <button className="btn justify-self-start" disabled={!f.outcomes.length || !f.reflection.trim() || act.isPending}>Save</button>
      </form>
    </Modal>
  )
}

const Days = ({ list }: { list: string[] }) => (
  <ul className="mt-1.5 flex flex-wrap gap-1.5" aria-label="Days I miss">{list.map(d => <li key={d} className="rounded-lg bg-tint-sand px-2.5 py-1 text-[13px] font-semibold">{fmtDay(d)}</li>)}</ul>
)

/** One page of the book: one event, what the teacher gave for it, and submitting it. */
function Activities({ r, code, meta }: { r: Req; code: string; meta: Meta }) {
  const act = useAct()
  const [form, setForm] = useState<'log' | 'report' | 'detail' | null>(null)
  const [activity, setActivity] = useState<number | null>(null)
  const log = (i: number | null) => { setActivity(i); setForm('log') }
  const todo = left(r), short = Math.max(0, r.hours_required - r.hours_logged)
  const late = r.status === 'planned' && r.submit_by < meta.today
  return (
    <article>
      <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="min-w-0 text-[22px] break-words">{r.event}</h3><Badge r={r} /></div>
      <p className="mt-1 text-[13px] text-muted">{fmtRange(r.date_from, r.date_to)}. I miss this class on:</p>
      <Days list={r.courses.filter(c => c.code === code).flatMap(c => c.days)} />
      {r.status === 'requested' && r.waiting_for.length > 0 && <p className="note mt-4"><b>Your proof is being verified</b> by the {r.waiting_for.join(' and ').toLowerCase()}. Your teacher plans after that.</p>}
      {r.status === 'requested' && !r.waiting_for.length && <p className="note mt-4"><b>Waiting for {r.courses[0].faculty_name}.</b> The activities appear on this page as soon as the plan is approved.</p>}
      {r.status === 'planned' && <p className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${late ? 'bg-tint-coral text-late' : 'bg-tint-sun'}`}>{late ? `Not submitted. It was due on ${fmtDate(r.submit_by)}. Finish it now.` : `Submit by ${fmtDate(r.submit_by)}, before you go.`}</p>}
      <div className="mt-3 grid gap-2"><NoteBox tone="r" title="Sent back">{r.returned}</NoteBox><NoteBox tone="g" title="Teacher's feedback">{r.feedback}</NoteBox></div>
      {r.lessons && <div className="mt-3"><NoteBox title="Lessons covered on the days I miss">{`\n${r.lessons}`}</NoteBox></div>}
      {r.activities.length > 0 && <h4 className="mt-4 text-[13px] font-bold">Activities from {r.plan_by}</h4>}
      <ul>
        {r.activities.map((text, i) => (
          <li key={i} className="flex items-start gap-3 border-b border-line py-2.5 text-sm">
            <span className={`mt-0.5 grid size-6 flex-none place-items-center rounded-full ${done(r, i) ? 'bg-green text-white' : 'border-2 border-dashed border-[#8f8a7c]'}`} role="img" aria-label={done(r, i) ? 'Done' : 'To do'}>{done(r, i) && <Check size={14} />}</span>
            <span className="min-w-0 flex-1 break-words">{text}</span>
            {r.status === 'planned' && !done(r, i) && <button className="btn sm" onClick={() => log(i)}>Done</button>}
          </li>
        ))}
      </ul>
      {r.status !== 'requested' && <div className="mt-4"><HoursBar r={r} /></div>}
      {r.status === 'planned' && r.work.length > 0 && (
        <details className="mt-3 text-sm"><summary className="cursor-pointer font-semibold">What I logged</summary>
          <ul>{r.work.map(w => (
            <li key={w.id} className="flex items-start justify-between gap-3 border-b border-line py-2"><span className="min-w-0 break-words"><b>{w.hours} h</b> {w.note}</span>
              <button aria-label={`Remove the ${w.hours} h entry from ${fmtDate(w.date)}`} className="rounded p-1 text-muted hover:text-ink" onClick={() => act.mutate({ path: `/requests/${r.id}/work/${w.id}`, method: 'DELETE', done: 'Entry removed' })}><Trash2 size={16} /></button></li>
          ))}</ul>
        </details>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {r.status === 'planned' && <button className="btn green" disabled={todo > 0 || short > 0 || act.isPending} onClick={() => act.mutate({ path: `/requests/${r.id}/submit`, done: 'Submitted to your teacher' })}>{todo ? `${todo} ${todo === 1 ? 'activity' : 'activities'} left` : short ? `${short} h left` : 'Submit to my teacher'}</button>}
        {(r.status === 'planned' && !todo && short > 0) && <button className="btn sm ghost" onClick={() => log(null)}><Plus size={15} /> Add study hours</button>}
        {r.status === 'approved' && <button className={`btn sm ${r.reflection ? 'ghost' : ''}`} onClick={() => setForm('report')}>{r.reflection ? 'Edit what I learned' : 'Write what I learned'}</button>}
        <button className="btn sm ghost" onClick={() => setForm('detail')}>Details</button>
      </div>
      {form === 'log' && <LogWork r={r} activity={activity} today={meta.today} onClose={() => setForm(null)} />}
      {form === 'report' && <Report r={r} meta={meta} onClose={() => setForm(null)} />}
      {form === 'detail' && <Modal title={r.event} onClose={() => setForm(null)} wide><RequestDetail r={r} outcomes={meta.outcomes} /></Modal>}
    </article>
  )
}

const rank = ['planned', 'requested', 'submitted', 'approved']
/** What needs doing first, then the newest. */
const sorted = (list: Req[]) => [...list].sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status) || b.date_from.localeCompare(a.date_from))

/** The first page: how the subject stands, and what is in the book. */
function TitlePage({ s, list, turnTo }: { s: Subject; list: Req[]; turnTo: (page: number) => void }) {
  const live = list.filter(r => r.status !== 'requested')
  const need = live.reduce((a, r) => a + r.hours_required, 0), have = live.reduce((a, r) => a + Math.min(r.hours_logged, r.hours_required), 0)
  return (
    <>
      <div className="kicker">{s.code}</div><h2 className="text-3xl!">{s.name}</h2><p className="mt-1 text-sm text-muted">{s.teacher}</p>
      {need > 0 && <div className="mt-5 flex items-end gap-3"><span className="num-display text-6xl">{Math.round((have / need) * 100)}%</span><span className="pb-1.5 text-sm">of the missed learning<br />is covered</span></div>}
      <dl className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
        <div><dt className="text-[13px] text-muted">In class now</dt><dd className="font-semibold">{s.concept}</dd></div>
        <div><dt className="text-[13px] text-muted">Assessment</dt><dd className="font-semibold">{s.assessment}</dd></div>
      </dl>
      {list.length > 0 && (
        <nav className="mt-6" aria-label="In this book">
          <h3>In this book</h3>
          <ol className="toc">{list.map((r, i) => <li key={r.id}><button onClick={() => turnTo(i + 1)}><span><b>{r.event}</b><br /><small className="text-muted">{r.status_label}</small></span><i aria-hidden /><span>{i + 2}</span></button></li>)}</ol>
        </nav>
      )}
    </>
  )
}

const LastPage = ({ s, empty }: { s: Subject; empty: boolean }) => (
  <div className="grid min-h-full content-center justify-items-center gap-4 py-8 text-center">
    <span className="block w-32 text-head [&_svg]:w-full" aria-hidden>{s.art}</span>
    <h3 className="text-[22px]">{empty ? 'Nothing to finish here' : 'That is everything so far'}</h3>
    <p className="max-w-72 text-sm">Going for a match or a fest? Plan your absence. When {s.teacher} approves it, the activities get their own page in this book.</p>
    <Link className="btn sm" to="/absence">Plan my absence</Link>
  </div>
)

/** A subject as a book: how it stands on the first page, then one page for each event. */
function SubjectBook({ s, plan, meta, onClose }: { s: Subject; plan: string | null; meta: Meta; onClose: () => void }) {
  // Pages keep their place while the book is open, also when an event moves on to its next stage.
  const [order] = useState(() => sorted(s.requests).map(r => r.id))
  const place = (r: Req) => { const i = order.indexOf(r.id); return i < 0 ? order.length : i }
  const list = [...s.requests].sort((a, b) => place(a) - place(b))
  const work = list.findIndex(r => r.id === plan) + 1 || (list.length && !matchMedia('(min-width: 900px)').matches ? 1 : 0)   // a phone shows one page, so it opens at the work
  const pages = (turnTo: (page: number) => void): Page[] => [
    { id: 'title', content: <TitlePage s={s} list={list} turnTo={turnTo} /> },
    ...list.map(r => ({ id: r.id, content: <Activities r={r} code={s.code} meta={meta} /> })),
    ...(list.length % 2 ? [] : [{ id: 'last', content: <LastPage s={s} empty={!list.length} /> }]),
  ]
  return <OpenBook title={s.name} look={s.look} cover={<Cover b={{ title: s.name, by: s.teacher, look: s.look, art: s.art }} />} pages={pages} start={work} from={() => document.getElementById(`book-${s.code}`)} onClose={onClose} />
}

/** A closed book on the shelf. */
function Tome({ b, onOpen }: { b: Subject; onOpen: (b: Subject) => void }) {
  const todo = b.requests.filter(r => r.status === 'planned').length, asked = b.requests.filter(r => r.status === 'requested').length
  return (
    <button id={`book-${b.code}`} className="tome" aria-haspopup="dialog" onClick={() => onOpen(b)} aria-label={`Open ${b.name}${todo ? `, ${todo} to submit` : asked ? ', waiting for the teacher' : ''}`}>
      <span className="lid"><Cover b={{ title: b.name, by: b.teacher, look: b.look, art: b.art }} /></span>
      {(todo > 0 || asked > 0) && <span className="flag">{todo ? 'To submit' : 'Waiting'}</span>}
    </button>
  )
}

const MANY = 14

export default function Library() {
  const meta = useMeta(), requests = useRequests(), courses = useCourses()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const opened = useRef(false)   // opened from the shelf, so the back button of the phone closes the book
  const [all, setAll] = useState(false)
  const failed = [meta, requests, courses].find(q => q.isError)
  if (failed) return <Failed error={failed.error!} retry={() => { meta.refetch(); requests.refetch(); courses.refetch() }} />
  if (!meta.data || !requests.data || !courses.data) return <Loading />
  const books = subjects(requests.data, courses.data), work = books.filter(b => b.requests.length), rest = books.filter(b => !b.requests.length)
  const own = rest.filter(b => b.mine), shown = all ? rest : own.slice(0, MANY)   // the subjects of my semester; the others are one click away
  const open = books.find(b => b.code === params.get('subject'))
  const live = requests.data.filter(r => ['planned', 'submitted', 'approved'].includes(r.status))
  const sent = live.filter(r => r.on_time !== null), total = live.reduce((a, r) => a + r.activities.length, 0)
  const close = () => { if (opened.current) navigate(-1); else setParams({}, { replace: true }); opened.current = false }
  const look = (b: Subject) => { opened.current = true; setParams({ subject: b.code }) }
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker="My library" title="My subjects" sub="Every subject is a book. Choose one and it opens at your work: the days you miss, the activities from your teacher, and what to finish before you go." />
      {books.length === 0 ? <p className="note mt-6 max-w-xl">No subjects have been added yet. The academic office adds them.</p> : (
        <>
          {live.length > 0 && <Stats items={[
            ['Class days missed', missedDays(live)], ['Activities done', total - live.reduce((a, r) => a + left(r), 0), ` of ${total}`],
            ['Study hours', live.reduce((a, r) => a + r.hours_logged, 0), ` of ${live.reduce((a, r) => a + r.hours_required, 0)}`], ['Submitted on time', sent.filter(r => r.on_time).length, ` of ${sent.length}`],
          ]} />}
          {work.length > 0 && <><h3 className="mt-9">With work in them · {work.length}</h3><div className="ledge room">{work.map(b => <Tome key={b.code} b={b} onOpen={look} />)}</div></>}
          {rest.length > 0 && (
            <>
              {shown.length > 0 && <><h3 className="mt-9">{all || own.length === rest.length ? work.length ? 'Other subjects' : 'All subjects' : work.length ? 'My other subjects' : 'This semester'} · {all ? rest.length : own.length}</h3>
                <div className="ledge rest room">{shown.map(b => <Tome key={b.code} b={b} onOpen={look} />)}</div></>}
              {(all || shown.length < rest.length) && <button className="btn sm ghost mt-5" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${rest.length} subjects`}</button>}
            </>
          )}
          {open && <SubjectBook key={open.code} s={open} plan={params.get('plan')} meta={meta.data} onClose={close} />}
        </>
      )}
    </div></section>
  )
}
