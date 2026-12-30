import { CalendarPlus, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Failed, Field, Head, Loading, Modal, NoteBox } from '../components/common'
import { EventTabs } from '../components/EventTabs'
import { GlassCalendar } from '../components/GlassCalendar'
import { UploadButton, UploadErrors } from '../components/Upload'
import { useAct, useMe, useMeta } from '../lib/api'
import { addDays, eventStatuses, googleLink, off, roleLine, useAllEvents, useFeed, useMyRoles, useUpload, type CalEvent } from '../lib/calendar'
import { fmtDate, fmtMonth, fmtRange, fmtShort, plural, shiftMonth } from '../lib/utils'

const blank: Omit<CalEvent, 'id' | 'mine' | 'change' | 'added_by'> = { title: '', category: '', description: '', start: '', end: '', semester: 'All', led_by: '', coordinator: '', team: '', date_status: '', status: 'Planned', remarks: '' }
const palette = ['bg-tint-sky', 'bg-tint-sun', 'bg-tint-green', 'bg-tint-coral', 'bg-tint-violet', 'bg-tint-sand']
const when = (e: CalEvent) => (e.start ? fmtRange(e.start, e.end ?? e.start) : 'Date to be announced')
const forSemester = (e: CalEvent, s: string) => !s || !e.semester || e.semester === 'All' || e.semester.split(/\D+/).includes(s)

export function MyRoles() {
  const { data: me } = useMe()
  const roles = useMyRoles()
  if (me?.role !== 'student' || !roles.data?.length) return null
  return (
    <div className="card mt-6">
      <h3>My committees and forums</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roles.data.map(r => <li key={r.id} className="rounded-2xl bg-paper p-4"><b className="text-head">{r.group}</b><div className="text-sm">{roleLine(r)}</div></li>)}
      </ul>
    </div>
  )
}

/** What is on today, was on yesterday, and is on this week, Monday to Sunday. */
function Now({ events, today, onOpen }: { events: CalEvent[]; today: string; onOpen: (id: string) => void }) {
  const [more, setMore] = useState('')
  const monday = addDays(today, -((new Date(today + 'T00:00Z').getUTCDay() + 6) % 7))
  const yesterday = addDays(today, -1), sunday = addDays(monday, 6)
  // One-day events first; long-running ones, such as assessments, after them.
  const between = (a: string, b: string) => events.filter(e => e.start && e.start <= b && e.end! >= a).sort((x, y) => Number(x.start! < a) - Number(y.start! < a) || x.start!.localeCompare(y.start!))
  const boxes: [string, string, CalEvent[], string][] = [
    ['Today', fmtDate(today), between(today, today), 'bg-sun'],
    ['Yesterday', fmtDate(yesterday), between(yesterday, yesterday), 'bg-surface'],
    ['This week', fmtRange(monday, sunday), between(monday, sunday), 'bg-surface'],
  ]
  const next = events.find(e => e.start && e.start > sunday && !off(e))
  return (
    <div className="grid min-w-0 items-start gap-4 md:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
      {boxes.map(([label, dates, list, tone]) => (
        <section key={label} aria-label={label} className={`min-w-0 rounded-[22px] p-5 ${tone}`}>
          <div className="flex items-baseline justify-between gap-2"><h3>{label}</h3><span className="text-xs">{dates}</span></div>
          <ul className="mt-2">{list.slice(0, more === label ? undefined : 5).map(e => (
            <li key={e.id}><button className="w-full border-t border-head/10 py-2 text-left text-sm" onClick={() => onOpen(e.id)}>
              <b className={off(e) ? 'line-through' : ''}>{e.title}</b>
              <span className="block text-xs">{off(e) ? e.status : e.start === e.end ? (label === 'This week' ? fmtShort(e.start!) : e.led_by) : `${fmtShort(e.start!)} – ${fmtShort(e.end!)}`}</span>
            </button></li>
          ))}</ul>
          {list.length > 5 && <button className="mt-1 text-[13px] font-semibold underline" onClick={() => setMore(more === label ? '' : label)}>{more === label ? 'Show fewer' : `Show all ${list.length}`}</button>}
          {list.length === 0 && <p className="text-sm">{label === 'Yesterday' ? 'Nothing was on.' : 'Nothing on.'}</p>}
          {label === 'This week' && next && <p className="mt-3 text-xs">Next: <button className="font-semibold underline" onClick={() => onOpen(next.id)}>{next.title}</button>, {fmtShort(next.start!)}</p>}
        </section>
      ))}
    </div>
  )
}

function Subscribe({ onClose }: { onClose: () => void }) {
  const feed = useFeed()
  const url = feed.data && location.origin + feed.data.path
  const local = ['localhost', '127.0.0.1'].includes(location.hostname)
  const { data: meta } = useMeta()
  return (
    <Modal title="Add all events to Google Calendar" onClose={onClose}>
      <div className="grid gap-4 text-sm">
        <p>Google Calendar opens and asks you to add the calendar. Choose <b>Add</b>. New events and changed dates then arrive by themselves, though Google can take up to a day to show them.</p>
        {feed.isError && <p className="note r" role="alert">{feed.error.message}</p>}
        {meta?.demo && <p className="note">Sample accounts cannot be connected to Google Calendar. Sign in with your own account to add the real events.</p>}
        {local && !meta?.demo && <p className="note">This works only on the online site. Google cannot reach a site running on your own computer.</p>}
        {url && !meta?.demo && (
          <>
            <a className="btn justify-self-start" target="_blank" rel="noreferrer" href={'https://calendar.google.com/calendar/render?cid=' + encodeURIComponent(url.replace(/^https?:/, 'webcal:'))}><CalendarPlus size={17} /> Open Google Calendar</a>
            <Field label="For Outlook or an iPhone, subscribe with this link"><input className="input" readOnly value={url} onFocus={e => e.target.select()} /></Field>
            <button className="btn sm ghost justify-self-start" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success('Link copied'), () => toast.error('Select the link and copy it.'))}>Copy link</button>
            <p className="text-muted">The link is yours. Anyone who has it can read the calendar, so do not post it publicly.</p>
          </>
        )}
      </div>
    </Modal>
  )
}

function EventForm({ event, day = '', by = '', onClose }: { event: CalEvent | null; day?: string; by?: string; onClose: () => void }) {
  const act = useAct()
  const [f, setF] = useState(() => {
    const { id: _, mine: __, change: ___, added_by: ____, ...rest } = event ?? { id: '', mine: true, change: true, added_by: '', ...blank, start: day, end: day, coordinator: by }
    return { ...rest, start: rest.start ?? '', end: rest.end ?? '' }
  })
  const bind = (k: keyof typeof f, max = 300) => ({ className: 'input', maxLength: max, value: f[k] ?? '', onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <Modal title={event ? 'Edit event' : 'Add an event'} onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        act.mutate({ path: '/calendar' + (event ? `/${encodeURIComponent(event.id)}` : ''), method: event ? 'PUT' : 'POST', body: { ...f, start: f.start || null, end: f.end || null }, done: 'Event saved' }, { onSuccess: onClose })
      }}>
        <Field label="Event"><input {...bind('title')} required /></Field>
        <div className="two">
          <Field label="Starts (leave empty if not fixed)"><input {...bind('start')} type="date" required={!!f.end} /></Field>
          <Field label="Ends"><input {...bind('end')} type="date" min={f.start || undefined} /></Field>
        </div>
        <div className="two">
          <Field label="Status"><select {...bind('status')}>{eventStatuses.map(s => <option key={s}>{s}</option>)}</select></Field>
          <Field label="Date status"><input {...bind('date_status')} placeholder="Confirmed or Tentative" /></Field>
        </div>
        <div className="two"><Field label="Category"><input {...bind('category')} /></Field><Field label="Semester"><input {...bind('semester')} placeholder="All, or 2, 4, 6" /></Field></div>
        <div className="two"><Field label="Led by"><input {...bind('led_by')} /></Field><Field label="Coordinator"><input {...bind('coordinator')} /></Field></div>
        <Field label="Student team"><input {...bind('team')} /></Field>
        <Field label="About the event"><textarea {...bind('description', 4000)} rows={3} /></Field>
        <Field label="Staff notes (students do not see this)"><textarea {...bind('remarks', 4000)} rows={2} /></Field>
        <button className="btn justify-self-start" disabled={act.isPending}>Save event</button>
      </form>
    </Modal>
  )
}

function EventView({ event: e, student, today, onEdit, onClose }: { event: CalEvent; student: boolean; today: string; onEdit: () => void; onClose: () => void }) {
  const act = useAct()
  const facts: [string, string | undefined][] = [['Category', e.category], ['Semester', e.semester], ['Led by', e.led_by], ['Coordinator', e.coordinator], ['Student team', e.team], ['Added by', e.added_by]]
  return (
    <Modal title={e.title} onClose={onClose}>
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><b className="text-base">{when(e)}</b><span className="badge">{e.status}</span>{e.start && /tentative/i.test(e.date_status) && <span className="badge requested">Date may change</span>}</div>
        {e.description && !/^as listed in/i.test(e.description) && <p className="whitespace-pre-line">{e.description}</p>}
        <dl className="grid gap-3 sm:grid-cols-2">{facts.map(([k, v]) => v && <div key={k}><dt className="text-xs font-semibold text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
        <NoteBox title="Staff notes">{e.remarks}</NoteBox>
        {e.start && !off(e) && <a className="btn sm justify-self-start" href={googleLink(e)} target="_blank" rel="noreferrer"><CalendarPlus size={15} /> Add to Google Calendar</a>}
        {student && e.mine && e.start && e.end! >= today && !off(e) && <Link className="btn justify-self-start" to={`/absence?event=${encodeURIComponent(e.id)}`}>I want to go. Open the event book</Link>}
        {e.change && (
          <div className="flex gap-2.5">
            <button className="btn sm" onClick={onEdit}>Edit</button>
            <button className="btn sm ghost" disabled={act.isPending} onClick={() => confirm(`Delete “${e.title}”?`) && act.mutate({ path: `/calendar/${encodeURIComponent(e.id)}`, method: 'DELETE', done: 'Event deleted' }, { onSuccess: onClose })}>Delete</button>
          </div>
        )}
      </div>
    </Modal>
  )
}

type Imported = { added: number; updated: number; kept: number; errors: string[] }

export default function EventsCalendar() {
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const events = useAllEvents()
  const navigate = useNavigate()
  const file = useUpload<Imported>('/admin/calendar/import', r => `${plural(r.added, 'event')} added, ${r.updated} updated${r.kept ? `, ${r.kept} edited here and left alone` : ''}`)
  const [picked, setPicked] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [semester, setSemester] = useState('')
  // The open event is part of the address, so a notification can lead straight to it.
  const [params, setParams] = useSearchParams()
  const open = params.get('event')
  const setOpen = (id: string | null) => { const link = events.data?.find(e => e.id === id)?.link; return link ? navigate(link) : setParams(id ? { event: id } : {}, { replace: true }) }
  const [view, setView] = useState(localStorage.getItem('calendar-view') === 'list' ? 'list' : 'month')
  const show = (v: string) => { setView(v); localStorage.setItem('calendar-view', v) }   // each person's own choice is kept
  const [form, setForm] = useState<CalEvent | { day: string } | null>(null)
  const [subscribe, setSubscribe] = useState(false)
  if (events.isError) return <Failed error={events.error!} retry={events.refetch} />
  if (!events.data || !meta) return <Loading />

  const admin = me?.role === 'admin', student = me?.role === 'student'
  const all = events.data
  const categories = [...new Set(all.map(e => e.category).filter(Boolean))].sort()
  const tone = (e: CalEvent) => palette[Math.max(0, categories.indexOf(e.category)) % palette.length]
  const shown = all.filter(e => (!category || e.category === category) && forSemester(e, semester) && `${e.title} ${e.led_by} ${e.coordinator} ${e.team}`.toLowerCase().includes(q.trim().toLowerCase()))
  // Open on the month of the next event, so the page is not empty between semesters.
  const next = all.find(e => e.end && e.end >= meta.today)?.start?.slice(0, 7)
  const now = meta.today.slice(0, 7)
  const month = picked || (next && next > now ? next : now)
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const inMonth = shown.filter(e => e.start && e.start.slice(0, 7) <= month && e.end!.slice(0, 7) >= month)
  const length = (e: CalEvent) => Date.parse(e.end!) - Date.parse(e.start!)
  const undated = shown.filter(e => !e.start)
  const current = all.find(e => e.id === open)
  const Row = ({ e }: { e: CalEvent }) => (
    <li><button className="flex w-full flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-line py-3 text-left text-sm hover:bg-paper" onClick={() => setOpen(e.id)}>
      <span className="w-44 shrink-0 text-muted">{when(e)}</span><b className={`min-w-0 flex-1 basis-56 ${off(e) ? 'line-through' : ''}`}>{e.title}</b>
      <span className={`rounded-md px-2 py-0.5 text-xs ${tone(e)}`}>{e.category}</span>{e.status !== 'Planned' && <span className="badge">{e.status}</span>}
    </button></li>
  )

  // Everything from today on, month by month, for people who would rather read a list.
  const coming = shown.filter(e => e.start && e.end! >= meta.today), begins = (e: CalEvent) => (e.start! < meta.today ? meta.today : e.start!).slice(0, 7)
  const List = () => (
    <>
      {[...new Set(coming.map(begins))].sort().map(at => <section key={at} className="mb-6"><h3>{fmtMonth(at)}</h3><ul>{coming.filter(e => begins(e) === at).map(e => <Row key={e.id} e={e} />)}</ul></section>)}
      {!coming.length && <p className="text-sm text-muted">Nothing is coming up{all.length ? ' that fits' : ' yet'}.</p>}
    </>
  )

  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <EventTabs />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Head kicker="BBA Lalbagh Campus" title="BBA event calendar" sub="Everything happening this semester, from the college and from every forum. Select an event to see more." />
        <div className="flex flex-wrap gap-2.5"><button className="btn sm sun" onClick={() => setSubscribe(true)}><CalendarPlus size={15} /> Add all to Google Calendar</button>{me?.role === 'forum' && <Link className="btn sm" to="/events/new"><Plus size={15} /> Add our event</Link>}{(admin || me?.role === 'faculty') && <button className="btn sm" onClick={() => setForm({ day: meta.today })}><Plus size={15} /> Add an event</button>}{admin && <><UploadButton label="Upload calendar (Excel)" busy={file.busy} onFile={file.send} /></>}</div>
      </div>
      <UploadErrors errors={file.errors} />
      {me?.role === 'forum' && params.has('add') && <p className="note mt-5 max-w-2xl"><b>Is your event missing?</b> Choose the day in the calendar below, then press <b>New event</b>. You see what else is on that day before you decide.</p>}
      {student && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-navy p-6 text-white">
          <div><h3 className="text-2xl text-white">Going for something?</h3><p className="text-[#c3cbe2]">Tell your teachers a week before, and miss nothing.</p></div>
          <div className="flex flex-wrap gap-2.5"><Link className="btn sun" to="/absence?for=sports">Sports</Link><Link className="btn sun" to="/absence?for=fest">Fest</Link><Link className="btn ghost border-white! text-white!" to="/absence">Something else</Link></div>
        </div>
      )}
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
        <GlassCalendar events={all} today={meta.today} onOpen={setOpen} onSubscribe={() => setSubscribe(true)}
          onAdd={student ? undefined : day => (me?.role === 'forum' ? navigate(`/events/new?day=${day}`) : setForm({ day }))} />
        <Now events={all} today={meta.today} onOpen={setOpen} />
      </div>
      <div className="card mt-6">
        <div className="two mb-5">
          <input className="input" aria-label="Search events" placeholder="Search event, team or coordinator" value={q} onChange={e => setQ(e.target.value)} />
          <select className="input" aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
          <select className="input" aria-label="Semester" value={semester} onChange={e => setSemester(e.target.value)}><option value="">All semesters</option>{[1, 2, 3, 4, 5, 6].map(s => <option key={s} value={s}>Semester {s}</option>)}</select>
        </div>
        <div className="mb-5 flex gap-2" role="group" aria-label="How to show the events">{[['month', 'Month'], ['list', 'List']].map(([k, label]) => <button key={k} className={`chip ${view === k ? 'on' : ''}`} aria-pressed={view === k} onClick={() => show(k)}>{label}</button>)}</div>
        {view === 'list' ? <List /> : <>
        <div className="mb-4 flex items-center justify-between">
          <button className="rounded-full p-2 hover:bg-paper" aria-label="Previous month" onClick={() => setPicked(shiftMonth(month, -1))}><ChevronLeft /></button>
          <h3 aria-live="polite">{fmtMonth(month)} · {plural(inMonth.length, 'event')}</h3>
          <button className="rounded-full p-2 hover:bg-paper" aria-label="Next month" onClick={() => setPicked(shiftMonth(month, 1))}><ChevronRight /></button>
        </div>
        <div className="hidden grid-cols-7 gap-1 md:grid">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="pb-1 text-center text-xs font-bold text-muted">{d}</div>)}
          {Array.from({ length: days }, (_, i) => {
            const date = `${month}-${String(i + 1).padStart(2, '0')}`
            // Short events first, so a term-long assessment does not hide what is on that day.
            const list = inMonth.filter(e => e.start! <= date && e.end! >= date).sort((a, b) => length(a) - length(b))
            return (
              <div key={date} style={i ? undefined : { gridColumnStart: lead + 1 }} className={`min-h-28 min-w-0 rounded-xl border p-1.5 ${date === meta.today ? 'border-2 border-head' : 'border-line'}`}>
                <div className="text-xs font-semibold">{i + 1}</div>
                {list.slice(0, 3).map(e => <button key={e.id} title={e.title} onClick={() => setOpen(e.id)} className={`mt-1 block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] ${tone(e)} ${off(e) ? 'line-through' : ''}`}>{e.title}</button>)}
                {list.length > 3 && <div className="mt-0.5 text-[11px] text-muted">and {list.length - 3} more below</div>}
              </div>
            )
          })}
        </div>
        <ul className="md:mt-6">{inMonth.map(e => <Row key={e.id} e={e} />)}</ul>
        {inMonth.length === 0 && <p className="mt-3 text-sm text-muted">{all.length ? 'No events match in this month.' : admin ? 'No events yet. Upload the calendar workbook to fill this page.' : 'No events have been added yet.'}</p>}
        </>}
      </div>
      {undated.length > 0 && <div className="card mt-6"><h3>Dates to be announced · {undated.length}</h3><ul className="mt-2">{undated.map(e => <Row key={e.id} e={e} />)}</ul></div>}
      {subscribe && <Subscribe onClose={() => setSubscribe(false)} />}
      {current && !form && <EventView event={current} student={student} today={meta.today} onEdit={() => setForm(current)} onClose={() => setOpen(null)} />}
      {form && <EventForm event={'day' in form ? null : form} day={'day' in form ? form.day : ''} by={me?.role === 'faculty' ? me.name : ''} onClose={() => { setForm(null); setOpen(null) }} />}
    </div></section>
  )
}
