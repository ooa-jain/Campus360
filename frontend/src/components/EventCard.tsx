import { CircleCheck, HandHelping, MapPin } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { CampusEvent } from '../lib/api'
import { audienceText, everyone, hoursOf, isGoing, kindIcon, placesLeft, tone } from '../lib/campus'
import { fmtShort, plural } from '../lib/utils'
import { Avatar } from './Avatar'
import { Big } from './Motion'

/** The poster someone uploaded, or one drawn from the forum's colour, the kind of event and its name. `bare` leaves out the name. */
export function Poster({ e, bare, open, className = '' }: { e: Pick<CampusEvent, 'id' | 'kind' | 'poster' | 'color' | 'title' | 'date_from'>; bare?: boolean; open?: boolean; className?: string }) {
  const Icon = kindIcon(e.kind)
  if (e.poster) return <img src={`/api${open ? '/public' : ''}/events/${e.id}/poster?at=${encodeURIComponent(e.poster)}`} alt="" className={`object-cover ${className}`} />
  return (
    <div className={`relative isolate overflow-hidden ${className}`} style={tone(e.color)}>
      <Icon aria-hidden strokeWidth={bare ? 1 : 1.2} className={`absolute -z-10 ${bare ? '-right-[4%] -bottom-[8%] size-[88%] opacity-30' : '-right-[6%] -bottom-[14%] size-[62%] opacity-25'}`} />
      {bare ? <span className="absolute top-6 left-6 origin-top-left scale-140"><DayLeaf day={e.date_from} /></span> : <div className="absolute right-5 bottom-4 left-5"><Big as="h3" text={e.title} max={e.title.length > 36 ? '21px' : '29px'} className="line-clamp-4" /></div>}
    </div>
  )
}

/** The day, like a page torn from a calendar. */
export const DayLeaf = ({ day }: { day: string }) => {
  const [d, m] = fmtShort(day).split(' ')
  return <span className="grid min-w-13 justify-items-center rounded-xl bg-surface px-2 py-1.5 text-ink shadow-sm"><b className="num-display text-xl leading-none!">{d}</b><small className="text-[11px] font-bold uppercase">{m}</small></span>
}

/** One line on what the event means for the person looking at it. */
function Standing({ e }: { e: CampusEvent }) {
  const free = placesLeft(e), left = e.seats === null ? null : e.seats - e.take_part
  if (e.status === 'cancelled') return <span className="badge submitted">Cancelled</span>
  if (e.status === 'waiting') return <span className="badge requested">{e.review?.state === 'changes' ? 'Changes asked' : 'Waiting for approval'}</span>
  if (e.mine?.attended) return <span className="badge approved"><CircleCheck size={13} aria-hidden />You were there</span>
  if (isGoing(e)) return <span className="badge approved"><CircleCheck size={13} aria-hidden />{e.mine!.kind === 'volunteer' ? `You volunteer: ${e.mine!.job}` : 'You are taking part'}</span>
  return (
    <>
      {e.my_class ? <span className="badge planned">{e.my_class} from your class</span> : null}
      {e.open && free > 0 && <span className="badge requested"><HandHelping size={13} aria-hidden />{plural(free, 'volunteer')} wanted</span>}
      {e.open && left !== null && <span className="badge">{left > 0 ? `${plural(left, 'seat')} left` : 'All seats taken'}</span>}
    </>
  )
}

export function EventCard({ e }: { e: CampusEvent }) {
  return (
    <Link to={`/events/${e.id}`} className="card group flex flex-col overflow-hidden p-0! transition-transform hover:-translate-y-1">
      <div className="relative">
        <Poster e={e} className="aspect-[16/9] w-full" />
        <span className="absolute top-3.5 left-3.5"><DayLeaf day={e.date_from} /></span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5">
        <p className="flex items-center gap-2 text-xs font-bold text-link">{e.logo && <Avatar user={{ id: e.forum_id!, name: e.organiser, photo: e.logo }} size={26} />}{e.kind} · {e.organiser}</p>
        {e.poster && <h3 className="break-words group-hover:underline">{e.title}</h3>}
        <p className="flex items-start gap-1.5 text-sm text-muted"><MapPin size={15} className="mt-0.5 flex-none" aria-hidden /><span>{e.venue}{e.time_from && <>, {hoursOf(e)}</>}{e.date_to !== e.date_from && <>, until {fmtShort(e.date_to)}</>}</span></p>
        {audienceText(e.audience) !== everyone && <p className="text-sm">For {audienceText(e.audience)}</p>}
        <div className="mt-auto flex flex-wrap gap-1.5 pt-2"><Standing e={e} /></div>
      </div>
    </Link>
  )
}
