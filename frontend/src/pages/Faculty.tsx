import { Search } from 'lucide-react'
import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Calendar from '../components/Calendar'
import { Badge, Failed, Field, Head, Loading, Modal, RequestDetail, Stats } from '../components/common'
import { Arrive } from '../components/Motion'
import { useAct, useMe, useMeta, useRequests, type Req } from '../lib/api'
import { fmtRange, fmtShort, plural } from '../lib/utils'

const COLUMNS = ['requested', 'planned', 'submitted', 'approved'] as const

const Deadline = ({ date, label, today }: { date: string; label: string; today: string }) => <span className={`mt-1 block font-semibold ${date < today ? 'text-[#a1351b]' : ''}`}>{label} {fmtShort(date)}{date < today && ', late'}</span>

/** The decision form for the stage this request is at. */
function Decide({ r }: { r: Req }) {
  const act = useAct()
  const [text, setText] = useState('')
  const [due, setDue] = useState(r.submit_by)
  const [declining, setDeclining] = useState(false)
  const go = (path: string, body: object, done: string) =>
    act.mutate({ path: `/requests/${r.id}/${path}`, body, done }, { onSuccess: () => { setText(''); setDeclining(false) } })
  const empty = !text.trim() || act.isPending

  if (r.status === 'requested') return (
    <div className="mb-5 grid gap-3 rounded-2xl bg-paper p-5">
      <Field label={declining ? 'Why are you declining?' : `Activities for ${r.courses.map(c => c.name).join(', ')}, one on each line`}><textarea className="input" rows={4} maxLength={4000} value={text} onChange={e => setText(e.target.value)} placeholder={declining ? '' : 'Read chapter 4\nSolve the CA-2 problem set\nWrite a one-page summary'} /></Field>
      {!declining && <div className="max-w-60"><Field label="Student submits by (2 days before)"><input className="input" type="date" required value={due} onChange={e => setDue(e.target.value)} /></Field></div>}
      <div className="flex flex-wrap gap-2">
        {declining
          ? <button className="btn sm" disabled={empty} onClick={() => go('decline', { reason: text }, 'Request declined')}>Decline</button>
          : <button className="btn sm" disabled={empty || !due} onClick={() => go('plan', { plan: text, due }, 'Approved. The student has the activities.')}>Approve and send</button>}
        <button className="btn sm ghost" onClick={() => setDeclining(!declining)}>{declining ? 'Back' : 'Decline instead'}</button>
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
  const [from] = useSearchParams()
  const [openId, setOpenId] = useState(from.get('open') ?? '')
  const [q, setQ] = useState(from.get('q') ?? '')
  const [track, setTrack] = useState(from.get('track') ?? '')
  if (meta.isError || requests.isError) return <Failed error={(meta.error ?? requests.error)!} retry={() => { meta.refetch(); requests.refetch() }} />
  if (!me || !meta.data || !requests.data) return <Loading />
  const all = requests.data
  const needle = q.trim().toLowerCase()
  const list = all.filter(r => (!track || r.track === track) && (!needle || `${r.student_name} ${r.usn} ${r.event} ${r.id} ${r.courses.map(c => c.code).join(' ')}`.toLowerCase().includes(needle)))
  const count = (s: string) => all.filter(r => r.status === s).length
  const open = all.find(r => r.id === openId)
  const closed = list.filter(r => r.status === 'declined' || r.status === 'withdrawn')
  return (
    <>
      <Arrive />
      <section className="pt-9 pb-16"><div className="wrap">
        <Head kicker="Faculty" title={me.role === 'admin' ? 'All requests' : 'The faculty desk'} sub="Approve a week before the event and give the activities. The student submits 2 days before. Then check the work." />
        <Stats items={[['To approve', count('requested')], ['To check', count('submitted')], ['Students working', count('planned')], ['Completed', count('approved')]]} />
        <div className="mt-6 flex flex-wrap gap-3">
          <label className="relative min-w-60 flex-1"><span className="sr-only">Search requests</span><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input bg-white! pl-10!" placeholder="Search name, register number, event or course code" value={q} onChange={e => setQ(e.target.value)} /></label>
          <select aria-label="Filter by track" className="input w-auto! bg-white!" value={track} onChange={e => setTrack(e.target.value)}><option value="">All tracks</option>{meta.data.tracks.map(t => <option key={t}>{t}</option>)}</select>
        </div>
        <div className="mt-5 grid items-start gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map(s => {
            const rows = list.filter(r => r.status === s)
            return (
              <div key={s} className="rounded-[18px] bg-[#ebe8df] p-3">
                <h3 className="px-1 pt-1 pb-2.5 text-sm">{meta.data.statuses[s]} · {rows.length}</h3>
                {rows.map(r => (
                  <button key={r.id} onClick={() => setOpenId(r.id)} className="mb-2.5 block w-full rounded-[14px] bg-white p-3.5 text-left text-[13px] transition-transform hover:-translate-y-0.5">
                    <strong className="block text-sm break-words">{r.event}</strong>
                    <span className="block">{r.student_name} · {r.usn}</span>
                    <span className="mt-1 block text-muted">{fmtRange(r.date_from, r.date_to)}<br />{r.courses.map(c => c.name).join(', ')} · {r.hours_logged} of {r.hours_required} h</span>
                    {(s === 'requested' || s === 'planned') && <Deadline date={s === 'requested' ? r.approve_by : r.submit_by} label={s === 'requested' ? 'Approve by' : 'Submits by'} today={meta.data.today} />}
                    <span className="mt-2 block font-semibold text-blue">{s === 'requested' ? 'Approve and give activities →' : s === 'submitted' ? 'Check the work →' : 'View details →'}</span>
                  </button>
                ))}
                {rows.length === 0 && <p className="px-1 pb-2 text-[13px] text-muted">Nothing here.</p>}
              </div>
            )
          })}
        </div>
        {closed.length > 0 && (
          <details className="mt-5 rounded-[18px] bg-white p-4">
            <summary className="cursor-pointer font-semibold">{plural(closed.length, 'declined or withdrawn request')}</summary>
            {closed.map(r => <button key={r.id} onClick={() => setOpenId(r.id)} className="mt-2 flex w-full flex-wrap items-center gap-3 border-t border-line pt-2 text-left text-sm"><b>{r.event}</b>{r.student_name}<Badge r={r} /></button>)}
          </details>
        )}
      </div></section>
      <section className="sec bg-white" id="calendar"><div className="wrap">
        <Head kicker="Planning ahead" title="Who is away, and when" />
        <div className="mt-6"><Calendar requests={list} today={meta.data.today} showNames onOpen={r => setOpenId(r.id)} /></div>
      </div></section>
      {open && <Modal title={open.event} onClose={() => setOpenId('')} wide><Decide key={open.id + open.status} r={open} /><RequestDetail r={open} outcomes={meta.data.outcomes} /></Modal>}
    </>
  )
}
