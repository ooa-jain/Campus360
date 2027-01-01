import * as Dialog from '@radix-ui/react-dialog'
import { CircleCheck, Clock, FileText, Hourglass, LoaderCircle, MinusCircle, Undo2, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { fmtDate, fmtShort } from '../lib/utils'
import type { Req, Status } from '../lib/api'
import { clock, whenOf } from '../lib/campus'
import { Who } from './Who'

export const Loading = () => (
  <div className="wrap sec flex items-center gap-3" role="status"><LoaderCircle className="animate-spin" /> Loading…</div>
)

export const Failed = ({ error, retry }: { error: Error; retry?: () => void }) => (
  <div className="wrap sec" role="alert">
    <p className="note r">{error.message}</p>
    {retry && <button className="btn sm mt-4" onClick={() => retry()}>Try again</button>}
  </div>
)

export const Head = ({ kicker, title, sub }: { kicker: string; title: string; sub?: string }) => (
  <div><div className="kicker">{kicker}</div><h2>{title}</h2>{sub && <p className="sub">{sub}</p>}</div>
)

export const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="field"><span>{label}</span>{children}</label>
)

export const Stats = ({ items }: { items: [label: string, value: number, unit?: string][] }) => (
  <dl className="mt-6 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
    {items.map(([label, value, unit]) => (
      <div key={label} className="flex flex-col-reverse justify-end rounded-[18px] bg-surface p-4.5">
        <dt className="text-sm text-muted">{label}</dt>
        <dd className="num-display text-[34px]">{value % 1 ? value.toFixed(1) : value}{unit}</dd>
      </div>
    ))}
  </dl>
)

const icons: Record<Status, typeof Clock> = {
  requested: Clock, planned: FileText, submitted: Hourglass, approved: CircleCheck, declined: MinusCircle, withdrawn: Undo2,
}
export const Badge = ({ r }: { r: Pick<Req, 'status' | 'status_label'> }) => {
  const Icon = icons[r.status]
  return <span className={`badge ${r.status}`}><Icon size={13} aria-hidden />{r.status_label}</span>
}

export const NoteBox = ({ tone = '', title, children }: { tone?: '' | 'g' | 'r'; title: string; children: ReactNode }) =>
  children ? <div className={`note ${tone}`}><b>{title}:</b> {children}</div> : null

export function Modal({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const [before] = useState(() => document.activeElement as HTMLElement | null)   // the button that opened it gets the keyboard back
  return (
    <Dialog.Root open onOpenChange={o => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className={`modal ${wide ? 'wide' : ''}`} aria-describedby={undefined} onCloseAutoFocus={e => { e.preventDefault(); before?.focus({ preventScroll: true }) }}>
          <div className="no-print mb-4 flex items-start justify-between gap-4">
            <Dialog.Title className="text-2xl">{title}</Dialog.Title>
            <Dialog.Close className="rounded-full p-1.5 hover:bg-paper" aria-label="Close"><X size={22} /></Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export const HoursBar = ({ r }: { r: Req }) => {
  const pct = Math.min(100, (r.hours_logged / r.hours_required) * 100)
  return (
    <div>
      <div className="flex justify-between text-[13px]"><span>Learning hours</span><b>{r.hours_logged} of {r.hours_required} h</b></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-line" role="progressbar" aria-label="Learning hours logged" aria-valuemin={0} aria-valuemax={r.hours_required} aria-valuenow={Math.min(r.hours_logged, r.hours_required)}>
        <div className="h-full rounded-full bg-green transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

/** Everything on record for one request. Used by students and faculty. */
export function RequestDetail({ r, outcomes }: { r: Req; outcomes: Record<string, string> }) {
  return (
    <div className="grid gap-3.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-muted">
        <Badge r={r} /><span>{r.id}</span><span>{r.track}</span><span>{whenOf(r)}</span>
        <span className={`badge ${r.event_id ? 'approved' : ''}`}>{r.event_id ? 'On the events calendar' : 'Added by the student'}</span>
        {r.short_notice && !r.late && <span className="badge">Less than a week's notice</span>}
        {r.late && <span className="badge">Sent after the start date</span>}
      </div>
      <div><b>{r.student_name}</b> · {r.usn}{r.section && ` · Section ${r.section}`}</div>
      <Who r={r} />
      {(r.host || r.link) && <div>{r.host && <>Held by {r.host}. </>}{r.link && <a className="text-link underline" href={r.link} target="_blank" rel="noreferrer">See the event</a>}</div>}
      {r.invitation && <b className="text-sm">Proof of event enrollment</b>}
      {r.invitation && <a href={`/api/requests/${r.id}/invitation?at=${encodeURIComponent(r.invitation)}`} target="_blank" rel="noreferrer" className="justify-self-start"><img src={`/api/requests/${r.id}/invitation?at=${encodeURIComponent(r.invitation)}`} alt="Proof of event enrollment from the student. Open it larger" className="max-h-52 rounded-lg border border-line" /></a>}
      <div className="table-wrap">
        <table className="data">
          <thead><tr><th>Course</th><th>Days missed</th><th>Current unit</th><th>Assessment</th><th>In-charge</th><th>Hours</th></tr></thead>
          <tbody>{r.courses.map(c => <tr key={c.code}><td><b>{c.code}</b><br />{c.name}</td><td>{c.days.map(d => { const at = r.times.find(t => t.day === d); return <span key={d} className="block whitespace-nowrap">{fmtShort(d)}{at && `, ${clock(at.time_from)} to ${clock(at.time_to)}`}</span> })}</td><td>{c.concept}</td><td>{c.assessment}</td><td>{c.faculty_name}</td><td>{c.hours}</td></tr>)}</tbody>
        </table>
      </div>
      {r.waiting_for.length > 0 && r.status === 'requested' && <p className="note"><b>The proof is being verified.</b> Waiting for the {r.waiting_for.join(' and ').toLowerCase()}. Teachers plan after that.</p>}
      {r.checks.length > 0 && (
        <div className="flex flex-wrap gap-3">{r.checks.map(c => (
          <div key={c.duty} className="rounded-2xl border border-line p-3"><b>{c.title}</b><span className="block text-muted">Verified by {c.by}, {fmtDate(c.at)}</span>
            {r.who !== undefined && <img src={`/api/requests/${r.id}/signature/${c.duty}`} alt={`Signature of ${c.by}`} className="mt-2 max-h-16 rounded bg-white" />}</div>
        ))}</div>
      )}
      {r.oe_change && <p className="note"><b>Open elective changed:</b> from {r.oe_change.from_name} to {r.oe_change.to_name}.</p>}
      <HoursBar r={r} />
      <NoteBox tone="g" title="Lessons covered on the missed days">{r.lessons && `\n${r.lessons}`}</NoteBox>
      <NoteBox title="Note from the student">{r.sdl}</NoteBox>
      <NoteBox title={`Activities from ${r.plan_by}`}>{r.plan && `\n${r.activities.map((a, i) => `${i + 1}. ${a}`).join('\n')}\nSubmit by ${fmtDate(r.submit_by)}`}</NoteBox>
      <NoteBox tone="r" title={r.status === 'declined' ? 'Declined' : 'Sent back'}>{r.returned}</NoteBox>
      {r.submitted_on && <div><b>Submitted</b> {fmtDate(r.submitted_on)}, {r.on_time ? 'on time' : 'late'}</div>}
      {r.work.length > 0 && (
        <div>
          <h3 className="mb-1 text-base">Work log</h3>
          <ul>{r.work.map(w => <li key={w.id} className="border-b border-line py-2 break-words"><b>{fmtDate(w.date)} · {w.hours} h</b> {w.note} {w.link && <a className="text-link underline" href={w.link} target="_blank" rel="noreferrer">Evidence</a>}</li>)}</ul>
        </div>
      )}
      <NoteBox tone="g" title="Teacher's feedback">{r.feedback}</NoteBox>
      <NoteBox tone="g" title={r.outcomes.map(o => `${o} ${outcomes[o]}`).join(', ')}>{r.reflection}</NoteBox>
      <div>
        <h3 className="mb-2 text-base">History</h3>
        <ol className="ml-1.5 border-l-2 border-line">
          {r.timeline.map((t, i) => (
            <li key={i} className="relative pb-3 pl-5 before:absolute before:top-1.5 before:-left-[6px] before:size-2.5 before:rounded-full before:bg-blue">
              <b>{t.action}</b> <span className="text-muted">by {t.by}, {fmtDate(t.at)}</span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
