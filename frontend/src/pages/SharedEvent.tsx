import { useQuery } from '@tanstack/react-query'
import { CalendarDays, Clock, MapPin, Users } from 'lucide-react'
import { useRef, type ReactNode } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { Loading } from '../components/common'
import { Poster } from '../components/EventCard'
import { Big } from '../components/Motion'
import { api, useMe, type CampusEvent } from '../lib/api'
import { audienceText, hoursOf } from '../lib/campus'
import { fmtDate, fmtRange } from '../lib/utils'

type Shared = Omit<CampusEvent, 'questions'> & { questions: string[] }

/** The link a forum shares. Someone who is not signed in sees the poster first, and comes back to the form after signing in. */
export default function SharedEvent({ children }: { children: ReactNode }) {
  const { id = '' } = useParams()
  const { pathname, search } = useLocation()
  const me = useMe(), here = useRef(false)
  if (me.data) here.current = true
  // The code at the door goes straight to signing in, and so does an event that is not open to everyone. Signing out leaves the page.
  const out = !me.isPending && !me.isError && !me.data && !search.includes('code=') && !here.current
  const event = useQuery({ queryKey: ['shared', id], queryFn: () => api<Shared>(`/public/events/${id}`), enabled: out, retry: false })
  if (!out || event.isError) return children
  if (!event.data) return <Loading />
  const e = event.data
  const facts: [typeof Clock, string][] = [[CalendarDays, fmtRange(e.date_from, e.date_to)], ...(e.time_from ? [[Clock, hoursOf(e)] as [typeof Clock, string]] : []), [MapPin, e.venue], [Users, `For ${audienceText(e.audience)}`]]
  return (
    <section className="pt-8 pb-16"><div className="wrap grid items-start gap-8 lg:grid-cols-[1.1fr_1fr]">
      <Poster e={e} bare open className={`w-full rounded-[22px] ${e.poster ? 'max-h-[75vh] object-contain!' : 'aspect-[4/3]'}`} />
      <div className="min-w-0">
        <div className="kicker">{e.kind} · {e.organiser}</div>
        <Big text={e.title} max="clamp(34px, 5vw, 60px)" />
        <ul className="mt-5 grid gap-2.5">{facts.map(([Icon, text]) => <li key={text} className="flex items-start gap-3"><Icon size={20} className="mt-0.5 flex-none text-link" aria-hidden />{text}</li>)}</ul>
        <div className="card mt-6 grid gap-3">
          <h3>{e.open ? 'Apply now' : 'Applications are closed'}</h3>
          {e.open && <p className="text-sm">Sign in once with your student login. The form opens with your name, register number and class filled in{e.questions.length ? `, and asks you: ${e.questions.join(' · ')}` : ''}.</p>}
          <Link className="btn green justify-self-start" to="/login/student" state={{ to: pathname }}>{e.open ? 'Sign in and apply' : 'Sign in'}</Link>
          {e.open && e.register_by && <p className="text-sm text-muted">Closes on {fmtDate(e.register_by)}.</p>}
        </div>
        <p className="mt-6 break-words whitespace-pre-line">{e.about}</p>
      </div>
    </div></section>
  )
}
