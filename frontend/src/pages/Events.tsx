import { CalendarPlus } from 'lucide-react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { MonthView } from '../components/Calendar'
import { Failed, Head, Loading } from '../components/common'
import { EventCard } from '../components/EventCard'
import { EventTabs } from '../components/EventTabs'
import { ForumEventTabs } from '../components/TopTabs'
import { useEvents, useMe, useMeta, type CampusEvent, type Role } from '../lib/api'
import { isGoing, pale, placesLeft } from '../lib/campus'

const subs: Record<Role, string> = {
  student: 'Take part, volunteer, or just see what is on. You are told as soon as something new is for you.',
  faculty: 'What is happening on campus, and who from your class is going.',
  forum: 'Post an event once and the right students are told. See who is coming and who volunteers.',
  admin: 'Every event on campus, from every forum and from the office.',
}

export default function Events() {
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const events = useEvents()
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()
  if (events.isError) return <Failed error={events.error} retry={events.refetch} />
  if (!me || !meta || !events.data) return <Loading />

  const live = (e: CampusEvent) => e.status === 'open' && e.date_to >= meta.today
  const waits = (e: CampusEvent) => e.status === 'waiting', toApprove = events.data.some(waits)
  const ask: [string, string, (e: CampusEvent) => boolean, string] = ['approve', 'To approve', waits, 'No event is waiting for your approval.']
  const wanted = (e: CampusEvent) => live(e) && e.open && placesLeft(e) > 0
  const views: Record<Role, [key: string, label: string, fits: (e: CampusEvent) => boolean, none: string][]> = {
    student: [
      ['', 'For you', e => live(e) && e.for_me, 'Nothing for you right now. You are told as soon as an event is posted.'],
      ['volunteer', 'Volunteers wanted', e => wanted(e) && e.for_me, 'No event is looking for volunteers right now.'],
      ['mine', 'My events', isGoing, 'You have not signed up for an event yet.'],
      ['all', 'Everything coming up', live, 'No events are planned yet.'],
    ],
    faculty: [
      ['', 'Coming up', live, 'No events are planned yet.'],
      ...(toApprove || search.get('show') === 'approve' ? [ask] : []),
      ['class', 'My class is going', e => live(e) && !!e.my_class, 'Nobody from your class has signed up for an event yet.'],
      ['past', 'Past', e => !live(e) && !waits(e), 'No events have happened yet.'],
    ],
    forum: [
      ['', 'Our events', e => e.manage && (live(e) || waits(e)), 'You have nothing coming up. Post your next event and the right students are told.'],
      ['all', 'Everything coming up', live, 'No events are planned yet.'],
      ['past', 'Past and cancelled', e => e.manage && !live(e) && !waits(e), 'Your past events will be kept here.'],
    ],
    admin: [
      ['', 'Coming up', live, 'No events are planned yet.'],
      ...(toApprove || search.get('show') === 'approve' ? [ask] : []),
      ['volunteer', 'Volunteers wanted', wanted, 'No event is looking for volunteers right now.'],
      ['past', 'Past and cancelled', e => !live(e) && !waits(e), 'No events have happened yet.'],
    ],
  }
  const tabs = views[me.role], [now, , fits, none] = tabs.find(v => v[0] === search.get('show')) ?? tabs[0]
  const list = events.data.filter(fits)
  // Coming events with the nearest on top, then past ones with the latest on top.
  const shown = [...list.filter(live), ...list.filter(e => !live(e)).reverse()]
  const place = (e: CampusEvent) => !isGoing(e) ? e.organiser : e.mine?.attended ? 'You were there' : e.date_to < meta.today ? 'You signed up' : 'You are going'
  const inMonth = events.data.filter(e => e.status === 'open' && (me.role !== 'student' || e.for_me || isGoing(e)))
  return (
    <>
      <section className="pt-9 pb-16"><div className="wrap">
        <EventTabs />
        {me.role === 'forum' && <div className="mb-7"><ForumEventTabs /></div>}
        <div className="flex flex-wrap items-end justify-between gap-5">
          <Head kicker="BBA campus" title="Forum events" sub={subs[me.role]} />
          {(me.role === 'forum' || me.role === 'admin') && <Link className="btn" to="/events/new"><CalendarPlus size={18} aria-hidden /> Post an event</Link>}
        </div>
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Choose what to show">
          {tabs.map(([key, label, test]) => <button key={key} className={`chip ${key === now ? 'on' : 'bg-surface'}`} aria-pressed={key === now} onClick={() => setSearch(key ? { show: key } : {}, { replace: true })}>{label} · {events.data.filter(test).length}</button>)}
        </div>
        {shown.length
          ? <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{shown.map(e => <EventCard key={e.id} e={e} />)}</div>
          : <p className="note mt-6 max-w-xl">{none}</p>}
      </div></section>
      <section className="sec bg-surface" id="calendar"><div className="wrap">
        <Head kicker="Month view" title="Forum events by day" />
        <div className="mt-6">
          <MonthView today={meta.today} empty="No events this month." onOpen={id => navigate(`/events/${id}`)}
            items={inMonth.map(e => ({ id: e.id, from: e.date_from, to: e.date_to, label: e.title, tone: pale[e.color] ?? pale.navy, badge: <span className="badge">{place(e)}</span> }))} />
        </div>
      </div></section>
    </>
  )
}
