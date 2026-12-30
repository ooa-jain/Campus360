import confetti from 'canvas-confetti'
import { BookOpen, CalendarPlus, CircleCheck, HandHelping } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAct, useEvents, type EventDetail, type Meta } from '../lib/api'
import { audienceText, calendarFile, clashes } from '../lib/campus'
import { fmtDate, plural } from '../lib/utils'
import { Field } from './common'

const cheer = () => confetti({ particleCount: 90, spread: 75, origin: { y: 0.7 }, zIndex: 60, disableForReducedMotion: true, colors: ['#f5bd1f', '#f58f76', '#2f6b45', '#1e4e8a'] })

/** At the event: the code on the door screen proves the student is there. */
function CheckIn({ e }: { e: EventDetail }) {
  const [search] = useSearchParams()
  const scanned = search.get('code') ?? ''
  const act = useAct()
  const [code, setCode] = useState('')
  const tried = useRef(false)
  const send = (c: string) => act.mutateAsync({ path: `/events/${e.id}/checkin`, body: { code: c }, done: 'You are checked in' }).then(cheer, () => setCode(''))
  // Whoever scanned the code on the screen is checked in without typing anything.
  useEffect(() => {
    if (tried.current || !/^\d{6}$/.test(scanned)) return
    tried.current = true
    send(scanned)
  })
  return (
    <form className="grid gap-3 rounded-[18px] bg-sun p-5" onSubmit={ev => { ev.preventDefault(); send(code) }}>
      <h3>Are you here?</h3>
      <p className="text-sm">Scan the code on the screen at the door with your camera, or type the six digits under it.</p>
      <Field label="Code on the screen"><input className="input text-center font-mono text-2xl! tracking-[.3em]" inputMode="numeric" autoComplete="off" required pattern="\d{6}" title="Six digits" maxLength={6} value={code} onChange={ev => setCode(ev.target.value.replace(/\D/g, ''))} /></Field>
      <button className="btn navy" disabled={act.isPending || code.length < 6}>{act.isPending ? 'Checking you in…' : 'Check in'}</button>
    </form>
  )
}

/** Take part, volunteer or say no. Shows only what this student can do right now. */
export function SignUp({ e, meta }: { e: EventDetail; meta: Meta }) {
  const act = useAct()
  const all = useEvents()
  const [changing, setChanging] = useState(false)
  const [answers, setAnswers] = useState<Record<string, string>>(e.mine?.answers ?? {})
  const form = useRef<HTMLFormElement>(null)
  const mine = e.mine, going = mine?.kind === 'take_part' || mine?.kind === 'volunteer'
  const over = e.date_to < meta.today, today = e.date_from <= meta.today && !over
  const left = e.seats === null ? null : Math.max(0, e.seats - e.take_part)
  const clash = clashes(e, all.data ?? [])
  const say = async (kind: 'take_part' | 'volunteer' | 'no', job = '') => {
    if (kind !== 'no' && form.current && !form.current.reportValidity()) return   // the browser points at the question that is still empty
    const done = kind === 'no' ? going ? 'The organiser knows you are not coming' : 'Noted. You can still change your mind.' : kind === 'volunteer' ? `You volunteer: ${job}` : 'You are taking part'
    const saved = await act.mutateAsync({ path: `/events/${e.id}/signup`, method: 'PUT', body: { kind, job, answers: kind === 'no' ? {} : answers }, done }).then(() => true, () => false)   // the reason is already on screen
    if (saved) setChanging(false)
    if (saved && kind !== 'no') cheer()
  }

  if (e.status === 'cancelled') return <div className="card"><h3>Cancelled</h3><p className="mt-2 whitespace-pre-line break-words">{e.cancelled_why}</p></div>
  if (mine?.attended) return (
    <div className="card grid gap-3 border-t-6 border-green">
      <h3 className="flex items-center gap-2"><CircleCheck className="text-good" aria-hidden /> You were there</h3>
      <p>{mine.kind === 'volunteer' ? <>Thank you for volunteering: <b>{mine.job}</b>.{e.hours > 0 && ` ${plural(e.hours, 'volunteer hour')} added.`}</> : 'It is stamped in your campus passport.'}</p>
      <p className="text-sm text-muted">{mine.certificate ? 'Your certificate is ready.' : `Your certificate is ready on ${fmtDate(e.date_to)}.`}</p>
      <Link className="btn justify-self-start" to="/passport">Open my passport</Link>
    </div>
  )
  if (over) return <div className="card"><h3>This event is over</h3><p className="mt-2 text-sm text-muted">{going ? 'You signed up, but you were not checked in. If you were there, ask the organiser to tick your name.' : 'Have a look at what is coming up next.'}</p><Link className="btn ghost sm mt-4" to="/events">See coming events</Link></div>
  if (!e.for_me && !going) return <div className="card"><h3>For other classes</h3><p className="mt-2 text-sm">This event is for {audienceText(e.audience)}. If your semester or specialization is wrong, correct it under <Link className="underline" to="/account">My account</Link>.</p></div>

  const choosing = e.open && (!going || changing)
  return (
    <div className="card grid gap-4">
      {today && <CheckIn e={e} />}
      {going && !changing && (
        <>
          <div className="note g"><b>{mine!.kind === 'volunteer' ? `You volunteer: ${mine!.job}.` : 'You are taking part.'}</b> {today ? 'It is on today.' : 'You get a reminder the day before.'}</div>
          <div className="flex flex-wrap gap-2.5">
            <a className="btn sm ghost" href={calendarFile(e)} download="event.ics"><CalendarPlus size={15} aria-hidden /> Add to my calendar</a>
            <Link className="btn sm ghost" to={`/absence?event=${encodeURIComponent(e.id)}`}>Missing class? Tell my teachers</Link>
          </div>
          <div className="flex gap-5 text-[13px] font-semibold">
            {e.open && (e.jobs.length > 0 || e.questions.length > 0 || mine!.kind === 'volunteer') && <button className="underline" onClick={() => setChanging(true)}>Change</button>}
            <button className="underline" disabled={act.isPending} onClick={() => confirm(`Tell the organiser you are not coming to ${e.title}?`) && say('no')}>I can't come any more</button>
          </div>
        </>
      )}
      {choosing && (
        <>
          <h3 className="text-2xl">{changing ? 'Change your mind?' : 'Do you want to take part?'}</h3>
          {clash.length > 0 && <p className="note r">You already signed up for {clash.map(x => x.title).join(' and ')} at that time.</p>}
          {e.questions.length > 0 && (changing || e.jobs.length > 0) && (
            <form ref={form} className="grid gap-3.5 rounded-[18px] bg-paper p-4" onSubmit={ev => ev.preventDefault()}>
              <p className="text-sm text-muted">Your name, register number and class are filled in for you.</p>
              {e.questions.map(q => {
                const own = { className: 'input bg-surface!', required: q.required, maxLength: 2000, value: answers[q.id] ?? '', onChange: (ev: { target: { value: string } }) => setAnswers({ ...answers, [q.id]: ev.target.value }) }
                return <Field key={q.id} label={q.required ? q.text : `${q.text} (optional)`}>{q.kind === 'long' ? <textarea {...own} rows={3} /> : q.kind === 'choice' ? <select className={own.className} required={own.required} value={own.value} onChange={own.onChange}><option value="">Choose</option>{q.options.map(o => <option key={o}>{o}</option>)}</select> : <input {...own} />}</Field>
              })}
            </form>
          )}
          {!changing && left !== 0 && <Link className="btn green" to={`/absence?event=${encodeURIComponent(e.id)}`}><BookOpen size={17} aria-hidden /> Apply in the event book</Link>}
          {!changing && left !== 0 && !e.questions.length && <button className="btn ghost" disabled={act.isPending} onClick={() => say('take_part')}>Take part, I miss no class</button>}
          {(changing || left === 0) && (mine?.kind !== 'take_part' || e.questions.length > 0) && <button className="btn green" disabled={act.isPending || (left === 0 && mine?.kind !== 'take_part')} onClick={() => say('take_part')}>{mine?.kind === 'take_part' ? 'Save my answers' : left === 0 ? 'All seats are taken' : e.questions.length ? 'Send my application' : 'Take part'}</button>}
          {left !== null && left > 0 && mine?.kind !== 'take_part' && <p className="-mt-2 text-center text-sm text-muted">{plural(left, 'seat')} left</p>}
          {e.jobs.length > 0 && (
            <div>
              <h4 className="mb-1 flex items-center gap-2 font-semibold"><HandHelping size={18} aria-hidden /> Or volunteer</h4>
              {e.hours > 0 && <p className="text-sm text-muted">You earn {plural(e.hours, 'volunteer hour')} and a certificate.</p>}
              <ul className="mt-2">{e.jobs.map(j => {
                const free = Math.max(0, j.need - j.taken), own = mine?.kind === 'volunteer' && mine.job === j.name
                return (
                  <li key={j.name} className="flex items-center gap-3 border-b border-line py-2.5 last:border-0">
                    <span className="min-w-0 flex-1"><b className="break-words">{j.name}</b><span className="block text-[13px] text-muted">{own ? 'This is your job' : free ? `${plural(free, 'place')} left` : 'Everyone they need is there'}</span></span>
                    {!own && <button className="btn sm sun" disabled={!free || act.isPending} aria-label={`Volunteer for ${j.name}`} onClick={() => say('volunteer', j.name)}>Volunteer</button>}
                  </li>
                )
              })}</ul>
            </div>
          )}
          {changing
            ? <button className="justify-self-start text-[13px] font-semibold underline" onClick={() => setChanging(false)}>Leave it as it is</button>
            : mine?.kind === 'no'
              ? <p className="text-sm text-muted">You said not this time. You can still change your mind.</p>
              : <button className="btn ghost" disabled={act.isPending} onClick={() => say('no')}>Not this time</button>}
          {e.register_by && <p className="text-sm text-muted">Sign-ups close on {fmtDate(e.register_by)}.</p>}
        </>
      )}
      {!e.open && !going && <p className="note">Sign-ups are closed.{today && ' You can still come: check in at the door.'}</p>}
    </div>
  )
}
