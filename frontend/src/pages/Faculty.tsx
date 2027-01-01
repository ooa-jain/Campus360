import { Copy, Search } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Calendar from '../components/Calendar'
import { Badge, Failed, Field, Head, Loading, Modal, RequestDetail, Stats } from '../components/common'
import { Arrive } from '../components/Motion'
import { TeamMark } from '../components/Who'
import { ClassSwitch } from '../components/TopTabs'
import { Proofs } from '../components/Proofs'
import { useAct, useDepartment, useMe, useMeta, useRequests, type Req } from '../lib/api'
import { useChosenClass } from '../lib/chosen'
import { fmtDay, fmtRange, fmtShort, plural } from '../lib/utils'

const COLUMNS = ['requested', 'planned', 'submitted', 'approved'] as const

const Deadline = ({ date, label, today }: { date: string; label: string; today: string }) => <span className={`mt-1 block font-semibold ${date < today ? 'text-late' : ''}`}>{label} {fmtShort(date)}{date < today && ', late'}</span>

const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/** The same event and the same subject, so one plan fits both. An event students typed in themselves is matched by its name and its days. */
const together = (a: Req, b: Req) => a.courses[0].code === b.courses[0].code
  && !a.waiting_for.length === !b.waiting_for.length && (a.event_id || b.event_id ? a.event_id === b.event_id : plain(a.event) === plain(b.event) && a.date_from <= b.date_to && b.date_from <= a.date_to)
const weekday = (d: string) => new Date(d + 'T00:00Z').getUTCDay()
const doubtful = (r: Req) => r.track === 'College fests' && ['off', 'other'].includes(r.who?.team.state ?? '')

/** Approving: when the class is, what the student does instead, and who else gets the same plan. */
function Approve({ r, all, onOpen, decline }: { r: Req; all: Req[]; onOpen: (id: string) => void; decline: () => void }) {
  const act = useAct<{ sent: number; failed: unknown[] }>()
  const others = all.filter(x => x.id !== r.id && x.status === 'requested' && !x.waiting_for.length && together(x, r))
  const before = all.find(x => x.id !== r.id && x.plan && together(x, r))
  const template = useDepartment().data?.plan_template
  const [text, setText] = useState('')
  const [lessons, setLessons] = useState('')
  const [due, setDue] = useState(r.submit_by)
  // Someone who is not on a festing team is left out until the teacher ticks them.
  const [on, setOn] = useState<string[]>(() => others.filter(x => !doubtful(x)).map(x => x.id))
  // The time of this class on that weekday, from an earlier plan for the same subject and section.
  const usual = (day: string) => all.filter(x => x.section === r.section && x.courses[0].code === r.courses[0].code).flatMap(x => x.times).find(t => weekday(t.day) === weekday(day))
  const [times, setTimes] = useState<Record<string, [string, string]>>(() => Object.fromEntries(r.courses[0].days.map(d => { const t = r.class_times.find(x => x.day === d) ?? usual(d); return [d, [t?.time_from ?? '', t?.time_to ?? '']] })))
  const ids = [r.id, ...others.filter(x => on.includes(x.id)).map(x => x.id)]
  const send = () => act.mutate({
    path: '/requests/plan-many', done: ids.length > 1 ? `Sent to ${ids.length} students` : 'Approved. The student has the activities.',
    body: { ids, plan: text, due, lessons, times: Object.entries(times).filter(([, [a, b]]) => a && b).map(([day, [time_from, time_to]]) => ({ day, time_from, time_to })) },
  })
  return (
    <form className="mb-5 grid gap-5 rounded-2xl bg-paper p-5" onSubmit={e => { e.preventDefault(); send() }}>
      <div className="grid gap-2">
        <h3 className="text-base">1. When is this class? <span className="font-normal text-muted">From your timetable{r.section && ` for section ${r.section}`}. You can leave it empty.</span></h3>
        <div className="grid max-h-60 gap-2 overflow-y-auto sm:grid-cols-2">{r.courses[0].days.map(d => (
          <div key={d} className="flex flex-wrap items-center gap-2 text-sm"><b className="w-24">{fmtDay(d)}</b>
            {([0, 1] as const).map(i => <input key={i} type="time" className="input w-auto! bg-surface! px-2.5!" aria-label={`${fmtDay(d)}, ${i ? 'ends' : 'starts'} at`} required={!!times[d][1 - i]} min={i ? times[d][0] || undefined : undefined} value={times[d][i]} onChange={e => setTimes({ ...times, [d]: i ? [times[d][0], e.target.value] : [e.target.value, times[d][1]] })} />)}
          </div>
        ))}</div>
      </div>
      <div className="grid gap-3">
        <h3 className="text-base">2. What will they do for {r.courses.map(c => c.name).join(', ')}?</h3>
        {before && !text && <button type="button" className="btn sm ghost justify-self-start" onClick={() => setText(before.plan)}><Copy size={15} aria-hidden /> Use the plan I sent {before.student_name} for this event</button>}
        {template && !text && <button type="button" className="btn sm ghost justify-self-start" onClick={() => setText(template)}><Copy size={15} aria-hidden /> Start from the assessment plan format</button>}
        <Field label="Activities, one on each line"><textarea className="input bg-surface!" rows={4} required maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder={'Read chapter 4\nSolve the CA-2 problem set\nWrite a one-page summary'} /></Field>
        <Field label="Lessons you will teach on those days (optional, you can write this after the class too)"><textarea className="input bg-surface!" rows={2} maxLength={4000} value={lessons} onChange={e => setLessons(e.target.value)} placeholder="Unit 3: cost of capital" /></Field>
        <div className="max-w-60"><Field label="They submit by (2 days before)"><input className="input bg-surface!" type="date" required value={due} onChange={e => setDue(e.target.value)} /></Field></div>
      </div>
      {others.length > 0 && (
        <fieldset className="grid gap-2">
          <legend className="mb-2 flex w-full flex-wrap items-center gap-3"><h3 className="text-base">3. {plural(others.length, 'more student')} asked for this event</h3><button type="button" className="text-[13px] font-semibold underline" onClick={() => setOn(on.length === others.length ? [] : others.map(x => x.id))}>{on.length === others.length ? 'Untick all' : 'Tick all'}</button></legend>
          <p className="text-sm text-muted">Everyone who is ticked gets the same plan.</p>
          <div className="grid max-h-72 gap-2 overflow-y-auto">{others.map(x => (
            <div key={x.id} className="opt flex-wrap items-center! bg-surface">
              <label className="flex min-w-48 flex-1 cursor-pointer items-center gap-3"><input type="checkbox" className="mt-0!" checked={on.includes(x.id)} onChange={e => setOn(e.target.checked ? [...on, x.id] : on.filter(i => i !== x.id))} /><span><b>{x.student_name}</b> <span className="text-muted">{x.usn}{x.section && ` · ${x.section}`}{x.who?.part && ` · ${x.who.part}`}</span></span></label>
              <TeamMark r={x} /><button type="button" className="text-[13px] font-semibold underline" onClick={() => onOpen(x.id)}>Look</button>
            </div>
          ))}</div>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button className="btn sm" disabled={!text.trim() || !due || act.isPending}>{ids.length > 1 ? `Approve and send to all ${ids.length}` : 'Approve and send'}</button>
        <button type="button" className="btn sm ghost" onClick={decline}>Decline {others.length > 0 ? r.student_name : 'instead'}</button>
      </div>
    </form>
  )
}

/** What was taught while the student was away. Written before the event or after the class. */
function Lessons({ r }: { r: Req }) {
  const act = useAct()
  const [text, setText] = useState(r.lessons)
  if (!['planned', 'submitted', 'approved'].includes(r.status)) return null
  return (
    <form className="mb-5 grid gap-3 rounded-2xl bg-paper p-5" onSubmit={e => { e.preventDefault(); act.mutate({ path: `/requests/${r.id}/lessons`, method: 'PUT', body: { lessons: text }, done: 'Saved. The student has been told.' }) }}>
      <Field label="Lessons covered on the missed days"><textarea className="input bg-surface!" rows={2} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder="Unit 3: cost of capital, problems 1 to 4" /></Field>
      <button className="btn sm justify-self-start" disabled={!text.trim() || text === r.lessons || act.isPending}>Save the lessons</button>
    </form>
  )
}

/** The decision form for the stage this request is at. */
function Decide({ r, all, onOpen }: { r: Req; all: Req[]; onOpen: (id: string) => void }) {
  const act = useAct()
  const [text, setText] = useState('')
  const [declining, setDeclining] = useState(false)
  const go = (path: string, body: object, done: string) =>
    act.mutate({ path: `/requests/${r.id}/${path}`, body, done }, { onSuccess: () => { setText(''); setDeclining(false) } })
  const empty = !text.trim() || act.isPending

  if (r.status === 'requested' && r.waiting_for.length) return null   // RequestDetail says who still has to verify the proof
  if (r.status === 'requested') return !declining ? <Approve r={r} all={all} onOpen={onOpen} decline={() => setDeclining(true)} /> : (
    <div className="mb-5 grid gap-3 rounded-2xl bg-paper p-5">
      <Field label={`Why are you declining ${r.student_name}?`}><textarea className="input bg-surface!" rows={3} maxLength={4000} value={text} onChange={e => setText(e.target.value)} /></Field>
      <div className="flex flex-wrap gap-2">
        <button className="btn sm" disabled={empty} onClick={() => go('decline', { reason: text }, 'Request declined')}>Decline</button>
        <button className="btn sm ghost" onClick={() => setDeclining(false)}>Back</button>
      </div>
    </div>
  )
  if (r.status === 'submitted') return (
    <div className="mb-5 grid gap-3 rounded-2xl bg-paper p-5">
      <Field label="Feedback to the student (needed to send back)"><textarea className="input" rows={3} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder="Did learning continue? What should be fixed?" /></Field>
      <div className="flex flex-wrap gap-2">
        <button className="btn sm green" disabled={act.isPending} onClick={() => go('approve', { feedback: text }, 'Completed')}>Work is complete</button>
        <button className="btn sm ghost" disabled={empty} onClick={() => go('return', { reason: text }, 'Sent back to student')}>Send back</button>
      </div>
    </div>
  )
  return null
}

export default function Faculty() {
  const { data: me } = useMe()
  const meta = useMeta()
  const requests = useRequests()
  const chosen = useChosenClass()
  const [from] = useSearchParams()
  const [openId, setOpenId] = useState(from.get('open') ?? '')
  const [q, setQ] = useState(from.get('q') ?? '')
  const [track, setTrack] = useState(from.get('track') ?? '')
  if (meta.isError || requests.isError) return <Failed error={(meta.error ?? requests.error)!} retry={() => { meta.refetch(); requests.refetch() }} />
  if (!me || !meta.data || !requests.data) return <Loading />
  const all = chosen.only(requests.data)
  const needle = q.trim().toLowerCase()
  const list = all.filter(r => (!track || r.track === track) && (!needle || `${r.student_name} ${r.usn} ${r.event} ${r.id} ${r.courses.map(c => c.code).join(' ')}`.toLowerCase().includes(needle)))
  const count = (s: string) => all.filter(r => r.status === s).length
  const open = requests.data.find(r => r.id === openId)   // a link from the bell opens it whichever class is chosen
  const closed = list.filter(r => r.status === 'declined' || r.status === 'withdrawn')
  return (
    <>
      <Arrive />
      <section className="pt-9 pb-16"><div className="wrap">
        <ClassSwitch />
        <Head kicker={chosen.one?.name ?? 'Faculty'} title={me.role === 'admin' ? 'All requests' : 'The faculty desk'} sub="Approve a week before the event and give the activities. The student submits 2 days before. Then check the work." />
        <Stats items={[['To approve', count('requested')], ['To check', count('submitted')], ['Students working', count('planned')], ['Completed', count('approved')]]} />
        <Proofs />
        <div className="mt-6 flex flex-wrap gap-3">
          <label className="relative min-w-60 flex-1"><span className="sr-only">Search requests</span><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input bg-surface! pl-10!" placeholder="Search name, register number, event or course code" value={q} onChange={e => setQ(e.target.value)} /></label>
          <select aria-label="Filter by track" className="input w-auto! bg-surface!" value={track} onChange={e => setTrack(e.target.value)}><option value="">All tracks</option>{[...new Set([...meta.data.tracks, ...all.map(r => r.track)])].map(t => <option key={t}>{t}</option>)}</select>
        </div>
        <div className="mt-5 grid items-start gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map(s => {
            const found = list.filter(r => r.status === s)
            // Ten students for one event are one card, because one plan answers all of them.
            const rows = s === 'requested' ? found.filter((r, i) => !found.slice(0, i).some(x => together(x, r))) : found
            return (
              <div key={s} className="rounded-[18px] bg-tint-sand p-3">
                <h3 className="px-1 pt-1 pb-2.5 text-sm">{meta.data.statuses[s]} · {found.length}</h3>
                {rows.map(r => {
                  const group = s === 'requested' ? found.filter(x => together(x, r)) : [r]
                  return (
                  <button key={r.id} onClick={() => setOpenId(r.id)} className="mb-2.5 block w-full rounded-[14px] bg-surface p-3.5 text-left text-[13px] transition-transform hover:-translate-y-0.5">
                    <strong className="block text-sm break-words">{r.event}</strong>
                    {group.length > 1 ? <span className="block"><b className="text-link">{group.length} students</b>: {group.slice(0, 3).map(x => x.student_name).join(', ')}{group.length > 3 && ` and ${group.length - 3} more`}</span> : <span className="block">{r.student_name} · {r.usn}</span>}
                    {s === 'requested' && group.length === 1 && <span className="mt-1.5 block"><TeamMark r={r} /></span>}
                    {group.filter(doubtful).length > 0 && group.length > 1 && <span className="badge submitted mt-1.5 whitespace-normal!">{group.filter(doubtful).length} not on a festing team</span>}
                    <span className="mt-1 block text-muted">{fmtRange(r.date_from, r.date_to)}<br />{r.courses.map(c => c.name).join(', ')} · {r.hours_logged} of {r.hours_required} h</span>
                    {s === 'requested' && r.waiting_for.length > 0 && <span className="badge mt-1.5 whitespace-normal!">{r.status_label}</span>}
                    {r.oe_change && <span className="badge mt-1.5 whitespace-normal!">Changed elective: {r.oe_change.from_name} → {r.oe_change.to_name}</span>}
                    {(s === 'requested' || s === 'planned') && <Deadline date={s === 'requested' ? r.approve_by : r.submit_by} label={s === 'requested' ? 'Approve by' : 'Submits by'} today={meta.data.today} />}
                    <span className="mt-2 block font-semibold text-link">{s === 'requested' && !r.waiting_for.length ? 'Approve and give activities →' : s === 'submitted' ? 'Check the work →' : 'View details →'}</span>
                  </button>
                  )
                })}
                {rows.length === 0 && <p className="px-1 pb-2 text-[13px] text-muted">Nothing here.</p>}
              </div>
            )
          })}
        </div>
        {closed.length > 0 && (
          <details className="mt-5 rounded-[18px] bg-surface p-4">
            <summary className="cursor-pointer font-semibold">{plural(closed.length, 'declined or withdrawn request')}</summary>
            {closed.map(r => <button key={r.id} onClick={() => setOpenId(r.id)} className="mt-2 flex w-full flex-wrap items-center gap-3 border-t border-line pt-2 text-left text-sm"><b>{r.event}</b>{r.student_name}<Badge r={r} /></button>)}
          </details>
        )}
      </div></section>
      <section className="sec bg-surface" id="calendar"><div className="wrap">
        <Head kicker="Planning ahead" title="Who is away, and when" />
        <div className="mt-6"><Calendar requests={list} today={meta.data.today} showNames onOpen={r => setOpenId(r.id)} /></div>
      </div></section>
      {open && <Modal title={open.event} onClose={() => setOpenId('')} wide><Decide key={open.id + open.status} r={open} all={all.includes(open) ? all : requests.data} onOpen={setOpenId} /><Lessons key={open.id} r={open} /><RequestDetail r={open} outcomes={meta.data.outcomes} /></Modal>}
    </>
  )
}
