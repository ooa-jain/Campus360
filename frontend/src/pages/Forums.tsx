import { CalendarDays, CircleCheck, Clock, ExternalLink, Mail, Users } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AskForums } from '../components/AskForums'
import { Avatar } from '../components/Avatar'
import { EventCard } from '../components/EventCard'
import { Failed, Head, Loading } from '../components/common'
import { Big } from '../components/Motion'
import { useAct, useEvents, useForum, useForums, useMe, useMeta, type Forum, type User } from '../lib/api'
import { tone } from '../lib/campus'
import { fmtRange, plural } from '../lib/utils'

/** What a student needs to know about their own place in a forum. */
function Mine({ f, teacher }: { f: Forum; teacher: string }) {
  if (f.mine?.status === 'active') return <span className="badge approved w-fit whitespace-normal!"><CircleCheck size={13} className="flex-none" aria-hidden />You are in this forum · {f.mine.role}</span>
  if (f.mine?.status === 'requested') return <span className="badge requested w-fit whitespace-normal!"><Clock size={13} className="flex-none" aria-hidden />Waiting for {teacher}</span>
  if (f.mine?.status === 'declined') return <span className="badge submitted w-fit whitespace-normal!">Declined{f.mine.reason && `: ${f.mine.reason}`}</span>
  return null
}

function Card({ f, me }: { f: Forum; me: User }) {
  return (
    <Link to={`/forums/${f.id}`} className="card group flex flex-col overflow-hidden p-0! transition-transform hover:-translate-y-1">
      <div className="flex min-h-34 items-end justify-between gap-3 p-5" style={tone(f.color)}>
        <Big as="h3" text={f.name} max="28px" />
        {f.photo && <Avatar user={f} size={52} />}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5 text-sm">
        {f.tagline && <p className="text-base">{f.tagline}</p>}
        <ul className="grid gap-1">{f.leaders.slice(0, 3).map(l => <li key={l.name + l.role}><b>{l.name}</b> <span className="text-muted">{l.role}</span></li>)}</ul>
        <p className="mt-auto flex flex-wrap gap-x-4 gap-y-1 pt-1 text-muted"><span className="flex items-center gap-1.5"><Users size={15} aria-hidden />{plural(f.members, 'member')}</span>{f.events > 0 && <span className="flex items-center gap-1.5"><CalendarDays size={15} aria-hidden />{plural(f.events, 'event')} coming up</span>}</p>
        <Mine f={f} teacher={me.class_teacher_name || 'the academic office'} />
      </div>
    </Link>
  )
}

export default function Forums() {
  const { data: me } = useMe()
  const forums = useForums()
  const [asking, setAsking] = useState(false)
  if (forums.isError) return <Failed error={forums.error} retry={forums.refetch} />
  if (!me || !forums.data) return <Loading />
  const student = me.role === 'student'
  const own = forums.data.filter(f => f.mine?.status === 'active')
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <div className="flex flex-wrap items-end justify-between gap-5">
        <Head kicker="BBA campus" title="Campus forums" sub={student ? own.length ? `You are in ${own.map(f => f.name).join(' and ')}.` : 'Find the forums you belong to, or one you would like to meet.' : 'Every forum, who runs it and what it has coming up.'} />
        {student && forums.data.some(f => f.login) && <button className="btn" onClick={() => setAsking(true)}>I am in a forum</button>}
      </div>
      {forums.data.length
        ? <div className="mt-7 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{forums.data.map(f => <Card key={f.id} f={f} me={me} />)}</div>
        : <p className="note mt-6 max-w-xl">{me.role === 'admin' ? <>No forums yet. Make the first one under <Link className="underline" to="/admin#forums">Admin</Link>.</> : 'No forums have been added yet. The academic office creates them.'}</p>}
      {asking && <AskForums me={me} onClose={() => setAsking(false)} />}
    </div></section>
  )
}

/** One forum: what it does, who runs it and its events. */
export function ForumPage() {
  const { id = '' } = useParams()
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const forum = useForum(id), events = useEvents()
  const act = useAct()
  const [asking, setAsking] = useState(false)
  if (forum.isError) return <Failed error={forum.error} retry={forum.refetch} />
  if (!me || !meta || !forum.data) return <Loading />
  const f = forum.data
  const list = events.data?.filter(e => e.forum_id === id) ?? []
  const next = list.filter(e => e.status === 'open' && e.date_to >= meta.today), past = list.filter(e => e.status === 'open' && e.date_to < meta.today).reverse()
  const team = f.team?.filter(m => m.status === 'active')
  const led = f.coming.filter(e => !next.some(x => x.id === e.id))   // on the college calendar, not posted by the forum itself
  return (
    <>
      <header className="wrap pt-6">
        <div className="flex flex-wrap items-end justify-between gap-6 rounded-[22px] px-7 pt-16 pb-7 sm:px-9" style={tone(f.color)}>
          <div className="min-w-60 flex-1"><p className="text-xs font-bold tracking-[.16em] uppercase">BBA campus forum</p><Big text={f.name} max="clamp(32px, 6vw, 72px)" className="mt-2" />{f.tagline && <p className="mt-3 text-lg">{f.tagline}</p>}</div>
          {f.photo && <Avatar user={f} size={104} />}
        </div>
      </header>
      <section className="py-10"><div className="wrap grid items-start gap-8 lg:grid-cols-[1.3fr_1fr]">
        <div>
          <h2 className="text-3xl!">What we do</h2>
          <p className="mt-3 max-w-[620px] whitespace-pre-line">{f.about || 'This forum has not written about itself yet.'}</p>
          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
            {f.contact && <a className="flex items-center gap-2 font-semibold underline" href={`mailto:${f.contact}`}><Mail size={16} aria-hidden />{f.contact}</a>}
            {f.link && <a className="flex items-center gap-2 font-semibold underline" href={f.link} target="_blank" rel="noreferrer"><ExternalLink size={16} aria-hidden />Page of the forum</a>}
            {f.coordinator_name && <span className="text-muted">Faculty coordinator: <b className="text-ink">{f.coordinator_name}</b></span>}
          </div>
          {me.role === 'student' && (
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Mine f={f} teacher={me.class_teacher_name || 'the academic office'} />
              {f.login && (!f.mine || f.mine.status === 'declined') && <button className="btn" onClick={() => setAsking(true)}>I am in this forum</button>}
              {f.mine && !f.mine.listed && f.mine.status !== 'declined' && <button className="text-[13px] font-semibold underline" disabled={act.isPending} onClick={() => confirm(f.mine!.status === 'active' ? `Leave ${f.name}?` : 'Take back your request?') && act.mutate({ path: `/forums/${f.id}/join`, method: 'DELETE', done: f.mine!.status === 'active' ? `You left ${f.name}` : 'Request taken back' })}>{f.mine.status === 'active' ? 'Leave this forum' : 'Take back my request'}</button>}
            </div>
          )}
        </div>
        <div className="card">
          <h3>In charge</h3>
          {f.leaders.length === 0 && <p className="mt-2 text-sm text-muted">Nobody has been named yet.</p>}
          <ul className="mt-1">{f.leaders.map(l => (
            <li key={l.name + l.role} className="flex items-baseline justify-between gap-4 border-b border-line py-2.5 last:border-0"><span><b>{l.name}</b><span className="block text-[13px] text-muted">{[l.department, l.semester && `Semester ${l.semester}`].filter(Boolean).join(' · ')}</span></span><span className="text-right text-sm font-semibold text-link">{l.role}</span></li>
          ))}</ul>
          <p className="mt-3 text-sm text-muted">{plural(f.members, 'member')} in all</p>
        </div>
      </div></section>
      {(list.length > 0 || led.length > 0) && (
        <section className="sec bg-surface"><div className="wrap">
          <Head kicker={f.name} title={next.length || led.length ? 'Coming up' : 'What it has done'} />
          {(next.length > 0 || !led.length) && <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{(next.length ? next : past).map(e => <EventCard key={e.id} e={e} />)}</div>}
          {led.length > 0 && (
            <ul className="mt-6 max-w-3xl">{led.map(e => (
              <li key={e.id}><Link to={e.link} className="flex flex-wrap items-baseline justify-between gap-x-5 gap-y-1 border-b border-line py-3.5 hover:bg-paper"><b className="text-head">{e.title}</b><span className="text-sm text-muted">{fmtRange(e.date_from, e.date_to)} · on the college calendar</span></Link></li>
            ))}</ul>
          )}
        </div></section>
      )}
      {!!team?.length && me.role !== 'forum' && (
        <section className="sec"><div className="wrap">
          <Head kicker="For faculty" title="The whole team" />
          <div className="card mt-6"><div className="table-wrap"><table className="data min-w-[680px]">
            <thead><tr><th>Name</th><th>Role</th><th>Department</th><th>Semester</th><th>Section</th><th>Class teacher</th></tr></thead>
            <tbody>{team.map(m => <tr key={m.id}><td><b>{m.name}</b>{!m.linked && <span className="badge requested ml-2">No account yet</span>}</td><td>{m.role}</td><td>{m.department}</td><td>{m.semester}</td><td>{m.section}</td><td>{m.class_teacher}</td></tr>)}</tbody>
          </table></div></div>
        </div></section>
      )}
      {asking && <AskForums me={me} onClose={() => setAsking(false)} />}
    </>
  )
}
