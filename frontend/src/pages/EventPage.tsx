import { CalendarDays, Clock, MapPin, Users } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Approval } from '../components/Approval'
import { Avatar } from '../components/Avatar'
import { Failed, Head, Loading, Stats } from '../components/common'
import { Poster } from '../components/EventCard'
import { EventNotice } from '../components/EventNotice'
import { Big } from '../components/Motion'
import { Organise, PeopleList } from '../components/Organise'
import { SignUp } from '../components/SignUp'
import { ForumEventTabs } from '../components/TopTabs'
import { useEvent, useMe, useMeta } from '../lib/api'
import { audienceText, hoursOf, placesLeft } from '../lib/campus'
import { fmtDate, fmtRange, plural } from '../lib/utils'

const Fact = ({ icon: Icon, children }: { icon: typeof Clock; children: ReactNode }) => <li className="flex items-start gap-3"><Icon size={20} className="mt-0.5 flex-none text-link" aria-hidden /><span className="min-w-0 break-words">{children}</span></li>

/** One event. Students sign up here, organisers run it here and teachers see who from their class is going. */
export default function EventPage() {
  const { id = '' } = useParams()
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const event = useEvent(id)
  if (event.isError) return <Failed error={event.error} retry={event.refetch} />
  if (!me || !meta || !event.data) return <Loading />
  const e = event.data, student = me.role === 'student'
  return (
    <>
      {me.role === 'forum' && e.manage && <div className="wrap pt-6"><ForumEventTabs on={id} /></div>}
      <header className="wrap grid items-center gap-8 pt-8 pb-12 lg:grid-cols-[1.25fr_1fr]">
        <div className="min-w-0">
          {e.logo && <div className="mb-3"><Avatar user={{ id: e.forum_id!, name: e.organiser, photo: e.logo }} size={64} /></div>}
          <div className="kicker">{e.kind} · {e.forum_id ? <Link className="underline-offset-4 hover:underline" to={`/forums/${e.forum_id}`}>{e.organiser}</Link> : e.organiser}</div>
          <Big text={e.title} max="clamp(34px, 5.6vw, 70px)" />
          {e.status === 'cancelled' && <p className="note r mt-4 max-w-xl"><b>Cancelled.</b> {e.cancelled_why}</p>}
          <ul className="mt-6 grid gap-2.5 text-[17px]">
            <Fact icon={CalendarDays}>{fmtRange(e.date_from, e.date_to)}</Fact>
            {e.time_from && <Fact icon={Clock}>{hoursOf(e)}</Fact>}
            <Fact icon={MapPin}>{e.venue}{e.map_link && <> · <a className="font-semibold underline" href={e.map_link} target="_blank" rel="noreferrer">Open the map</a></>}</Fact>
            <Fact icon={Users}>For {audienceText(e.audience)}</Fact>
          </ul>
        </div>
        <Poster e={e} bare className={`aspect-[4/3] w-full rounded-[22px] ${e.poster ? '' : 'max-lg:hidden'}`} />
      </header>
      <section className="sec bg-surface"><div className="wrap grid items-start gap-8 lg:grid-cols-[1.35fr_1fr]">
        <div className="order-2 min-w-0 lg:order-1">
          <h2 className="text-3xl!">About</h2>
          <p className="mt-3 max-w-[640px] break-words whitespace-pre-line">{e.about}</p>
          {e.updates.length > 0 && (
            <>
              <h3 className="mt-8 text-xl">From the organiser</h3>
              <ul className="mt-2 grid gap-2.5">{[...e.updates].reverse().map(u => <li key={u.at} className="note"><span className="block text-[13px] text-muted">{fmtDate(u.at)}{u.to === 'volunteers' && ' · for volunteers'}</span>{u.text}</li>)}</ul>
            </>
          )}
          {!student && e.jobs.length > 0 && (
            <>
              <h3 className="mt-8 text-xl">Volunteers</h3>
              <ul className="mt-3 grid gap-3.5">{e.jobs.map(j => (
                <li key={j.name}>
                  <div className="flex justify-between gap-3 text-sm"><b className="break-words">{j.name}</b><span className="whitespace-nowrap">{j.taken} of {j.need}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-green transition-[width] duration-500" style={{ width: `${Math.min(100, j.taken / j.need * 100)}%` }} /></div>
                </li>
              ))}</ul>
              {e.hours > 0 && <p className="mt-3 text-sm text-muted">Each volunteer earns {plural(e.hours, 'hour')}.</p>}
            </>
          )}
        </div>
        <div className="order-1 min-w-0 lg:sticky lg:top-24 lg:order-2">
          {student ? <SignUp e={e} meta={meta} /> : e.status === 'waiting' ? <Approval e={e} forum={me.role === 'forum'} /> : e.manage ? <><Organise e={e} today={meta.today} />{me.role === 'admin' && <EventNotice e={e} />}</> : (
            <div className="rounded-[22px] bg-sun p-7">
              {e.my_class === null
                ? <><span className="num-display text-7xl leading-none!">{e.take_part + e.volunteers}</span><h3>students signed up</h3></>
                : <><span className="num-display text-7xl leading-none!">{e.my_class}</span><h3>{e.my_class === 1 ? 'student' : 'students'} on your list</h3><p className="mt-1 text-sm">Out of {e.take_part + e.volunteers} who signed up from all classes.</p></>}
              {e.fix && e.status === 'open' && e.date_to >= meta.today && <Link className="btn sm navy mt-4" to={`/events/${id}/edit`}>Correct this event</Link>}
            </div>
          )}
        </div>
      </div></section>
      {e.people && e.status !== 'waiting' && (
        <section className="sec"><div className="wrap">
          <Head kicker={me.role === 'faculty' ? 'For faculty' : 'Sign-ups'} title="Who is going" sub={me.role === 'faculty' ? 'You see the students of your own class. The faculty coordinator of the forum sees everyone.' : undefined} />
          {e.manage && <Stats items={[['Taking part', e.take_part], ['Volunteers', e.volunteers], ['Volunteers still wanted', placesLeft(e)], ['Came', e.came]]} />}
          <PeopleList e={e} people={e.people} me={me} today={meta.today} />
        </div></section>
      )}
    </>
  )
}
