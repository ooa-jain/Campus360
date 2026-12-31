import { useQuery } from '@tanstack/react-query'
import { Megaphone } from 'lucide-react'
import { Link } from 'react-router-dom'
import { api } from '../lib/api'
import { fmtDate } from '../lib/utils'
import { Progress, type Notice } from './EventNotice'

type Report = {
  on: boolean; per_day: number; left: number; trouble: string; waiting: number; stopped: { asked?: number; failed?: number; spam?: number }
  days: { day: string; sent: number }[]; notices: Notice[]; feedback: string
}
const n = (x: number) => x.toLocaleString('en-IN')

/** Event emails: what went out each day, what waits, and who does not get them. */
export function NoticeReport() {
  const report = useQuery({ queryKey: ['notices'], queryFn: () => api<Report>('/admin/notices'), refetchInterval: q => q.state.data?.on && q.state.data.waiting ? 5000 : false })
  if (!report.data) return null
  const r = report.data, most = Math.max(1, ...r.days.map(d => d.sent))
  return (
    <div className="card mt-6" id="event-emails">
      <h3 className="flex items-center gap-2.5"><Megaphone size={20} aria-hidden /> Event emails to students <span className={`badge ${r.on ? 'approved' : ''}`}>{r.on ? 'On' : 'Off'}</span></h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">{r.on
        ? `Open an event and press Email this event. Up to ${n(r.per_day)} go out in 24 hours, and ${n(r.left)} can still go out now. The rest waits.`
        : 'No event email goes out yet. When the mail service is ready, switch them on once on the server, with bash deploy/settings.sh.'}</p>
      {r.trouble && <p className="note r mt-3" role="status"><b>Nothing goes out just now.</b> {r.trouble} The portal tries again every 5 minutes. No email is lost.</p>}
      {(r.notices.length > 0 || r.on) && (
        <div className="mt-5 grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div className="min-w-0">
            <h4 className="font-semibold">Events sent</h4>
            {r.notices.length ? <ul className="mt-2 grid gap-4">{r.notices.map(x => <li key={x.id}><div className="flex justify-between gap-3"><Link className="min-w-0 break-words font-semibold underline-offset-4 hover:underline" to={`/events/${x.id}`}>{x.title}</Link><span className="flex-none text-sm text-muted">{fmtDate(x.at)}</span></div><Progress n={x} /></li>)}</ul> : <p className="mt-1 text-sm text-muted">None yet.</p>}
          </div>
          <div className="min-w-0">
            <h4 className="font-semibold">Sent each day</h4>
            {r.days.length ? <ul className="mt-2 grid gap-2">{r.days.map(d => <li key={d.day} className="grid grid-cols-[84px_1fr_auto] items-center gap-2.5 text-sm"><span>{fmtDate(d.day)}</span><span className="h-2.5 rounded-full bg-sun" style={{ width: `${Math.max(2, d.sent / most * 100)}%` }} /><b>{n(d.sent)}</b></li>)}</ul> : <p className="mt-1 text-sm text-muted">Nothing in the last 7 days.</p>}
            <h4 className="mt-5 font-semibold">Students who do not get them</h4>
            <p className="mt-1 text-sm text-muted">{n(r.stopped.asked ?? 0)} stopped them, {n(r.stopped.failed ?? 0)} have an address that does not work, {n(r.stopped.spam ?? 0)} marked one as spam.</p>
          </div>
        </div>
      )}
      {r.feedback && (
        <details className="mt-5 text-sm">
          <summary className="cursor-pointer font-semibold">For the technical person: failed and spam reports from Amazon SES</summary>
          <p className="mt-2 max-w-2xl text-muted">In Amazon SNS, add this address as an HTTPS subscription to the topic that gets the bounces and complaints of SES. Keep the address private.</p>
          <input className="input mt-2" readOnly aria-label="Address for reports" value={r.feedback} onFocus={e => e.target.select()} />
        </details>
      )}
    </div>
  )
}
