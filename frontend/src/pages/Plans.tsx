import { CalendarCheck, Check, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Badge, Failed, Head, Loading, Modal, RequestDetail } from '../components/common'
import { PlanBoard, PlanTabs, isView } from '../components/PlanBoard'
import { Timetable } from '../components/Timetable'
import { useAct, useMe, useMeta, useRequests, type Req } from '../lib/api'
import { whenOf } from '../lib/campus'
import { fmtShort } from '../lib/utils'

const LIVE = ['requested', 'planned', 'submitted', 'approved']

/** One event with all its subjects, and the four dates that matter. */
function Trip({ list, today, open }: { list: Req[]; today: string; open: (id: string) => void }) {
  const act = useAct()
  const r = list[0], live = list.filter(x => LIVE.includes(x.status))
  const approved = live.length > 0 && live.every(x => x.status !== 'requested')
  const submitted = live.length > 0 && live.every(x => ['submitted', 'approved'].includes(x.status))
  const over = r.date_to < today
  const due = live.map(x => x.submit_by).sort()[0] ?? r.submit_by
  const steps: [string, string, boolean, boolean][] = [
    ['Sent', '', true, false],
    ['Teachers approve', `by ${fmtShort(r.approve_by)}`, approved, !approved && r.approve_by < today],
    ['Submit the work', `by ${fmtShort(due)}`, submitted, approved && !submitted && due < today],
    ['Go', fmtShort(r.date_from), over && submitted, false],
  ]
  return (
    <article className="card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-2xl break-words">{r.event}</h3>
          <p className="mt-1 text-sm text-muted">{whenOf(r)}{r.host && ` · ${r.host}`}</p>
          {r.event_id && <p className="mt-1 flex items-center gap-1.5 text-[13px] font-semibold text-good"><CalendarCheck size={15} aria-hidden /> On the events calendar</p>}
        </div>
        {live.length > 0 && !over && <span className={`rounded-full px-4 py-2 text-sm font-bold ${submitted ? 'bg-green text-white' : 'bg-sun'}`}>{submitted ? 'Ready to go' : approved ? 'Finish your activities' : live.some(x => x.waiting_for.length && x.status === 'requested') ? 'Proof is being verified' : 'Waiting for your teacher'}</span>}
      </div>
      {live.length > 0 && (
        <ol className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {steps.map(([title, when, done, late]) => (
            <li key={title} className={`border-t-4 pt-2 text-sm ${done ? 'border-green' : late ? 'border-coral' : 'border-line'}`}>
              <b className="flex items-center gap-1">{done && <Check size={15} className="text-good" aria-label="Done:" />}{title}</b><span className={late ? 'font-semibold text-late' : 'text-muted'}>{when}{late && ', late'}</span>
            </li>
          ))}
        </ol>
      )}
      <ul className="mt-5">
        {list.map(x => (
          <li key={x.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 text-sm">
            <span className="min-w-0 flex-1 basis-52"><b>{x.courses.map(c => c.name).join(', ')}</b><br /><span className="text-muted">{x.courses[0].faculty_name} · misses {x.courses[0].days.map(fmtShort).join(', ')}</span>
              {x.returned && <span className="note r mt-2 block">{x.returned}</span>}</span>
            <Badge r={x} />
            {['planned', 'submitted', 'approved'].includes(x.status)
              ? <Link className={`btn sm ${x.status === 'planned' ? '' : 'ghost'}`} to={`/library?subject=${encodeURIComponent(x.courses[0].code)}&plan=${encodeURIComponent(x.id)}`}>{x.status === 'planned' ? 'Do the activities' : 'Open the book'}</Link>
              : <button className="btn sm ghost" onClick={() => open(x.id)}>Details</button>}
          </li>
        ))}
      </ul>
      {!over && live.some(x => ['requested', 'planned'].includes(x.status)) && (
        <button className="mt-2 text-[13px] font-semibold underline" disabled={act.isPending} onClick={() => confirm('Not going? This cancels the request with every teacher you have not submitted work to.') && act.mutate({ path: `/requests/${live.find(x => ['requested', 'planned'].includes(x.status))!.id}/withdraw`, done: 'Your teachers have been told' })}>I am not going</button>
      )}
    </article>
  )
}

/** A student's own plans. Staff and forums see everyone's plans here: by faculty, by student and by forum. */
export default function Plans() {
  const { data: me } = useMe()
  const [params] = useSearchParams()
  const by = params.get('by')
  if (!me) return null
  if (me.role === 'forum') return <PlanBoard me={me} by={by === 'student' ? by : 'forum'} />
  if (me.role !== 'student') return <PlanBoard me={me} by={isView(by) ? by : 'faculty'} />
  return isView(by) && by !== 'student' ? <PlanBoard me={me} by={by} /> : <MyPlans />
}

function MyPlans() {
  const meta = useMeta(), requests = useRequests()
  const [openId, setOpenId] = useState('')
  if (meta.isError || requests.isError) return <Failed error={(meta.error ?? requests.error)!} retry={() => { meta.refetch(); requests.refetch() }} />
  if (!meta.data || !requests.data) return <Loading />
  const today = meta.data.today
  const groups: Record<string, Req[]> = {}
  for (const r of requests.data) (groups[r.trip] ??= []).push(r)
  const trips = Object.values(groups)
  const now = (list: Req[]) => list.some(r => LIVE.includes(r.status)) && (list[0].date_to >= today || list.some(r => ['requested', 'planned', 'submitted'].includes(r.status)))
  const coming = trips.filter(now).sort((a, b) => a[0].date_from.localeCompare(b[0].date_from)), past = trips.filter(t => !now(t))
  const open = requests.data.find(r => r.id === openId)
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <PlanTabs on="/plans" />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Head kicker="My plans" title="Where I am going" sub="Every event you asked to go to, and what each teacher said." />
        <div className="flex flex-wrap gap-2.5"><Link className="btn ghost" to="/absence?own=1">Upload an event that is not on the calendar</Link><Link className="btn" to="/absence"><Plus size={17} /> Plan my absence</Link></div>
      </div>
      <div className="mt-6 grid gap-5">
        {coming.map(t => <Trip key={t[0].trip} list={t} today={today} open={setOpenId} />)}
        {!coming.length && <p className="note max-w-xl">Nothing planned yet. Going for a match or a fest? Choose <b>Plan my absence</b>.</p>}
      </div>
      <details className="card mt-6"><summary className="cursor-pointer font-semibold">My class timetable</summary><Timetable /></details>
      {past.length > 0 && (
        <details className="mt-6"><summary className="cursor-pointer font-semibold">Finished and cancelled ({past.length})</summary>
          <div className="mt-4 grid gap-5">{past.map(t => <Trip key={t[0].trip} list={t} today={today} open={setOpenId} />)}</div>
        </details>
      )}
      {open && <Modal title={open.event} onClose={() => setOpenId('')} wide><RequestDetail r={open} outcomes={meta.data.outcomes} /></Modal>}
    </div></section>
  )
}
