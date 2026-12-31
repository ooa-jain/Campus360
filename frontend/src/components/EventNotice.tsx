import { useQuery } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { useState } from 'react'
import { api, useAct, type CampusEvent } from '../lib/api'
import { fmtDate } from '../lib/utils'
import { Modal } from './common'

export type Notice = { id: string; title: string; by: string; at: string; total: number; sent: number; waiting: number; failed: number; spam: number; stopped: number }
type State = { on: boolean; open: boolean; per_week: number; notice: Notice | null; plan: { to: number; answered: number; no_address: number; stopped: number; enough: number } | null }

const people = (n: number) => `${n.toLocaleString('en-IN')} ${n === 1 ? 'student' : 'students'}`

/** How far a notice is: a bar, and the numbers under it. */
export function Progress({ n }: { n: Notice }) {
  const rest = [n.waiting && `${n.waiting.toLocaleString('en-IN')} waiting`, n.failed && `${n.failed.toLocaleString('en-IN')} failed`, n.spam && `${n.spam.toLocaleString('en-IN')} marked as spam`, n.stopped && `${n.stopped.toLocaleString('en-IN')} not sent`].filter(Boolean)
  return (
    <>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-line"><div className="h-full rounded-full bg-green transition-[width] duration-500" style={{ width: `${n.total ? n.sent / n.total * 100 : 0}%` }} /></div>
      <p className="mt-1.5 text-sm text-muted"><b className="text-ink">{n.sent.toLocaleString('en-IN')} of {n.total.toLocaleString('en-IN')} sent</b>{rest.length > 0 && ` · ${rest.join(' · ')}`}</p>
    </>
  )
}

/** The academic office sends an open event to its students by email, once. */
export function EventNotice({ e }: { e: CampusEvent }) {
  const state = useQuery({ queryKey: ['notice', e.id], queryFn: () => api<State>(`/events/${e.id}/notice`), refetchInterval: q => q.state.data?.notice?.waiting ? 5000 : false })
  const act = useAct()
  const [sure, setSure] = useState(false)
  if (!state.data) return null
  const { on, open, notice, plan, per_week } = state.data
  if (!notice && !open) return null
  const left = plan ? [
    plan.answered && `${plan.answered} already answered`, plan.stopped && `${plan.stopped} do not get event emails`,
    plan.enough && `${plan.enough} already got ${per_week} this week`, plan.no_address && `${plan.no_address} have no email address`,
  ].filter(Boolean) : []
  return (
    <div className="card mt-5">
      <h3 className="flex items-center gap-2.5"><Mail size={20} aria-hidden /> Email to students {!on && <span className="badge">Off</span>}</h3>
      {notice ? (
        <>
          <Progress n={notice} />
          <p className="mt-2 text-sm text-muted">Sent by {notice.by} on {fmtDate(notice.at)}. An event goes out by email only once.</p>
          {notice.waiting > 0 && <button className="btn sm ghost mt-3" disabled={act.isPending} onClick={() => confirm('Stop this? Whoever did not get the email yet will not get it.') && act.mutate({ path: `/events/${e.id}/notice/stop`, done: 'No more emails go out for this event' })}>Stop the rest</button>}
        </>
      ) : plan && (
        <>
          <p className="mt-1 text-sm">{plan.to ? <><b>{people(plan.to)}</b> would get this event by email.</> : 'No student is left to write to.'}{left.length > 0 && <span className="text-muted"> Left out: {left.join(', ')}.</span>}</p>
          {on ? <button className="btn sm mt-3" disabled={!plan.to} onClick={() => setSure(true)}>Email this event</button> : <p className="mt-2 text-sm text-muted">Event emails are switched off until the mail service is ready.</p>}
        </>
      )}
      {sure && plan && (
        <Modal title="Email this event" onClose={() => setSure(false)}>
          <p><b>{e.title}</b> goes to <b>{people(plan.to)}</b>. Check the date, the time and the place first. An email that has left cannot be taken back, and an event goes out only once.</p>
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button className="btn" disabled={act.isPending} onClick={() => act.mutate({ path: `/events/${e.id}/notice`, done: 'The emails are on their way' }, { onSettled: () => setSure(false) })}>Send to {people(plan.to)}</button>
            <button className="btn ghost" onClick={() => setSure(false)}>Not now</button>
          </div>
        </Modal>
      )}
    </div>
  )
}
