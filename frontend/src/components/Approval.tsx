import { CircleCheck, FileText, Hourglass, Pencil, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { useAct, type EventDetail } from '../lib/api'
import { starters, type CampusForm } from '../lib/forms'
import { plural } from '../lib/utils'
import { Field } from './common'

/** Makes a form for this event, ready to change and to share. */
export function MakeForm({ e }: { e: EventDetail }) {
  const act = useAct<CampusForm>(), navigate = useNavigate()
  const make = () => act.mutate({ path: '/forms', body: { ...starters[0].make(), title: e.title, event_id: e.id } }, { onSuccess: f => navigate(`/forms/${f.id}`) })
  return <button className="btn sm ghost" disabled={act.isPending} onClick={make}><FileText size={15} aria-hidden /> Make a form with a link</button>
}

/** An event that students do not see yet. The forum waits here, or goes ahead; its teacher approves, corrects or sends it back. */
export function Approval({ e, forum }: { e: EventDetail; forum: boolean }) {
  const act = useAct<{ told: number }>(), gone = useAct(), navigate = useNavigate()
  const [note, setNote] = useState<string | null>(null)
  const back = e.review?.state === 'changes'
  const run = (path: string, body?: object, done?: string) => act.mutate({ path: `/events/${e.id}/${path}`, body, done }, { onSuccess: r => { setNote(null); if (!done) toast.success(`Posted. ${plural(r.told, 'student')} told.`) } })
  const edit = <Link className="btn sm ghost" to={`/events/${e.id}/edit`}><Pencil size={15} aria-hidden /> {forum ? 'Edit' : 'Correct it myself'}</Link>
  return (
    <div className="card grid gap-4">
      <h3 className="flex items-center gap-2.5">{back ? <Pencil size={20} aria-hidden /> : <Hourglass size={20} aria-hidden />}{back ? 'Changes asked' : forum ? 'Waiting for approval' : 'Do you approve this event?'}</h3>
      {back && <p className="note r whitespace-pre-line break-words"><b>{e.review!.by}:</b> {e.review!.note}</p>}
      <p className="text-sm">{forum ? 'Students cannot see this event yet. Your faculty coordinator and the academic office can approve it. You can also post it now without the approval.' : `${e.organiser} planned it. Students are told as soon as you approve.`}</p>
      {forum ? (
        <>
          <div className="flex flex-wrap gap-2">
            {back && <button className="btn sm" disabled={act.isPending} onClick={() => run('ask', undefined, 'Sent for approval')}><Send size={15} aria-hidden /> Send again</button>}
            <button className="btn sm sun" disabled={act.isPending} onClick={() => confirm('Post it now without approval? Students are told at once.') && run('post')}>Post now</button>
            {edit}
          </div>
          <div className="flex flex-wrap items-center gap-2 border-t border-line pt-4">
            <MakeForm e={e} />
            <button className="btn sm ghost" disabled={gone.isPending} onClick={() => confirm(`Delete “${e.title}”?`) && gone.mutate({ path: `/events/${e.id}`, method: 'DELETE', done: 'Event deleted' }, { onSuccess: () => navigate('/events', { replace: true }) })}><Trash2 size={15} aria-hidden /> Delete</button>
          </div>
          <p className="-mt-1 text-[13px] text-muted">The form and its link work already, before the approval.</p>
        </>
      ) : note === null ? (
        <div className="flex flex-wrap gap-2">
          <button className="btn sm green" disabled={act.isPending} onClick={() => run('review', { approve: true })}><CircleCheck size={15} aria-hidden /> Approve</button>
          {edit}
          <button className="btn sm ghost" onClick={() => setNote('')}>Ask for a change</button>
        </div>
      ) : (
        <form className="grid gap-3" onSubmit={x => { x.preventDefault(); run('review', { approve: false, note }, 'Sent to the forum') }}>
          <Field label="What should they change?"><textarea className="input" rows={3} required maxLength={600} value={note} onChange={x => setNote(x.target.value)} placeholder="e.g. The seminar hall is taken that day. Please pick another." /></Field>
          <div className="flex gap-2"><button className="btn sm" disabled={act.isPending || !note.trim()}>Send to the forum</button><button type="button" className="btn sm ghost" onClick={() => setNote(null)}>Back</button></div>
        </form>
      )}
    </div>
  )
}
