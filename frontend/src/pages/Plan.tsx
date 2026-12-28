import { CalendarCheck, Check, Search } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { Failed, Field, Head, Loading } from '../components/common'
import { PlanBoard, PlanTabs, isView } from '../components/PlanBoard'
import { useAct, useCourses, useEvents, useMe, useMeta, type CampusEvent, type Course, type Meta, type Req } from '../lib/api'
import { addDays, off, useCalendar, type CalEvent } from '../lib/calendar'
import { isGoing } from '../lib/campus'
import { ASK_DAYS, SUBMIT_DAYS, eventDays, fmtDate, fmtDay, fmtRange } from '../lib/utils'

const KINDS = [
  { id: 'sports', track: 'University sports', title: 'Sports', text: 'A match, trials or a tournament', pic: 'sport', tone: 'bg-[#dcefff]', find: /sport|match|tournament|cricket|football|basketball|volleyball|throwball|kabaddi|kho|badminton|chess|athlet|marathon|league/i },
  { id: 'fest', track: 'College fests', title: 'Fest', text: 'A cultural, management or inter-college fest', pic: 'fest', tone: 'bg-[#ffe3dc]', find: /fest|cultur|co-scholastic|competition|quiz|debate|dance|music/i },
  { id: 'field', track: 'Experiential learning', title: 'Field study', text: '', pic: 'field', tone: 'bg-[#dff0e3]', find: /visit|field|experiential|immersion|workshop/i },
  { id: 'work', track: 'Earn While You Learn', title: 'Earn While You Learn', text: '', pic: 'work', tone: 'bg-[#ffeeb8]', find: /incubat|earn|venture|startup/i },
]
const Step = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="card grid gap-4"><h3 className="flex items-center gap-2.5"><span className="num">{n}</span>{title}</h3>{children}</section>
)

/** An event a student can plan for: on the college calendar, or posted by a forum. */
type Choice = CalEvent & { posted?: boolean }
const posted = (e: CampusEvent, meta: Meta): Choice => ({
  id: e.id, title: e.title, category: `${e.kind}, ${meta.event_kinds[e.kind] ?? ''}`, description: '', start: e.date_from, end: e.date_to, semester: '', led_by: e.organiser, coordinator: '', team: '', date_status: '',
  status: e.status === 'open' ? 'Planned' : 'Cancelled', mine: e.for_me || isGoing(e), posted: true,
})
const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

/** `/plan` is the student's form. Staff and forums see everyone's plans there: by faculty, by student and by forum. */
export default function Plan() {
  const { data: me } = useMe()
  const [params] = useSearchParams()
  const by = params.get('by')
  if (!me) return null
  if (me.role === 'forum') return <PlanBoard me={me} by={by === 'student' ? by : 'forum'} />
  if (me.role !== 'student') return <PlanBoard me={me} by={isView(by) ? by : 'faculty'} />
  if (by === 'student') return <Navigate to="/plans" replace />
  return isView(by) ? <PlanBoard me={me} by={by} /> : <PlanForm />
}

function PlanForm() {
  const meta = useMeta(), courses = useCourses(), events = useCalendar(), campus = useEvents()
  const [from] = useSearchParams()
  const failed = [meta, courses, events, campus].find(q => q.isError)
  if (failed) return <Failed error={failed.error!} retry={() => { meta.refetch(); courses.refetch(); events.refetch(); campus.refetch() }} />
  if (!meta.data || !courses.data || !events.data || !campus.data) return <Loading />
  const all: Choice[] = [...events.data, ...campus.data.map(e => posted(e, meta.data))].filter(e => e.mine && e.start && e.end! >= meta.data.today && !off(e))
  const event = all.find(e => e.id === from.get('event')) ?? null
  // The same event can be on the college calendar and be posted by its forum. One line is enough.
  const twin = (e: Choice) => !e.posted && all.some(x => x.posted && plain(x.title) === plain(e.title) && x.start! <= e.end! && e.start! <= x.end!)
  const open = all.filter(e => e === event || !twin(e)).sort((a, b) => a.start!.localeCompare(b.start!))
  const kind = KINDS.find(k => k.id === from.get('for')) ?? (event && KINDS.find(k => k.find.test(`${event.title} ${event.category}`)))
  return <Planner key={from.toString()} meta={meta.data} courses={courses.data} open={open} start={event} startKind={kind?.id ?? (event ? 'fest' : '')} />
}

function Planner({ meta, courses, open, start, startKind }: { meta: Meta; courses: Course[]; open: Choice[]; start: Choice | null; startKind: string }) {
  const act = useAct<Req[]>()
  const navigate = useNavigate()
  const first = (e: CalEvent) => (e.start! < meta.today ? meta.today : e.start!)
  const [kindId, setKind] = useState(startKind)
  const [event, setEvent] = useState<Choice | null>(start)
  const [own, setOwn] = useState(false)
  const [f, setF] = useState({ event: '', host: '', link: '', note: '', date_from: start ? first(start) : '', date_to: start?.end ?? '' })
  const [missed, setMissed] = useState<Record<string, string[]>>({})
  const [q, setQ] = useState('')
  const [all, setAll] = useState(false)
  const [every, setEvery] = useState(false)   // subjects of other semesters too
  const kind = KINDS.find(k => k.id === kindId)

  const dates = (date_from: string, date_to: string) => {
    setF(p => ({ ...p, date_from, date_to }))
    setMissed(m => Object.fromEntries(Object.keys(m).map(c => [c, eventDays(date_from, date_to)])))   // new dates, so every day counts again
  }
  const choose = (e: Choice) => { setEvent(e); setOwn(false); dates(first(e), e.end!) }
  const days = eventDays(f.date_from, f.date_to)
  const fitting = open.filter(e => kind?.find.test(`${e.title} ${e.category}`))
  const wide = all || !!q.trim() || !fitting.length
  const list = (wide ? open : fitting).filter(e => `${e.title} ${e.led_by}`.toLowerCase().includes(q.trim().toLowerCase()))
  const picked = event || own
  const codes = Object.keys(missed)
  const near = courses.filter(c => every || c.mine !== false || c.code in missed)
  const hours = courses.filter(c => codes.includes(c.code)).reduce((a, c) => a + c.hours, 0)
  const missing = [
    !kind && 'Choose sports or fest', kind && !picked && 'Choose the event', own && !f.event.trim() && 'Write the name of the event',
    picked && !days.length && 'Choose the dates', !codes.length && 'Tick the classes you will miss',
    codes.some(c => !missed[c].length) && 'Choose at least one day for each class',
  ].filter(Boolean) as string[]
  const short = !!f.date_from && f.date_from < addDays(meta.today, ASK_DAYS)
  const toggle = (code: string, day: string) => setMissed({ ...missed, [code]: missed[code].includes(day) ? missed[code].filter(d => d !== day) : [...missed[code], day].sort() })

  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <PlanTabs on="/plan" />
      <Head kicker="Plan my absence" title="Where are you going?" sub="Your teacher gets this at once. Send it at least a week before the event." />
      <form className="mt-7 grid items-start gap-5 lg:grid-cols-[1.6fr_1fr]" onSubmit={e => {
        e.preventDefault()
        act.mutate({
          path: '/requests', done: 'Sent to your teachers', body: {
            track: kind!.track, event_id: event?.id ?? '', event: event ? '' : f.event, host: event ? '' : f.host, link: event ? '' : f.link, note: f.note,
            date_from: f.date_from, date_to: f.date_to, courses: codes.map(code => ({ code, days: missed[code] })),
          },
        }, { onSuccess: () => navigate('/plans') })
      }}>
        <div className="grid min-w-0 gap-5">
          <Step n={1} title="What are you going for?">
            <div className="grid gap-3 sm:grid-cols-2">
              {KINDS.slice(0, 2).map(k => (
                <button key={k.id} type="button" aria-pressed={k.id === kindId} onClick={() => setKind(k.id)} className={`flex items-center gap-4 rounded-2xl border-2 p-4 text-left ${k.tone} ${k.id === kindId ? 'border-navy' : 'border-transparent'}`}>
                  <img src={`/art/${k.pic}.webp`} alt="" className="h-20 w-18 rounded-t-full rounded-b-lg object-cover" /><span><b className="font-display text-xl font-extrabold text-navy">{k.title}</b><span className="block text-sm">{k.text}</span></span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-muted">Something else?</span>
              {KINDS.slice(2).map(k => <button key={k.id} type="button" aria-pressed={k.id === kindId} className={`chip ${k.id === kindId ? 'on' : ''}`} onClick={() => setKind(k.id)}>{k.title}</button>)}
            </div>
          </Step>

          {kind && (
            <Step n={2} title="Which event?">
              {event ? (
                <div className="note g flex flex-wrap items-center justify-between gap-3">
                  <span><b className="text-base">{event.title}</b><br />{fmtRange(event.start!, event.end!)}<br /><span className="mt-1 inline-flex items-center gap-1.5 font-semibold text-green"><CalendarCheck size={15} aria-hidden /> {event.posted ? `Posted by ${event.led_by}` : 'On the college calendar, so the event is already approved'}</span></span>
                  <button type="button" className="btn sm ghost" onClick={() => setEvent(null)}>Change</button>
                </div>
              ) : own ? (
                <>
                  <p className="text-sm">Add the event yourself. Your teacher will check it. <button type="button" className="font-semibold underline" onClick={() => setOwn(false)}>Choose from the list of events</button></p>
                  <Field label="Name of the event"><input className="input" required maxLength={160} placeholder="e.g. Inter-college management fest" value={f.event} onChange={e => setF({ ...f, event: e.target.value })} /></Field>
                  <Field label="Which college or organiser is holding it? (optional)"><input className="input" maxLength={160} value={f.host} onChange={e => setF({ ...f, host: e.target.value })} /></Field>
                  <Field label="Link to the invitation or poster (optional)"><input className="input" type="url" maxLength={500} placeholder="https://" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} /></Field>
                </>
              ) : (
                <>
                  <label className="relative"><span className="sr-only">Search the coming events</span><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input pl-10!" placeholder="Search the coming events" value={q} onChange={e => setQ(e.target.value)} /></label>
                  <ul className="max-h-80 overflow-y-auto">
                    {list.map(e => <li key={e.id}><button type="button" className="flex w-full flex-wrap items-baseline justify-between gap-x-4 border-b border-line px-1 py-3 text-left text-sm hover:bg-paper" onClick={() => choose(e)}><b className="min-w-0">{e.title}</b><span className="text-muted">{fmtRange(e.start!, e.end!)}{e.posted && ` · ${e.led_by}`}</span></button></li>)}
                    {!list.length && <li className="py-2 text-sm text-muted">No coming event matches.</li>}
                  </ul>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" className="btn sm" onClick={() => { setOwn(true); dates('', '') }}>My event is not here. Add it</button>
                    {!wide && fitting.length < open.length && <button type="button" className="text-sm font-semibold underline" onClick={() => setAll(true)}>Show all {open.length} coming events</button>}
                  </div>
                </>
              )}
              {picked && !(event && event.start === event.end) && (
                <div className="two">
                  <Field label="First day"><input className="input" type="date" required min={event?.start ?? undefined} max={event?.end ?? undefined} value={f.date_from} onChange={e => dates(e.target.value, f.date_to < e.target.value ? e.target.value : f.date_to)} /></Field>
                  <Field label="Last day"><input className="input" type="date" required min={f.date_from || undefined} max={event?.end ?? undefined} value={f.date_to} onChange={e => dates(f.date_from, e.target.value)} /></Field>
                </div>
              )}
            </Step>
          )}

          {picked && days.length > 0 && (
            <Step n={3} title="Which classes will you miss?">
              {courses.length === 0 && <p className="note">No courses have been added yet. Ask the academic office.</p>}
              {near.map(c => {
                const on = c.code in missed
                return (
                  <div key={c.code} className="opt flex-wrap">
                    <label className="flex w-full cursor-pointer items-start gap-3">
                      <input type="checkbox" checked={on} onChange={e => setMissed(e.target.checked ? { ...missed, [c.code]: days } : Object.fromEntries(Object.entries(missed).filter(([k]) => k !== c.code)))} />
                      <span><b>{c.name}</b><br /><small>{c.code} · {c.faculty_name}</small></span><em>{c.hours} h to cover</em>
                    </label>
                    {on && days.length > 1 && days.length <= 14 && (
                      <div className="flex w-full flex-wrap gap-1.5 pl-7.5" role="group" aria-label={`Days you miss ${c.name}`}>
                        {days.map(d => <button key={d} type="button" aria-pressed={missed[c.code].includes(d)} className={`rounded-full border px-3 py-1 text-xs font-semibold ${missed[c.code].includes(d) ? 'border-green bg-green text-white' : 'border-line bg-white'}`} onClick={() => toggle(c.code, d)}>{fmtDay(d)}</button>)}
                      </div>
                    )}
                  </div>
                )
              })}
              {near.length < courses.length && <button type="button" className="justify-self-start text-sm font-semibold underline" onClick={() => setEvery(true)}>Show {courses.length - near.length} more from other semesters</button>}
              <Field label="Anything your teacher should know? (optional)"><textarea className="input" rows={2} maxLength={4000} value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
            </Step>
          )}
        </div>

        <aside className="rounded-[22px] bg-sun p-6 lg:sticky lg:top-24">
          <h3>What happens next</h3>
          {days.length > 0 ? (
            <ol className="mt-3 grid gap-2.5 text-sm">
              <li><b>{short ? 'As soon as possible' : `By ${fmtDate(addDays(f.date_from, -ASK_DAYS))}`}</b><br />Your teacher approves and gives you activities</li>
              <li><b>{addDays(f.date_from, -SUBMIT_DAYS) <= meta.today ? 'Within 2 days of approval' : `By ${fmtDate(addDays(f.date_from, -SUBMIT_DAYS))}`}</b><br />You finish the activities and submit</li>
              <li><b>{fmtRange(f.date_from, f.date_to)}</b><br />You go</li>
            </ol>
          ) : <p className="mt-2 text-sm">Your teacher approves a week before. You submit the work 2 days before. Then you go.</p>}
          {short && <p className="note r mt-3">This is less than a week away. Tell your teacher too, so there is time to approve.</p>}
          {codes.length > 0 && <p className="mt-4 text-sm"><b>{codes.length} {codes.length === 1 ? 'class' : 'classes'}, {hours} hours</b> of study to cover.</p>}
          <ul className="mt-3 mb-4 text-sm">{missing.length ? missing.map(t => <li key={t}>○ {t}</li>) : <li className="flex items-center gap-1.5 font-semibold"><Check size={16} aria-hidden /> Ready to send</li>}</ul>
          <button className="btn navy" disabled={missing.length > 0 || act.isPending}>Send to my teachers</button>
        </aside>
      </form>
    </div></section>
  )
}
