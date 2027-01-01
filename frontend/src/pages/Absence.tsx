import { ArrowLeft, ArrowRight, CalendarCheck, Check, ChevronLeft, ChevronRight, ImagePlus, Search, Send } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Failed, Field, Loading } from '../components/common'
import { DayLeaf } from '../components/EventCard'
import { PlanTabs } from '../components/PlanBoard'
import { useAct, useCourses, useEvents, useMe, useMeta, useRequests, type CampusEvent, type Course, type Meta, type Req } from '../lib/api'
import { addDays, isTwin, off, useCalendar, type CalEvent } from '../lib/calendar'
import { clashes, hoursOf, isGoing } from '../lib/campus'
import { shrink } from '../lib/picture'
import { ASK_DAYS, SUBMIT_DAYS, eventDays, fmtDate, fmtDay, fmtMonth, fmtRange, fmtShort, plural, shiftMonth } from '../lib/utils'
import '../casebook.css'

const KINDS = [
  { id: 'sports', track: 'University sports', title: 'Sports', text: 'A match, trials or a tournament', pic: 'sport', tone: 'bg-tint-sky', find: /sport|match|tournament|cricket|football|basketball|volleyball|throwball|kabaddi|kho|badminton|chess|athlet|marathon|league/i },
  { id: 'fest', track: 'College fests', title: 'Fest', text: 'A cultural, management or inter-college fest', pic: 'fest', tone: 'bg-tint-coral', find: /fest|cultur|co-scholastic|competition|quiz|debate|dance|music/i },
  { id: 'forum', track: 'Forum events', title: 'Forum event', text: 'A workshop, a talk or another campus event', pic: 'work', tone: 'bg-tint-sun', find: /forum events/i },
]
/** An event a student can plan for: on the college calendar, or posted by a forum. */
type Choice = CalEvent & { posted?: boolean }
const posted = (e: CampusEvent, meta: Meta): Choice => ({
  id: e.id, title: e.title, category: `${e.kind}, ${meta.event_kinds[e.kind] ?? ''}`, description: '', start: e.date_from, end: e.date_to, semester: '', led_by: e.organiser, coordinator: '', team: '', date_status: '',
  status: e.status === 'open' ? 'Planned' : 'Cancelled', mine: e.for_me || isGoing(e), change: false, posted: true,
})

const LIVE = ['requested', 'planned', 'submitted', 'approved']
const TABS = ['The event', 'My classes', 'Send']
const letters = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

/** The book in which a student asks to go to an event. A link can already hold the event, the kind of event, or say that it is not on the calendar. */
export default function Absence() {
  const meta = useMeta(), courses = useCourses(), events = useCalendar(), campus = useEvents(), requests = useRequests()
  const [from] = useSearchParams()
  const parts = [meta, courses, events, campus, requests], failed = parts.find(q => q.isError)
  if (failed) return <Failed error={failed.error!} retry={() => parts.forEach(q => q.refetch())} />
  if (!meta.data || !courses.data || !events.data || !campus.data || !requests.data) return <Loading />
  const all: Choice[] = [...events.data, ...campus.data.map(e => posted(e, meta.data))].filter(e => e.mine && e.start && e.end! >= meta.data.today && !off(e))
  const event = all.find(e => e.id === from.get('event')) ?? null
  // The same event can be on the college calendar and be posted by its forum. One line is enough.
  const twin = (e: Choice) => !e.posted && isTwin(e, all.filter(x => x.posted))
  const open = all.filter(e => e === event || !twin(e)).sort((a, b) => a.start!.localeCompare(b.start!))
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <PlanTabs on="/absence" />
      <Book key={from.toString()} meta={meta.data} courses={courses.data} open={open} campus={campus.data} plans={requests.data.filter(r => LIVE.includes(r.status))} start={event} startKind={from.get('for') ?? ''} startOwn={!event && from.has('own')} />
    </div></section>
  )
}

const kindOf = (e: Choice) => KINDS.find(k => k.find.test(`${e.title} ${e.category}`))?.id ?? 'forum'

/** A month drawn on the page. Dots are events, a green line is a plan the student already has, and the red ring is the choice. */
function Month({ month, turn, today, open, plans, day, from, to, pick }: {
  month: string; turn: (m: string) => void; today: string; open: Choice[]; plans: Req[]; day: string; from: string; to: string; pick: (d: string) => void
}) {
  const count = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
  const days = Array.from({ length: count }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`)
  const starts = new Map<string, number>()
  for (const e of open) starts.set(e.start!, (starts.get(e.start!) ?? 0) + 1)
  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="cb-hand text-4xl" aria-live="polite">{fmtMonth(month)}</h3>
        <span className="flex">
          <button type="button" className="cb-round" aria-label="Previous month" disabled={month <= today.slice(0, 7)} onClick={() => turn(shiftMonth(month, -1))}><ChevronLeft size={22} /></button>
          <button type="button" className="cb-round" aria-label="Next month" onClick={() => turn(shiftMonth(month, 1))}><ChevronRight size={22} /></button>
        </span>
      </div>
      <div className="cb-month">
        {letters.map((l, i) => <span key={i} aria-hidden>{l}</span>)}
        {days.map((d, i) => {
          const n = starts.get(d) ?? 0, plan = plans.find(r => r.date_from <= d && r.date_to >= d), on = from ? d >= from && d <= (to || from) : d === day
          return (
            <button key={d} type="button" style={i ? undefined : { gridColumnStart: (new Date(d + 'T00:00Z').getUTCDay() + 6) % 7 + 1 }} disabled={d < today} aria-pressed={on} aria-current={d === today ? 'date' : undefined}
              aria-label={`${fmtDay(d)}, ${n ? plural(n, 'event') : 'no event starts'}${plan ? `, you planned ${plan.event}` : ''}`} className={`${on ? 'on' : ''} ${plan ? 'plan' : ''}`} onClick={() => pick(d)}>
              {Number(d.slice(8))}{n > 0 && <i aria-hidden>{'•'.repeat(Math.min(n, 3))}</i>}
            </button>
          )
        })}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[13px]"><span><b className="text-late">•</b> an event starts</span><span className="cb-planned">you already have a plan</span></p>
    </div>
  )
}

function Book({ meta, courses, open, campus, plans, start, startKind, startOwn }: {
  meta: Meta; courses: Course[]; open: Choice[]; campus: CampusEvent[]; plans: Req[]; start: Choice | null; startKind: string; startOwn: boolean
}) {
  const act = useAct<Req[]>(), join = useAct()
  const first = (e: CalEvent) => (e.start! < meta.today ? meta.today : e.start!)
  const [page, setPage] = useState(0)
  const [turning, setTurning] = useState<'' | 'next' | 'back'>('')
  const [sent, setSent] = useState<{ classes: number; joined: boolean } | null>(null)
  const [event, setEvent] = useState<Choice | null>(start)
  const [own, setOwn] = useState(startOwn)
  const [kindId, setKind] = useState(KINDS.some(k => k.id === startKind) ? startKind : start ? kindOf(start) : '')
  const [f, setF] = useState({ event: '', host: '', link: '', note: '', time_from: '', time_to: '', date_from: start ? first(start) : '', date_to: start?.end ?? '' })
  const [day, setDay] = useState('')
  const [month, setMonth] = useState((start ? first(start) : meta.today).slice(0, 7))
  const [missed, setMissed] = useState<Record<string, string[]>>({})
  const [before, setBefore] = useState('')    // the open elective they had until now
  const [none, setNone] = useState(false)     // takes part without missing a class
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [proof, setProof] = useState('')
  const [q, setQ] = useState('')
  const [every, setEvery] = useState(false)   // subjects of other semesters too
  const top = useRef<HTMLDivElement>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])

  const post = event?.posted ? campus.find(e => e.id === event.id) : undefined
  const going = !!post && isGoing(post)
  const joins = !!post && !going && post.open                                     // sending also signs the student up
  const left = post?.seats == null ? null : Math.max(0, post.seats - post.take_part)
  const full = joins && left === 0
  const kind = KINDS.find(k => k.id === kindId)
  const picked = !!event || own
  const { data: me } = useMe(), electives = courses.filter(c => c.elective)
  const days = eventDays(f.date_from, f.date_to), codes = none ? [] : Object.keys(missed)
  const near = courses.filter(c => every || c.mine !== false || c.code in missed)
  const hours = courses.filter(c => codes.includes(c.code)).reduce((a, c) => a + c.hours, 0)
  const short = !!f.date_from && f.date_from < addDays(meta.today, ASK_DAYS)
  const name = event?.title ?? f.event.trim()
  const elective = electives.find(c => codes.includes(c.code)), known = electives.find(c => c.code === me?.oe)
  const clash = post ? clashes(post, campus) : []
  const already = event ? plans.filter(r => r.event_id === event.id).map(r => r.courses[0].code) : []
  const time = post ? hoursOf(post) : hoursOf({ time_from: f.time_from || null, time_to: f.time_to || null })

  const dates = (date_from: string, date_to: string) => {
    setF(p => ({ ...p, date_from, date_to }))
    setMissed(m => Object.fromEntries(Object.keys(m).map(c => [c, eventDays(date_from, date_to)])))   // new dates, so every day counts again
  }
  const choose = (e: Choice) => { setEvent(e); setOwn(false); setKind(kindOf(e)); setMissed({}); setAnswers({}); setNone(false); dates(first(e), e.end!); setMonth(first(e).slice(0, 7)) }
  const drop = () => { setEvent(null); setMissed({}); setNone(false); dates('', '') }
  const addOwn = () => { setOwn(true); setEvent(null); setMissed({}); setNone(false); dates(day, day) }
  const pick = (d: string) => {
    if (own) return dates(d, d)
    drop()
    setDay(day === d && !event ? '' : d)
    setQ('')
  }
  const toggle = (code: string, d: string) => setMissed({ ...missed, [code]: missed[code].includes(d) ? missed[code].filter(x => x !== d) : [...missed[code], d].sort() })
  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''
    if (chosen) await shrink(chosen, 1400).then(setProof, (error: Error) => toast.error(error.message))
  }

  // What is still missing on each spread. The book opens the next one only when the list is empty.
  const missing = [
    [!picked && 'Choose an event', own && !f.event.trim() && 'Write the name of the event', own && !days.length && 'Choose the day in the calendar',
      own && f.date_from === f.date_to && !!f.time_from && !!f.time_to && f.time_to <= f.time_from && 'The event ends before it starts',
      own && !proof && 'Add proof that you are enrolled', own && !!f.link && !/^https?:\/\/\S+$/.test(f.link) && 'The link must start with https://', full && 'All seats are taken. Choose another event'],
    [!kind && 'Choose what kind of event it is', !none && !codes.length && (joins ? 'Tick the classes you will miss, or say that you miss none' : 'Tick the classes you will miss'),
      electives.filter(c => codes.includes(c.code)).length > 1 && 'Tick only the open elective you take now', codes.some(c => !missed[c].length) && 'Choose at least one day for each class', joins && post!.questions.some(x => x.required && !answers[x.id]?.trim()) && 'Answer the questions of the organiser'],
    [],
  ].map(list => list.filter(Boolean) as string[])
  const reach = missing[0].length ? 0 : missing[1].length ? 1 : 2

  const go = (to: number) => {
    if (turning || to === page || to > reach) return
    const swap = () => { setPage(to); if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' }) }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return swap()
    setTurning(to > page ? 'next' : 'back')
    timers.current = [window.setTimeout(swap, 380), window.setTimeout(() => setTurning(''), 800)]
  }
  const send = async () => {
    // First the seat, then the teachers. If the second step fails, pressing again does not take a second seat.
    if (joins && !await join.mutateAsync({ path: `/events/${post!.id}/signup`, method: 'PUT', body: { kind: 'take_part', job: '', answers } }).then(() => true, () => false)) return
    if (codes.length) {
      const made = await act.mutateAsync({ path: '/requests', body: {
        track: kind!.track, event_id: event?.id ?? '', event: event ? '' : f.event, host: event ? '' : f.host, link: event ? '' : f.link, note: f.note, proof: own ? { image: proof } : null,
        time_from: event ? null : f.time_from || null, time_to: event ? null : f.time_to || null,
        date_from: f.date_from, date_to: f.date_to, courses: codes.map(code => ({ code, days: missed[code] })), oe_from: elective ? before : '',
      } }).catch(() => null)   // the reason is already on screen
      if (!made) return
    }
    setSent({ classes: codes.length, joined: joins })
  }
  const busy = act.isPending || join.isPending

  const bind = (k: keyof typeof f) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF(p => ({ ...p, [k]: e.target.value })) })
  const word = q.trim().toLowerCase()
  const list = open.filter(e => word ? `${e.title} ${e.led_by}`.toLowerCase().includes(word) : day ? e.start! <= day && e.end! >= day : !KINDS.some(k => k.id === startKind) || kindOf(e) === startKind)
    .sort((a, b) => day ? Number(a.start! < day) - Number(b.start! < day) : 0)   // what starts on the day itself comes first

  const card = event && (
    <div className="cb-card">
      <div className="flex items-start gap-4"><DayLeaf day={f.date_from} /><div className="min-w-0"><h3 className="text-xl break-words">{event.title}</h3><p className="text-sm">{fmtRange(event.start!, event.end!)}{time && ` · ${time}`}{post && ` · ${post.venue}`}</p></div></div>
      <p className="mt-3 flex items-center gap-1.5 text-sm font-semibold text-good"><CalendarCheck size={16} className="flex-none" aria-hidden /> {post ? `Posted by ${event.led_by}` : 'On the college calendar, so the event is already approved'}</p>
      {going && <p className="mt-1 text-sm font-semibold text-good">You already signed up. Only your teachers still have to know.</p>}
      {joins && left !== null && <p className="mt-1 text-sm font-semibold">{left ? `${plural(left, 'seat')} left` : 'All seats are taken'}</p>}
      {post && !going && !post.open && <p className="mt-1 text-sm">Sign-ups are closed, but you can still ask your teachers.</p>}
      <div className="mt-3 flex flex-wrap gap-4 text-sm font-semibold"><button type="button" className="underline" onClick={drop}>Choose another</button>{post && <Link className="underline" to={`/events/${post.id}`}>Read more</Link>}</div>
    </div>
  )

  let leftPage: ReactNode, rightPage: ReactNode
  if (page === 0) {
    leftPage = <>
      <p className="cb-clip cb-hand">{own ? 'Which day is it? Tap it below.' : 'Tap a day to see what is on'}</p>
      <Month month={month} turn={setMonth} today={meta.today} open={open} plans={plans} day={day} from={f.date_from} to={f.date_to} pick={pick} />
    </>
    rightPage = event ? <>
      <h2 className="cb-title">I want to go to</h2>
      {card}
      {clash.length > 0 && <p className="note r">You already signed up for {clash.map(x => x.title).join(' and ')} at that time.</p>}
      {event.start !== event.end && <>
        <p className="text-sm font-semibold">Which days do you go?</p>
        <div className="two">
          <Field label="First day"><input className="input" type="date" min={first(event)} max={event.end!} value={f.date_from} onChange={e => e.target.value && dates(e.target.value, f.date_to < e.target.value ? e.target.value : f.date_to)} /></Field>
          <Field label="Last day"><input className="input" type="date" min={f.date_from} max={event.end!} value={f.date_to} onChange={e => e.target.value && dates(f.date_from, e.target.value)} /></Field>
        </div>
      </>}
    </> : own ? <>
      <h2 className="cb-title">My event is not here</h2>
      <p className="text-sm">Add sports or an event at another college yourself, with proof. The department checks the proof first, then your teachers plan. <button type="button" className="font-semibold underline" onClick={() => { setOwn(false); drop() }}>Back to the list</button></p>
      <Field label="Name of the event"><input {...bind('event')} maxLength={160} placeholder="e.g. Inter-college management fest" /></Field>
      <div className="two">
        <Field label="First day"><input className="input" type="date" min={meta.today} value={f.date_from} onChange={e => { dates(e.target.value, f.date_to < e.target.value ? e.target.value : f.date_to); if (e.target.value >= meta.today) setMonth(e.target.value.slice(0, 7)) }} /></Field>
        <Field label="Last day"><input className="input" type="date" min={f.date_from || meta.today} value={f.date_to} onChange={e => dates(f.date_from, e.target.value)} /></Field>
        <Field label="Starts at (optional)"><input {...bind('time_from')} type="time" /></Field>
        <Field label="Ends at (optional)"><input {...bind('time_to')} type="time" /></Field>
      </div>
      <Field label="Which college or organiser is holding it? (optional)"><input {...bind('host')} maxLength={160} /></Field>
      <div className="flex flex-wrap items-center gap-3">
        <label className="btn sm ghost cursor-pointer focus-within:outline-2 focus-within:outline-offset-2"><ImagePlus size={16} aria-hidden />{proof ? 'Change the proof' : 'Upload your proof'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={upload} /></label>
        {proof ? <img src={`data:image/jpeg;base64,${proof}`} alt="Your proof" className="cb-photo h-24" /> : <span className="text-[13px]">A picture of your event enrollment, such as the registration, ticket or invitation with your name</span>}
      </div>
      <Field label="Link to the event (optional)"><input {...bind('link')} type="url" maxLength={500} placeholder="https://" /></Field>
    </> : <>
      <h2 className="cb-title">{word ? 'Search' : day ? `On ${fmtDay(day)}` : 'Coming up'}</h2>
      <label className="relative block"><span className="sr-only">Search the coming events</span><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input pl-10!" placeholder="Search the coming events" value={q} onChange={e => setQ(e.target.value)} /></label>
      <ul className="cb-list">{list.map(e => {
        const c = e.posted ? campus.find(x => x.id === e.id) : undefined, seats = c?.seats == null ? null : Math.max(0, c.seats - c.take_part)
        return <li key={e.id}><button type="button" onClick={() => choose(e)}><b>{e.title}</b><span>{e.start === e.end ? fmtShort(e.start!) : `${fmtShort(e.start!)} – ${fmtShort(e.end!)}`}{e.posted && ` · ${e.led_by}`}{c && isGoing(c) ? ' · you signed up' : seats !== null && ` · ${seats ? `${plural(seats, 'seat')} left` : 'full'}`}</span></button></li>
      })}{!list.length && <li className="py-3 text-sm">{day && !word ? 'Nothing is on that day.' : 'No coming event fits.'}</li>}</ul>
      <div className="flex flex-wrap items-center gap-4">
        <button type="button" className="btn sm" onClick={addOwn}>My event is not here</button>
        {day && !word && <button type="button" className="text-sm font-semibold underline" onClick={() => setDay('')}>Show all days</button>}
      </div>
    </>
  } else if (page === 1) {
    leftPage = <>
      <h2 className="cb-title">Which classes do I miss?</h2>
      {joins && <label className="opt"><input type="checkbox" checked={none} onChange={e => setNone(e.target.checked)} /><span><b>I miss no class</b><br /><small>The event is outside my class hours</small></span></label>}
      {!none && <>
        {courses.length === 0 && <p className="note">No courses have been added yet. Ask the academic office.</p>}
        {near.map(c => {
          const on = c.code in missed, asked = already.includes(c.code)
          return (
            <div key={c.code} className="opt flex-wrap">
              <label className="flex w-full cursor-pointer items-start gap-3">
                <input type="checkbox" checked={on} disabled={asked} onChange={e => setMissed(e.target.checked ? { ...missed, [c.code]: days } : Object.fromEntries(Object.entries(missed).filter(([k]) => k !== c.code)))} />
                <span><b>{c.name}</b><br /><small>{asked ? 'You already asked this teacher' : `${c.code} · ${c.faculty_name}${c.elective ? ' · Open elective' : ''}`}</small></span><em>{c.hours} h</em>
              </label>
              {on && days.length > 1 && days.length <= 14 && (
                <div className="flex w-full flex-wrap gap-1.5 pl-7.5" role="group" aria-label={`Days you miss ${c.name}`}>
                  {days.map(d => <button key={d} type="button" aria-pressed={missed[c.code].includes(d)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${missed[c.code].includes(d) ? 'border-green bg-green text-white' : 'border-line bg-surface'}`} onClick={() => toggle(c.code, d)}>{fmtDay(d)}</button>)}
                </div>
              )}
            </div>
          )
        })}
        {near.length < courses.length && <button type="button" className="justify-self-start text-sm font-semibold underline" onClick={() => setEvery(true)}>Show {courses.length - near.length} more subjects</button>}
      </>}
    </>
    rightPage = <>
      <h2 className="cb-title">A few details</h2>
      <div><p className="mb-2 text-sm font-semibold">What kind of event is it?</p><div className="flex flex-wrap gap-2">{KINDS.map(k => <button key={k.id} type="button" aria-pressed={k.id === kindId} className={`chip ${k.id === kindId ? 'on' : ''}`} onClick={() => setKind(k.id)}>{k.title}</button>)}</div></div>
      {elective && (known
        ? known.code !== elective.code && <p className="note">You had <b>{known.name}</b> before. Both teachers are told that you changed to <b>{elective.name}</b>.</p>
        : electives.length > 1 && <Field label="Did you change your open elective? Which one did you have before?"><select className="input" value={before} onChange={e => setBefore(e.target.value)}><option value="">I did not change it</option>{electives.filter(c => c.code !== elective.code).map(c => <option key={c.code} value={c.code}>{c.name}</option>)}</select></Field>)}
      {own && kindId === 'fest' && <p className="note">Only students on a festing team go to fests at other colleges. Your teacher sees whether you are on the list.</p>}
      {joins && post!.questions.map(x => {
        const box = { className: 'input', maxLength: 2000, value: answers[x.id] ?? '', onChange: (e: { target: { value: string } }) => setAnswers({ ...answers, [x.id]: e.target.value }) }
        return <Field key={x.id} label={x.required ? x.text : `${x.text} (optional)`}>{x.kind === 'long' ? <textarea {...box} rows={3} /> : x.kind === 'choice' ? <select className="input" value={box.value} onChange={box.onChange}><option value="">Choose</option>{x.options.map(o => <option key={o}>{o}</option>)}</select> : <input {...box} />}</Field>
      })}
      {!none && <Field label="Anything your teacher should know? (optional)"><textarea {...bind('note')} rows={4} maxLength={4000} /></Field>}
    </>
  } else {
    const people = [...new Set(courses.filter(c => codes.includes(c.code)).map(c => c.faculty_name))]
    leftPage = <>
      <h2 className="cb-title">Is everything right?</h2>
      <div className="cb-card">
        <h3 className="text-xl break-words">{name}</h3>
        <p className="text-sm">{fmtRange(f.date_from, f.date_to)}{time && ` · ${time}`}{own && f.host && ` · ${f.host}`}</p>
        {codes.length > 0 ? <ul className="mt-3">{courses.filter(c => codes.includes(c.code)).map(c => <li key={c.code} className="border-t border-line py-2 text-sm"><b>{c.name}</b><br />{c.faculty_name} · {missed[c.code].map(fmtShort).join(', ')}</li>)}</ul> : <p className="mt-3 text-sm">You miss no class.</p>}
        {proof && own && <img src={`data:image/jpeg;base64,${proof}`} alt="Your proof" className="cb-photo mt-2 h-28" />}
      </div>
      {!sent && <button type="button" className="justify-self-start text-sm font-semibold underline" onClick={() => go(0)}>Change something</button>}
    </>
    rightPage = sent ? <>
      <p className="cb-stamp" aria-hidden>Sent</p>
      <h2 className="cb-title" role="status">{sent.classes ? 'It is with your teachers' : 'You are taking part'}</h2>
      {sent.joined && <p className="flex items-start gap-2 text-sm"><Check size={18} className="flex-none text-good" aria-hidden /> Your place at {name} is taken.</p>}
      {sent.classes > 0 && <p className="text-sm">When a teacher accepts, the times of the class you miss and the activities to do instead come to <b>My plans</b>, and the bell tells you.</p>}
      <div className="flex flex-wrap gap-2.5">{sent.classes > 0 && <Link className="btn navy" to="/plans">Open my plans</Link>}<Link className={`btn ${sent.classes ? 'ghost' : 'navy'}`} to={post ? `/events/${post.id}` : '/calendar'}>{post ? 'See the event' : 'Back to the calendar'}</Link></div>
    </> : <>
      <h2 className="cb-title">What happens next</h2>
      {codes.length > 0 ? <>
        <ol className="cb-path">
          <li><b>{short ? 'As soon as possible' : `By ${fmtDate(addDays(f.date_from, -ASK_DAYS))}`}</b>{people.join(' and ')} {people.length === 1 ? 'accepts' : 'accept'} and {people.length === 1 ? 'gives' : 'give'} you activities</li>
          <li><b>{addDays(f.date_from, -SUBMIT_DAYS) <= meta.today ? 'Within 2 days of approval' : `By ${fmtDate(addDays(f.date_from, -SUBMIT_DAYS))}`}</b>You finish the activities and submit</li>
          <li><b>{fmtRange(f.date_from, f.date_to)}</b>You go</li>
        </ol>
        <p className="text-sm"><b>{codes.length} {codes.length === 1 ? 'class' : 'classes'}, {hours} hours</b> of study to cover.</p>
        {short && <p className="note r">This is less than a week away. Tell your teacher too, so there is time to approve.</p>}
      </> : <p className="text-sm">You miss no class, so no teacher has to approve. You get a reminder the day before.</p>}
      <button type="button" className="btn green justify-self-start" disabled={busy} onClick={send}><Send size={17} aria-hidden /> {busy ? 'Sending…' : codes.length ? 'Send to my teachers' : 'Take part'}</button>
    </>
  }

  return (
    <div ref={top} className="cb-desk">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <h1 className="cb-name">Event book</h1>
        <p className="max-w-[420px] text-sm text-white/90">Pick the event, tick the classes you miss, and send it to your teachers. A week before is best.</p>
      </header>
      <div className="cb-book">
        <nav className="cb-tabs" aria-label="Pages of the book">{TABS.map((t, i) => <button key={t} type="button" aria-current={i === page ? 'step' : undefined} disabled={i > reach || !!sent} onClick={() => go(i)}>{i < page ? <Check size={15} aria-label="Done:" /> : <span>{i + 1}</span>}{t}</button>)}</nav>
        <div className="cb-spread light">
          <div className="cb-page l"><div key={page} className={`cb-ink ${turning ? '' : 'in'}`}>{leftPage}</div></div>
          <div className="cb-page r"><div key={page} className={`cb-ink ${turning ? '' : 'in'}`}>{rightPage}</div></div>
          {turning && <div className={`cb-leaf ${turning}`} aria-hidden><i /><i /></div>}
        </div>
        <p className="cb-ribbon cb-hand" aria-hidden><span>{name || 'Where next?'}</span></p>
      </div>
      {!sent && (
        <footer className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <button type="button" className="btn sm cb-ghost" disabled={page === 0} onClick={() => go(page - 1)}><ArrowLeft size={16} aria-hidden /> Back</button>
          {page < 2 && <div className="flex flex-wrap items-center justify-end gap-x-4 gap-y-2"><span className="text-sm text-white" aria-live="polite">{missing[page][0]}</span><button type="button" className="btn sun" disabled={missing[page].length > 0} onClick={() => go(page + 1)}>Next page <ArrowRight size={17} aria-hidden /></button></div>}
        </footer>
      )}
    </div>
  )
}
