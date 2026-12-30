import { Award } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Failed, Head, Loading } from '../components/common'
import { LetterModal } from '../components/Letter'
import { Big, Reveal } from '../components/Motion'
import { useMe, usePassport, type LetterData } from '../lib/api'
import { kindIcon, tone } from '../lib/campus'
import { fmtRange, plural } from '../lib/utils'

/** Everything a student did on campus: a stamp for every event they were at, their forums and volunteer hours. */
export default function PassportPage() {
  const { id } = useParams()
  const { data: me } = useMe()
  const passport = usePassport(id)
  const [letter, setLetter] = useState<LetterData | null>(null)
  if (passport.isError) return <Failed error={passport.error} retry={passport.refetch} />
  if (!me || !passport.data) return <Loading />
  const p = passport.data, own = !id
  return (
    <>
      <header className="wrap pt-6">
        <div className="relative isolate grid items-center gap-7 overflow-hidden rounded-[22px] bg-navy px-7 py-9 text-white sm:px-10 md:grid-cols-[auto_1fr_auto]">
          <i aria-hidden="true" className="absolute -top-24 -right-20 -z-10 size-80 rounded-full border-[34px] border-white/5" />
          <span className="w-fit rounded-full border-4 border-sun"><Avatar user={p} size={112} /></span>
          <div className="min-w-0">
            <p className="text-xs font-bold tracking-[.16em] text-sun uppercase">Campus passport</p>
            <Big text={p.name} max="clamp(28px, 4.6vw, 56px)" className="mt-2" />
            <p className="mt-2 text-[#c3cbe2]">{[p.study, p.semester && `Semester ${p.semester}`, p.section && `Section ${p.section}`].filter(Boolean).join(' · ')}</p>
            {p.forums.length > 0 && <ul className="mt-4 flex flex-wrap gap-2">{p.forums.map(f => <li key={f.id}><Link to={`/forums/${f.id}`} className="block rounded-full px-3.5 py-1.5 text-[13px] font-semibold" style={tone(f.color)}>{f.name} · {f.role}</Link></li>)}</ul>}
          </div>
          <dl className="flex gap-9 md:text-right">
            {[[p.stamps.length, p.stamps.length === 1 ? 'event' : 'events'], [p.hours, 'volunteer hours']].map(([n, label]) => <div key={label} className="flex flex-col-reverse"><dt className="text-sm text-[#c3cbe2]">{label}</dt><dd className="num-display text-5xl text-sun!">{n}</dd></div>)}
          </dl>
        </div>
      </header>
      <section className="py-14"><div className="wrap">
        <Head kicker={own ? 'My stamps' : 'Stamps'} title={p.stamps.length ? 'Was there' : 'No stamps yet'} sub={p.stamps.length ? undefined : own ? 'Check in at the door of an event and its stamp lands here, with a certificate.' : 'This student has not checked in at an event yet.'} />
        {p.stamps.length === 0 && own && <Link className="btn mt-6" to="/events">Find an event</Link>}
        <ul className="mt-9 grid gap-x-6 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {p.stamps.map((s, i) => {
            const Icon = kindIcon(s.kind)
            return (
              <li key={s.id}><Reveal delay={(i % 4) * 0.08} className="grid h-full content-start justify-items-center gap-2 text-center">
                <span className="stamp" style={{ '--stamp': tone(s.color).background, '--turn': `${[-8, 5, -3, 9][i % 4]}deg` } as React.CSSProperties}><Icon size={44} strokeWidth={1.6} aria-hidden /><b>{fmtRange(s.date_from, s.date_from)}</b><small>{s.as === 'volunteer' ? 'Volunteer' : 'Took part'}</small></span>
                <Link to={`/events/${s.id}`} className="mt-3 font-bold break-words underline-offset-4 hover:underline">{s.title}</Link>
                <p className="text-sm text-muted">{s.organiser}{s.job && <><br />{s.job}{s.hours > 0 && `, ${plural(s.hours, 'hour')}`}</>}</p>
                {s.certificate && <button className="btn sm ghost" onClick={() => setLetter(s.certificate)}><Award size={15} aria-hidden /> Certificate</button>}
              </Reveal></li>
            )
          })}
        </ul>
      </div></section>
      {p.coming.length > 0 && (
        <section className="sec bg-surface"><div className="wrap">
          <Head kicker="Next stamps" title="Signed up for" />
          <ul className="mt-5">{p.coming.map(s => (
            <li key={s.id} className="border-b border-line"><Link to={`/events/${s.id}`} className="grid items-baseline gap-x-5 gap-y-0.5 py-4 hover:underline sm:grid-cols-[190px_1fr_auto]"><b className="text-link">{fmtRange(s.date_from, s.date_to)}</b><span className="text-lg font-bold">{s.title}</span><span className="text-sm text-muted">{s.as === 'volunteer' ? `Volunteer: ${s.job}` : 'Taking part'}</span></Link></li>
          ))}</ul>
        </div></section>
      )}
      {letter && <LetterModal letter={letter} onClose={() => setLetter(null)} />}
    </>
  )
}
