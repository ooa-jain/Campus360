import { ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { useState } from 'react'
import { Failed, Field, Head, Loading, Modal, NoteBox } from '../components/common'
import { UploadButton, UploadErrors } from '../components/Upload'
import { useAct, useMe, useMeta } from '../lib/api'
import { eventStatuses, roleLine, useCalendar, useMyRoles, useUpload, type CalEvent } from '../lib/calendar'
import { fmtMonth, fmtRange, plural, shiftMonth } from '../lib/utils'

const blank: Omit<CalEvent, 'id'> = { title: '', category: '', description: '', start: '', end: '', semester: 'All', led_by: '', coordinator: '', team: '', date_status: '', status: 'Planned', remarks: '' }
const palette = ['bg-[#dcefff]', 'bg-[#ffeeb8]', 'bg-[#dff0e3]', 'bg-[#ffe3dc]', 'bg-[#e9e2f7]', 'bg-[#ebe8df]']
const when = (e: CalEvent) => (e.start ? fmtRange(e.start, e.end ?? e.start) : 'Date to be announced')
const off = (e: CalEvent) => ['Postponed', 'Cancelled'].includes(e.status)
const forSemester = (e: CalEvent, s: string) => !s || !e.semester || e.semester === 'All' || e.semester.split(/\D+/).includes(s)

export function MyRoles() {
  const { data: me } = useMe()
  const roles = useMyRoles()
  if (me?.role !== 'student' || !roles.data?.length) return null
  return (
    <div className="card mt-6">
      <h3>My committees and forums</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {roles.data.map(r => <li key={r.id} className="rounded-2xl bg-paper p-4"><b className="text-navy">{r.group}</b><div className="text-sm">{roleLine(r)}</div></li>)}
      </ul>
    </div>
  )
}

function EventForm({ event, onClose }: { event: CalEvent | null; onClose: () => void }) {
  const act = useAct()
  const [f, setF] = useState(() => {
    const { id: _, ...rest } = event ?? { id: '', ...blank }
    return { ...rest, start: rest.start ?? '', end: rest.end ?? '' }
  })
  const bind = (k: keyof typeof f, max = 300) => ({ className: 'input', maxLength: max, value: f[k] ?? '', onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <Modal title={event ? 'Edit event' : 'Add an event'} onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => {
        e.preventDefault()
        act.mutate({ path: '/admin/calendar' + (event ? `/${encodeURIComponent(event.id)}` : ''), method: event ? 'PUT' : 'POST', body: { ...f, start: f.start || null, end: f.end || null }, done: 'Event saved' }, { onSuccess: onClose })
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

function EventView({ event: e, admin, onEdit, onClose }: { event: CalEvent; admin: boolean; onEdit: () => void; onClose: () => void }) {
  const act = useAct()
  const facts: [string, string | undefined][] = [['Category', e.category], ['Semester', e.semester], ['Led by', e.led_by], ['Coordinator', e.coordinator], ['Student team', e.team]]
  return (
    <Modal title={e.title} onClose={onClose}>
      <div className="grid gap-4 text-sm">
        <div className="flex flex-wrap items-center gap-2"><b className="text-base">{when(e)}</b><span className="badge">{e.status}</span>{e.start && /tentative/i.test(e.date_status) && <span className="badge requested">Date may change</span>}</div>
        {e.description && !/^as listed in/i.test(e.description) && <p className="whitespace-pre-line">{e.description}</p>}
        <dl className="grid gap-3 sm:grid-cols-2">{facts.map(([k, v]) => v && <div key={k}><dt className="text-xs font-semibold text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>
        <NoteBox title="Staff notes">{e.remarks}</NoteBox>
        {admin && (
          <div className="flex gap-2.5">
            <button className="btn sm" onClick={onEdit}>Edit</button>
            <button className="btn sm ghost" disabled={act.isPending} onClick={() => confirm(`Delete “${e.title}”?`) && act.mutate({ path: `/admin/calendar/${encodeURIComponent(e.id)}`, method: 'DELETE', done: 'Event deleted' }, { onSuccess: onClose })}>Delete</button>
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
  const events = useCalendar()
  const file = useUpload<Imported>('/admin/calendar/import', r => `${plural(r.added, 'event')} added, ${r.updated} updated${r.kept ? `, ${r.kept} edited here and left alone` : ''}`)
  const [picked, setPicked] = useState('')
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [semester, setSemester] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [form, setForm] = useState<CalEvent | 'new' | null>(null)
  if (events.isError) return <Failed error={events.error} retry={events.refetch} />
  if (!events.data || !meta) return <Loading />

  const admin = me?.role === 'admin'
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

  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Head kicker="BBA Lalbagh Campus" title="Calendar of events" sub="Everything happening this semester. Select an event to see who is leading it." />
        {admin && <div className="flex flex-wrap gap-2.5"><button className="btn sm ghost" onClick={() => setForm('new')}><Plus size={15} /> Add an event</button><UploadButton label="Upload calendar (Excel)" busy={file.busy} onFile={file.send} /></div>}
      </div>
      <UploadErrors errors={file.errors} />
      <MyRoles />
      <div className="card mt-6">
        <div className="two mb-5">
          <input className="input" aria-label="Search events" placeholder="Search event, team or coordinator" value={q} onChange={e => setQ(e.target.value)} />
          <select className="input" aria-label="Category" value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{categories.map(c => <option key={c}>{c}</option>)}</select>
          <select className="input" aria-label="Semester" value={semester} onChange={e => setSemester(e.target.value)}><option value="">All semesters</option>{[1, 2, 3, 4, 5, 6].map(s => <option key={s} value={s}>Semester {s}</option>)}</select>
        </div>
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
              <div key={date} style={i ? undefined : { gridColumnStart: lead + 1 }} className={`min-h-28 min-w-0 rounded-xl border p-1.5 ${date === meta.today ? 'border-2 border-navy' : 'border-line'}`}>
                <div className="text-xs font-semibold">{i + 1}</div>
                {list.slice(0, 3).map(e => <button key={e.id} title={e.title} onClick={() => setOpen(e.id)} className={`mt-1 block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] ${tone(e)} ${off(e) ? 'line-through' : ''}`}>{e.title}</button>)}
                {list.length > 3 && <div className="mt-0.5 text-[11px] text-muted">and {list.length - 3} more below</div>}
              </div>
            )
          })}
        </div>
        <ul className="md:mt-6">{inMonth.map(e => <Row key={e.id} e={e} />)}</ul>
        {inMonth.length === 0 && <p className="mt-3 text-sm text-muted">{all.length ? 'No events match in this month.' : admin ? 'No events yet. Upload the calendar workbook to fill this page.' : 'No events have been added yet.'}</p>}
      </div>
      {undated.length > 0 && <div className="card mt-6"><h3>Dates to be announced · {undated.length}</h3><ul className="mt-2">{undated.map(e => <Row key={e.id} e={e} />)}</ul></div>}
      {current && !form && <EventView event={current} admin={admin} onEdit={() => setForm(current)} onClose={() => setOpen(null)} />}
      {form && <EventForm event={form === 'new' ? null : form} onClose={() => { setForm(null); setOpen(null) }} />}
    </div></section>
  )
}
