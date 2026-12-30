import { ArrowUpRight, ChevronDown, Search } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useMeta, usePlans, type PlanBoard as Board, type PlanRow, type Status, type User } from '../lib/api'
import { useChosenClass } from '../lib/chosen'
import { fmtRange, fmtShort, plural } from '../lib/utils'
import { Avatar } from './Avatar'
import { Badge, Failed, Head, Loading, Stats } from './common'
import { ForumMark } from './ForumMark'
import { Tabs, type Tab } from './Layout'
import { ClassSwitch } from './TopTabs'

const names = ['faculty', 'student', 'forum'] as const
type View = typeof names[number]
export const isView = (v: string | null): v is View => names.includes(v as View)

const staffTabs: Tab[] = [['/plans?by=faculty', 'By faculty'], ['/plans?by=student', 'By student'], ['/plans?by=forum', 'By forum']]
const forumTabs: Tab[] = [['/plans?by=forum', 'By event'], ['/plans?by=student', 'By student']]
const studentTabs: Tab[] = [['/absence', 'Plan my absence'], ['/plans', 'My plans'], ['/plans?by=faculty', 'By faculty'], ['/plans?by=forum', 'By forum']]
/** The parts of a student's plans. `on` is the address of the open one. */
export const PlanTabs = ({ on }: { on: string }) => <nav className="mb-7" aria-label="Plans"><Tabs items={studentTabs} on={on} /></nav>

const stages: [Status, string][] = [['requested', 'waiting'], ['planned', 'doing the work'], ['submitted', 'to check'], ['approved', 'completed'], ['declined', 'declined']]
const by = <T,>(rows: T[], key: (r: T) => string) => { const found = new Map<string, T[]>(); for (const r of rows) found.set(key(r), [...(found.get(key(r)) ?? []), r]); return [...found.values()] }
const many = (n: number, one: string, more: string) => `${n} ${n === 1 ? one : more}`
const people = (rows: PlanRow[]) => new Set(rows.map(r => r.student_id)).size
const waiting = (rows: PlanRow[]) => rows.filter(r => r.status === 'requested').length

/** One plan, in one line. Its heading above already says whose or what for, so that part is left out here. */
function Line({ p, view, me, today }: { p: PlanRow; view: View; me: User; today: string }) {
  const student = me.role === 'student', staff = me.role === 'faculty' || me.role === 'admin'
  const teachers = p.teachers?.map(t => t.name).join(', '), subjects = p.subjects?.join(', ')
  const what = student || view === 'student' ? p.event : p.student_name
  const more = view === 'faculty'
    ? [!student && p.event, fmtRange(p.date_from, p.date_to), subjects, p.days && `misses ${plural(p.days, 'day')}`]
    : view === 'student' ? [fmtRange(p.date_from, p.date_to), subjects, teachers] : [student ? fmtRange(p.date_from, p.date_to) : p.section && `Section ${p.section}`, subjects, teachers]
  const late = p.status === 'planned' && !!p.submit_by && p.submit_by < today
  const to = student ? ['planned', 'submitted', 'approved'].includes(p.status) ? `/library?subject=${encodeURIComponent(p.code!)}&plan=${encodeURIComponent(p.id)}` : '/plans' : staff && p.open ? `/faculty?open=${encodeURIComponent(p.id)}` : ''
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3 text-sm">
      <span className="min-w-0 flex-1 basis-56">
        {staff && what === p.student_name ? <Link className="font-bold underline-offset-4 hover:underline" to={`/passport/${p.student_id}`}>{what}</Link> : <b>{what}</b>}
        <span className="block text-muted">{more.filter(Boolean).join(' · ')}{p.status === 'planned' && p.submit_by && <span className={late ? 'font-semibold text-late' : ''}>{` · submits by ${fmtShort(p.submit_by)}${late ? ', late' : ''}`}</span>}</span>
      </span>
      <Badge r={p} />
      {to && <Link className="btn sm ghost" to={to} aria-label={`${student ? 'Open' : p.status === 'requested' ? 'Decide on' : 'Open'} ${p.event}${student ? '' : ` for ${p.student_name}`}`}>{!student && p.status === 'requested' ? 'Decide' : !student && p.status === 'submitted' ? 'Check' : 'Open'}</Link>}
    </li>
  )
}

/** One faculty member, student or forum. It folds open to show the plans. */
function Fold({ mark, title, sub, rows, open: first, children }: { mark: ReactNode; title: string; sub: string; rows: PlanRow[]; open: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(first)
  return (
    <section className="rounded-[18px] bg-surface shadow-[0_8px_26px_rgba(18,28,59,.05)]">
      <button className="flex w-full items-center gap-4 p-4 text-left sm:px-5" aria-expanded={open} onClick={() => setOpen(!open)}>
        {mark}
        <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
          <span className="min-w-0 flex-1 basis-44"><b className="block font-display text-[17px] leading-tight font-extrabold text-head">{title}</b><span className="text-sm text-muted">{sub}</span></span>
          <span className="flex flex-wrap gap-1.5 empty:hidden">{stages.map(([s, label]) => { const n = rows.filter(r => r.status === s).length; return n > 0 && <span key={s} className={`badge ${s}`}>{n} {label}</span> })}</span>
        </span>
        <ChevronDown size={20} aria-hidden className={`flex-none transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <div className="px-4 pb-3 sm:px-5">{children}</div>}
    </section>
  )
}

type Group = { id: string; mark: ReactNode; title: string; sub: string; rows: PlanRow[]; body: ReactNode; first?: boolean; events?: number }

function groups(view: View, board: Board, rows: PlanRow[], me: User, today: string, past: boolean, q: string): Group[] {
  const line = (p: PlanRow) => <Line key={p.id} p={p} view={view} me={me} today={today} />
  if (view === 'faculty') {
    const teachers = new Map(rows.flatMap(r => (r.teachers ?? []).map(t => [t.id, t.name] as const)))
    return [...teachers].map(([id, name]) => {
      const own = rows.filter(r => r.teachers!.some(t => t.id === id)), mine = id === me.id
      return {
        id, rows: own, title: mine ? `${name} (you)` : name, first: mine, mark: <Avatar user={{ id, name }} size={40} />,
        sub: [me.role !== 'student' && many(people(own), 'student', 'students'), [...new Set(own.flatMap(r => r.subjects ?? []))].join(', ')].filter(Boolean).join(' · '), body: <ul>{own.map(line)}</ul>,
      }
    }).sort((a, b) => Number(!!b.first) - Number(!!a.first) || waiting(b.rows) - waiting(a.rows) || a.title.localeCompare(b.title))
  }
  if (view === 'student') return by(rows, r => r.student_id).map(own => {
    const trips = by(own, r => r.event_id || r.event + r.date_from)
    return {
      id: own[0].student_id, rows: own, title: own[0].student_name, mark: <Avatar user={{ id: own[0].student_id, name: own[0].student_name }} size={40} />,
      sub: [own[0].section && `Section ${own[0].section}`, own[0].usn, trips.length === 1 ? own[0].event : plural(trips.length, 'event')].filter(Boolean).join(' · '), body: <ul>{own.map(line)}</ul>,
    }
  }).sort((a, b) => a.title.localeCompare(b.title))

  // By forum: each of its events, with who is going. An event nobody planned for yet is shown too, so the gaps can be seen.
  const list = board.forums.map((f): Group => {
    const own = rows.filter(r => r.forum_ids.includes(f.id)), dates = new Map(by(own, r => r.event_id || r.event).map(x => [x[0].event_id || x[0].event, x]))
    const coming = past ? [] : f.events.filter(e => !q || dates.has(e.id) || `${e.title} ${f.name}`.toLowerCase().includes(q))
    const events = [
      ...coming.map(e => ({ ...e, going: dates.get(e.id) ?? [] })),
      ...[...dates].filter(([id]) => !coming.some(e => e.id === id)).map(([id, x]) => ({ id, title: x[0].event, date_from: x[0].date_from, date_to: x[0].date_to, venue: '', link: '', going: x })),
    ].sort((a, b) => a.date_from.localeCompare(b.date_from))
    return {
      id: f.id, rows: own, title: f.name, mark: <ForumMark f={f} />, sub: `${plural(events.length, 'event')} · ${me.role === 'student' ? own.length ? 'you are going' : 'no plans yet' : own.length ? `${plural(people(own), 'student')} with a plan` : 'nobody has a plan yet'}`,
      body: events.map(e => (
        <div key={e.id} className="border-t border-line pt-3 pb-2">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            {e.link ? <Link to={e.link} className="inline-flex items-center gap-1 font-bold text-head underline-offset-4 hover:underline">{e.title}<ArrowUpRight size={15} aria-hidden /></Link> : <b className="text-head">{e.title}</b>}
            <span className="text-[13px] text-muted">{[fmtRange(e.date_from, e.date_to), e.venue].filter(Boolean).join(' · ')}</span>
          </div>
          {e.going.length ? <ul className="mt-2">{e.going.map(line)}</ul> : <p className="mt-1 pb-1 text-[13px] text-muted">{me.role === 'student' ? <>Going? <Link className="font-semibold underline" to={`/absence?event=${encodeURIComponent(e.id)}`}>Plan my absence</Link></> : 'Nobody has a plan for missed classes yet.'}</p>}
        </div>
      )),
      events: events.length,
    }
  }).filter(g => g.events).sort((a, b) => b.rows.length - a.rows.length || a.title.localeCompare(b.title))
  const rest = rows.filter(r => !r.forum_ids.length)
  if (rest.length) list.push({
    id: 'none', rows: rest, title: 'Not from a campus forum', mark: <span aria-hidden className="grid size-10 flex-none place-items-center rounded-xl bg-paper font-bold">…</span>, sub: 'Matches, other colleges and the rest', events: 1,
    body: <ul>{rest.map(p => <Line key={p.id} p={p} view={me.role === 'student' ? 'forum' : 'faculty'} me={me} today={today} />)}</ul>,
  })
  return list
}

/** What the search box looks through. A student sees only their own plans, and a forum only its own events. */
const finds: Record<View, [staff: string, student: string, forum: string]> = {
  faculty: ['Search faculty, student, subject or event', 'Search faculty, subject or event', ''],
  student: ['Search student, register number, subject or event', '', 'Search student or event'],
  forum: ['Search forum, event or student', 'Search forum or event', 'Search event or student'],
}
const MANY = 30

/** Everyone's plans for missed classes: teacher by teacher, student by student and forum by forum. */
export function PlanBoard({ me, by: view }: { me: User; by: View }) {
  const board = usePlans(), { data: meta } = useMeta(), chosen = useChosenClass()
  const [past, setPast] = useState(false)
  const [q, setQ] = useState('')
  const [stage, setStage] = useState('')
  const [max, setMax] = useState(MANY)
  if (board.isError) return <Failed error={board.error} retry={board.refetch} />
  if (!board.data || !meta) return <Loading />
  const plans = chosen.only(board.data.plans), { forums } = board.data, student = me.role === 'student', forum = me.role === 'forum'
  const needle = q.trim().toLowerCase(), forumName = new Map(forums.map(f => [f.id, f.name]))
  const inTime = plans.filter(p => past ? p.date_to < meta.today : p.date_to >= meta.today)
  const shown = inTime.filter(p => (!stage || p.status === stage) && [p.student_name, p.usn, p.event, p.section, ...(p.subjects ?? []), ...(p.teachers ?? []).map(t => t.name), ...p.forum_ids.map(f => forumName.get(f))].join(' ').toLowerCase().includes(needle))
  const list = groups(view, board.data, shown, me, meta.today, past || !!stage, needle)
  const count = (...s: Status[]) => inTime.filter(p => s.includes(p.status)).length
  const quiet = view === 'forum' && !past && !stage && !needle ? forums.length - list.filter(g => g.id !== 'none').length : 0
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      {student ? <PlanTabs on={`/plans?by=${view}`} /> : <>{!forum && <ClassSwitch />}<nav className="mb-7" aria-label="Plans"><Tabs items={forum ? forumTabs : staffTabs} on={`/plans?by=${view}`} /></nav></>}
      <Head kicker={student ? 'My plans' : chosen.one?.name ?? 'Plans'} title={student ? view === 'faculty' ? 'What each teacher said' : 'The forums I go with' : forum ? 'Students coming to our events' : 'Who is away, and for what'}
        sub={student ? view === 'faculty' ? 'Your plans for missed classes, teacher by teacher.' : 'What is coming up in each forum, and your plans for it.' : forum ? 'Who will miss classes for your events, and whether their teachers have agreed.'
          : me.role === 'faculty' ? 'The plans for your subjects, and every plan of the class you are class teacher of.' : 'Every plan for missed classes: by faculty, by student and by forum.'} />
      {!student && <Stats items={forum
        ? [['Students with a plan', people(inTime)], ['Classes settled', count('planned')], ['Waiting for a teacher', count('requested')], ['Events coming up', forums.reduce((n, f) => n + f.events.length, 0)]]
        : [['Students with a plan', people(inTime)], ['Waiting for approval', count('requested')], ['Doing the work', count('planned')], ['To check', count('submitted')]]} />}
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        <div className="flex gap-2" role="group" aria-label="When">
          {([[false, 'Coming up'], [true, 'Past six months']] as const).map(([v, label]) => <button key={label} className={`chip ${past === v ? 'on' : 'bg-surface'}`} aria-pressed={past === v} onClick={() => { setPast(v); setMax(MANY) }}>{label} · {plans.filter(p => (p.date_to < meta.today) === v).length}</button>)}
        </div>
        <label className="relative min-w-60 flex-1"><span className="sr-only">Search</span><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input bg-surface! pl-10!" placeholder={finds[view][student ? 1 : forum ? 2 : 0]} value={q} onChange={e => { setQ(e.target.value); setMax(MANY) }} /></label>
        {!forum && <select className="input w-auto! bg-surface!" aria-label="Stage" value={stage} onChange={e => setStage(e.target.value)}><option value="">Every stage</option>{stages.map(([s]) => <option key={s} value={s}>{meta.statuses[s]}</option>)}</select>}
      </div>
      <div className="mt-4 grid gap-3">
        {list.slice(0, max).map(g => <Fold key={`${view}${past}${needle ? 'found' : ''}${g.id}`} mark={g.mark} title={g.title} sub={g.sub} rows={g.rows} open={!!g.first || list.length <= 2 || !!needle && list.length <= 6}>{g.body}</Fold>)}
        {list.length > max && <button className="btn sm ghost justify-self-start" onClick={() => setMax(max + MANY)}>Show more ({list.length - max} left)</button>}
        {!list.length && <p className="note max-w-xl">{needle || stage ? 'Nothing matches.' : view === 'forum' ? 'No forum events here yet.' : 'No plans here yet.'}</p>}
        {quiet > 0 && <p className="text-sm text-muted">{many(quiet, 'forum has', 'forums have')} nothing planned right now.</p>}
      </div>
    </div></section>
  )
}
