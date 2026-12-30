import { CalendarDays } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useMeta } from '../lib/api'
import { off, useAllEvents } from '../lib/calendar'
import { fmtShort } from '../lib/utils'

/** The BBA event calendar in one line: what is on now and what comes next. The first thing everyone sees. */
export function CalendarStrip() {
  const { data: meta } = useMeta(), events = useAllEvents()
  if (!meta || !events.data) return null
  // What starts soon says more than an assessment that runs for weeks.
  const next = events.data.filter(e => e.mine && e.start && e.start >= meta.today && !off(e)).slice(0, 3)
  return (
    <nav className="strip" aria-label="BBA event calendar">
      <Link to="/calendar" className="head"><CalendarDays size={18} aria-hidden /> BBA event calendar</Link>
      {next.map(e => <Link key={e.id} to={e.link ?? `/calendar?event=${encodeURIComponent(e.id)}`} className="one"><b>{e.start === meta.today ? 'Today' : fmtShort(e.start!)}</b><span>{e.title}</span></Link>)}
      {!next.length && <span className="one"><span>{events.data.length ? 'Nothing new is coming up' : 'The events appear here as soon as they are added'}</span></span>}
    </nav>
  )
}
