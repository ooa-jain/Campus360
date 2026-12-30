import { Ban, Download, ImagePlus, Mail, MonitorPlay, Pencil, Send } from 'lucide-react'
import { useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { ApiError, useAct, type EventDetail, type Person, type User } from '../lib/api'
import { shrink } from '../lib/picture'
import { fmtDate, plural } from '../lib/utils'
import { Field, Modal } from './common'
import { MakeForm } from './Approval'
import { FindStudent } from './FindStudent'
import { Share } from './Share'

/** Everything the organiser does with an event once it is posted. */
export function Organise({ e, today }: { e: EventDetail; today: string }) {
  const act = useAct<{ told: number }>(), picture = useAct()
  const [box, setBox] = useState<'' | 'write' | 'cancel'>('')
  const [text, setText] = useState('')
  const [to, setTo] = useState<'everyone' | 'volunteers'>('everyone')
  const over = e.date_to < today, running = e.date_from <= today && !over
  if (e.status === 'cancelled') return <div className="card"><h3>Cancelled</h3><p className="mt-2 whitespace-pre-line break-words">{e.cancelled_why}</p></div>

  const poster = async (ev: ChangeEvent<HTMLInputElement>) => {
    const chosen = ev.target.files?.[0]
    ev.target.value = ''
    if (!chosen) return
    try {
      await picture.mutateAsync({ path: `/events/${e.id}/poster`, method: 'PUT', body: { image: await shrink(chosen, 1400) }, done: 'Poster saved' })
    } catch (error) {
      if (!(error instanceof ApiError)) toast.error((error as Error).message)   // answers from the server are already on screen
    }
  }
  const send = async () => {
    const [path, body] = box === 'write' ? ['updates', { text, to }] : ['cancel', { reason: text }]
    const r = await act.mutateAsync({ path: `/events/${e.id}/${path}`, body }).catch(() => null)
    if (!r) return
    toast.success(box === 'write' ? `Sent to ${plural(r.told, 'person').replace('persons', 'people')}` : `Cancelled. ${plural(r.told, 'person').replace('persons', 'people')} told.`)
    setBox('')
    setText('')
  }
  return (
    <div className="card grid gap-3">
      {!over && <div className="mb-2 grid gap-3 rounded-[18px] bg-sun p-5"><h3>Share it with students</h3><p className="text-sm">The link opens your event{e.questions.length ? ' and its form' : ''}. Students apply right there, and their name, register number and class come along by themselves.</p><Share e={e} /></div>}
      <h3>Run this event</h3>
      {running
        ? <Link className="btn sun" to={`/events/${e.id}/door`}><MonitorPlay size={18} aria-hidden /> Open the door screen</Link>
        : !over && <p className="note">On {fmtDate(e.date_from)} a door screen opens here. Students scan it to check in, and get their certificate by themselves.</p>}
      <div className="flex flex-wrap gap-2">
        {!over && <Link className="btn sm ghost" to={`/events/${e.id}/edit`}><Pencil size={15} aria-hidden /> Edit</Link>}
        <button className="btn sm ghost" onClick={() => setBox('write')}><Send size={15} aria-hidden /> Write to them</button>
        <label className="btn sm ghost cursor-pointer focus-within:outline-2 focus-within:outline-offset-2"><ImagePlus size={15} aria-hidden />{picture.isPending ? 'Saving…' : e.poster ? 'Change poster' : 'Add a poster'}<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={picture.isPending} onChange={poster} /></label>
        <a className="btn sm ghost" href={`/api/events/${e.id}/people.xlsx`} download><Download size={15} aria-hidden /> List as Excel</a>
        {!over && <MakeForm e={e} />}
        {!over && <button className="btn sm ghost" onClick={() => setBox('cancel')}><Ban size={15} aria-hidden /> Cancel event</button>}
      </div>
      {box && (
        <Modal title={box === 'write' ? 'Write to everyone who signed up' : `Cancel ${e.title}?`} onClose={() => setBox('')}>
          <form className="grid gap-4" onSubmit={ev => { ev.preventDefault(); send() }}>
            {box === 'write'
              ? <Field label="Who gets it"><select className="input" value={to} onChange={ev => setTo(ev.target.value as typeof to)}><option value="everyone">Everyone who signed up ({e.take_part + e.volunteers})</option><option value="volunteers">Volunteers only ({e.volunteers})</option></select></Field>
              : <p className="text-sm">Everyone who signed up is told, with your reason. This cannot be undone.</p>}
            <Field label={box === 'write' ? 'Message' : 'Reason'}><textarea className="input" rows={3} required maxLength={400} value={text} onChange={ev => setText(ev.target.value)} placeholder={box === 'write' ? 'e.g. Volunteers, please be at the auditorium by 9 am.' : 'e.g. The hall is not available on this day.'} /></Field>
            <button className="btn justify-self-start" disabled={act.isPending || !text.trim()}>{box === 'write' ? 'Send' : 'Cancel this event'}</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

/** Who signed up. The organiser ticks people in; teachers see their own class. */
export function PeopleList({ e, people, me, today }: { e: EventDetail; people: Person[]; me: User; today: string }) {
  const act = useAct()
  const [show, setShow] = useState<'' | 'volunteer' | 'take_part'>('')
  const [q, setQ] = useState('')
  const ticking = e.manage && e.status === 'open' && e.date_from <= today, staff = me.role !== 'forum'
  const tick = (student_id: string, name: string, came: boolean) => act.mutate({ path: `/events/${e.id}/came`, body: { student_id, came }, done: came ? `${name} is ticked in` : `${name} is no longer ticked` })
  const list = people.filter(p => (!show || p.kind === show) && `${p.name} ${p.usn} ${p.job} ${p.section}`.toLowerCase().includes(q.trim().toLowerCase()))
  const mails = people.filter(p => p.kind === 'volunteer' && p.email).map(p => p.email)
  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        {([['', 'Everyone'], ['take_part', 'Taking part'], ['volunteer', 'Volunteers']] as const).map(([k, label]) => (
          <button key={k} className={`chip ${show === k ? 'on' : ''}`} aria-pressed={show === k} onClick={() => setShow(k)}>{label} · {people.filter(p => !k || p.kind === k).length}</button>
        ))}
        {mails.length > 0 && <a className="btn sm ghost sm:ml-auto" href={`mailto:?bcc=${mails.join(',')}&subject=${encodeURIComponent(e.title)}`}><Mail size={15} aria-hidden /> Email the volunteers</a>}
      </div>
      {ticking && <div className="mt-4 max-w-md"><FindStudent label="Tick in someone who is not on the list" taken={s => people.some(p => p.student_id === s.id && p.attended) ? 'Ticked in' : ''} onPick={s => tick(s.id, s.name, true)} /></div>}
      {people.length > 8 && <input aria-label="Search the list" className="input mt-4" placeholder="Search name, register number, section or job" value={q} onChange={ev => setQ(ev.target.value)} />}
      {people.length === 0 ? <p className="note mt-4">{me.role === 'faculty' ? 'Nobody from your class has signed up yet.' : 'Nobody has signed up yet.'}</p> : (
        <div className="table-wrap mt-3 max-h-[560px] overflow-y-auto"><table className="data sm:min-w-[700px]">
          <thead><tr><th>Name</th><th className="max-sm:hidden">Studies</th><th className="max-sm:hidden">Class</th><th>As</th><th>{ticking ? 'Came? Tick' : 'Came'}</th></tr></thead>
          <tbody>{list.map(p => (
            <tr key={p.student_id}>
              <td>{staff ? <Link className="font-bold underline-offset-4 hover:underline" to={`/passport/${p.student_id}`}>{p.name}</Link> : <b>{p.name}</b>}<span className="block text-[13px] text-muted">{p.usn}</span><span className="block text-[13px] text-muted sm:hidden">{[p.study, p.semester && `Sem ${p.semester}`, p.section].filter(Boolean).join(' · ')}</span></td>
              <td className="max-sm:hidden">{p.study}</td>
              <td className="max-sm:hidden">{[p.class_name, p.section].filter(Boolean).join(' ')}<span className="block text-[13px] text-muted">{p.semester && `Semester ${p.semester}`}</span></td>
              <td>{p.kind === 'volunteer' ? <><b>{p.job}</b><span className="block text-[13px] break-all text-muted">{p.email}</span></> : 'Taking part'}{e.questions.some(x => p.answers[x.id]) && <details className="mt-1 max-w-72 text-[13px]"><summary className="cursor-pointer font-semibold">Their answers</summary>{e.questions.filter(x => p.answers[x.id]).map(x => <p key={x.id} className="mt-1.5 break-words whitespace-pre-line"><span className="block text-muted">{x.text}</span>{p.answers[x.id]}</p>)}</details>}</td>
              <td>{ticking
                ? <button className={`tick ${p.attended ? 'on' : ''}`} aria-pressed={p.attended} aria-label={`${p.name} came`} disabled={act.isPending} onClick={() => (!p.attended || confirm(`Take back the tick for ${p.name}? Their certificate stops working.`)) && tick(p.student_id, p.name, !p.attended)}>{p.attended && '✓'}</button>
                : p.attended ? 'Yes' : e.date_from > today ? '' : 'No'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </div>
  )
}
