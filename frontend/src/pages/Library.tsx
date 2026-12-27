import { Check, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Failed, Field, Head, HoursBar, Loading, Modal, NoteBox, RequestDetail, Stats } from '../components/common'
import { Cover } from '../components/Cover'
import { useAct, useMeta, useRequests, type Meta, type Req } from '../lib/api'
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

/** The right-hand page: what the teacher gave for one event, and submitting it. */
function Activities({ r, meta }: { r: Req; meta: Meta }) {
  const act = useAct()
  const [form, setForm] = useState<'log' | 'report' | 'detail' | null>(null)
  const [activity, setActivity] = useState<number | null>(null)
  const log = (i: number | null) => { setActivity(i); setForm('log') }
  const todo = left(r), short = Math.max(0, r.hours_required - r.hours_logged)
  const late = r.status === 'planned' && r.submit_by < meta.today
  return (
    <article className="border-t border-line py-5 first:border-0 first:pt-0" id={r.id}>
      <div className="flex flex-wrap items-start justify-between gap-2"><h3 className="min-w-0 break-words">{r.event}</h3><Badge r={r} /></div>
      <p className="text-[13px] text-muted">{fmtRange(r.date_from, r.date_to)}</p>
      {r.status === 'planned' && <p className={`mt-3 rounded-xl px-3.5 py-2.5 text-sm font-semibold ${late ? 'bg-[#fdeae5] text-[#8a2c15]' : 'bg-[#ffeeb8]'}`}>{late ? `Not submitted. It was due on ${fmtDate(r.submit_by)}. Finish it now.` : `Submit by ${fmtDate(r.submit_by)}, before you go.`}</p>}
      <div className="mt-3 grid gap-2"><NoteBox tone="r" title="Sent back">{r.returned}</NoteBox><NoteBox tone="g" title="Teacher's feedback">{r.feedback}</NoteBox></div>
      <h4 className="mt-4 text-[13px] font-bold">Activities from {r.plan_by}</h4>
      <ul>
        {r.activities.map((text, i) => (
          <li key={i} className="flex items-start gap-3 border-b border-line py-2.5 text-sm">
            <span className={`mt-0.5 grid size-6 flex-none place-items-center rounded-full ${done(r, i) ? 'bg-green text-white' : 'border-2 border-dashed border-[#8f8a7c]'}`} role="img" aria-label={done(r, i) ? 'Done' : 'To do'}>{done(r, i) && <Check size={14} />}</span>
            <span className="min-w-0 flex-1 break-words">{text}</span>
            {r.status === 'planned' && !done(r, i) && <button className="btn sm" onClick={() => log(i)}>Done</button>}
          </li>
        ))}
      </ul>
      <div className="mt-4"><HoursBar r={r} /></div>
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

/** An open book: the days missed on the left page, the activities on the right. */
function OpenBook({ s, meta }: { s: Subject; meta: Meta }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => { box.current?.scrollIntoView({ block: 'nearest' }) }, [s.code])
  // What needs doing first, then the newest.
  const list = [...s.requests].sort((a, b) => Number(b.status === 'planned') - Number(a.status === 'planned') || b.date_from.localeCompare(a.date_from))
  const need = list.reduce((a, r) => a + r.hours_required, 0), have = list.reduce((a, r) => a + Math.min(r.hours_logged, r.hours_required), 0)
  return (
    <div ref={box} key={s.code} className="spread mt-8" style={{ background: s.look.cover }} role="region" aria-label={s.name}>
      <div className="page left">
        <div className="kicker">{s.code}</div><h2 className="text-3xl!">{s.name}</h2><p className="mt-1 text-sm text-muted">{s.teacher}</p>
        <div className="mt-5 flex items-end gap-3"><span className="num-display text-6xl">{Math.round((have / need) * 100)}%</span><span className="pb-1.5 text-sm">of the missed learning<br />is covered</span></div>
        <h3 className="mt-6">Days I miss · {missedDays(list)}</h3>
        {list.map(r => (
          <div key={r.id} className="mt-3 text-sm"><b>{r.event}</b>
            <ul className="mt-1.5 flex flex-wrap gap-1.5">{r.courses.filter(c => c.code === s.code).flatMap(c => c.days).map(d => <li key={d} className="rounded-lg bg-[#ebe8df] px-2.5 py-1 text-[13px] font-semibold">{fmtDay(d)}</li>)}</ul>
          </div>
        ))}
      </div>
      <div className="page right">{list.map(r => <Activities key={r.id} r={r} meta={meta} />)}</div>
    </div>
  )
}

export default function Library() {
  const meta = useMeta(), requests = useRequests()
  const [params, setParams] = useSearchParams()
  if (meta.isError || requests.isError) return <Failed error={(meta.error ?? requests.error)!} retry={() => { meta.refetch(); requests.refetch() }} />
  if (!meta.data || !requests.data) return <Loading />
  const books = subjects(requests.data)
  const open = books.find(b => b.code === params.get('subject'))
  const all = requests.data.filter(r => ['planned', 'submitted', 'approved'].includes(r.status))
  const sent = all.filter(r => r.on_time !== null), total = all.reduce((a, r) => a + r.activities.length, 0)
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker="My library" title="My subjects" sub="When a teacher approves your plan, that subject becomes a book here. Open one to see the days you miss and what to finish before you go." />
      {books.length === 0 ? <p className="note mt-6 max-w-xl">Your library is empty. A book appears when a teacher approves your plan. <Link className="font-semibold underline" to="/plans">See my plans</Link></p> : (
        <>
          <Stats items={[
            ['Class days missed', missedDays(all)], ['Activities done', total - all.reduce((a, r) => a + left(r), 0), ` of ${total}`],
            ['Study hours', all.reduce((a, r) => a + r.hours_logged, 0), ` of ${all.reduce((a, r) => a + r.hours_required, 0)}`], ['Submitted on time', sent.filter(r => r.on_time).length, ` of ${sent.length}`],
          ]} />
          <div className="ledge room">
            {books.map(b => {
              const todo = b.requests.filter(r => r.status === 'planned').length
              return (
                <button key={b.code} aria-pressed={b === open} className="tome" onClick={() => setParams(b === open ? {} : { subject: b.code }, { replace: true })} aria-label={`${b.name}, ${todo ? `${todo} to submit` : 'nothing to submit'}`}>
                  <Cover b={{ title: b.name, by: b.teacher, look: b.look, art: b.art }} />
                  {todo > 0 && <span className="flag">To submit</span>}
                </button>
              )
            })}
          </div>
          {open ? <OpenBook s={open} meta={meta.data} /> : <p className="mt-6 text-center text-muted">Choose a book to open it.</p>}
        </>
      )}
    </div></section>
  )
}
