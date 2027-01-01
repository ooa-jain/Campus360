import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, useAct, useMe } from '../lib/api'
import { whenOf } from '../lib/campus'
import { plural } from '../lib/utils'
import { Field } from './common'

type Proof = {
  trip: string; student_name: string; usn: string; section: string; event: string; host: string; link: string; track: string; date_from: string; date_to: string
  time_from: string | null; time_to: string | null; invitation: string | null; sdl: string; subjects: string[]; sign_as: string[]; signed: { duty: string; by: string }[]
}

function One({ p, ready }: { p: Proof; ready: boolean }) {
  const act = useAct<{ state: string }>()
  const [reason, setReason] = useState<string | null>(null)
  const picture = `/api/proofs/${p.trip}/picture?at=${encodeURIComponent(p.invitation ?? '')}`
  const answer = (approve: boolean) => act.mutate({ path: `/proofs/${p.trip}`, body: { approve, reason: reason ?? '' }, done: approve ? 'Verified with your signature' : 'The student has been told' })
  return (
    <li className="grid gap-4 rounded-2xl bg-surface p-4 sm:grid-cols-[150px_1fr]">
      {p.invitation ? <a href={picture} target="_blank" rel="noreferrer"><img src={picture} alt={`Proof from ${p.student_name}. Open it larger`} className="max-h-44 rounded-lg border border-line" /></a> : <span className="text-sm">No proof</span>}
      <div className="min-w-0 text-sm">
        <b className="text-base break-words">{p.event}</b>
        <span className="block">{p.student_name} · {p.usn}{p.section && ` · Section ${p.section}`}</span>
        <span className="block text-muted">{[p.track, whenOf(p), p.host].filter(Boolean).join(' · ')}</span>
        <span className="block text-muted">Misses {p.subjects.join(', ')}</span>
        {p.sdl && <span className="mt-1 block break-words">“{p.sdl}”</span>}
        {p.link && <a className="text-link underline" href={p.link} target="_blank" rel="noreferrer">See the event</a>}
        {p.signed.map(s => <span key={s.duty} className="badge approved mt-1.5">{s.duty}: {s.by}</span>)}
        {reason === null ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button className="btn sm green" disabled={!ready || act.isPending} onClick={() => answer(true)}>Verify and sign as {p.sign_as.join(' and ').toLowerCase()}</button>
            <button className="btn sm ghost" disabled={act.isPending} onClick={() => setReason('')}>Not accepted</button>
          </div>
        ) : (
          <form className="mt-3 grid gap-3" onSubmit={e => { e.preventDefault(); answer(false) }}>
            <Field label="Why? The student reads this"><input className="input" required maxLength={400} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Your name is not on the registration" /></Field>
            <div className="flex gap-2"><button className="btn sm" disabled={act.isPending}>Send to the student</button><button type="button" className="btn sm ghost" onClick={() => setReason(null)}>Back</button></div>
          </form>
        )}
      </div>
    </li>
  )
}

/** For the area chair, the program coordinator and the academic office: outside events that wait for their signature. */
export function Proofs() {
  const { data: me } = useMe()
  const mine = me?.role === 'admin' || !!me?.duties.length
  const list = useQuery({ queryKey: ['proofs'], queryFn: () => api<Proof[]>('/proofs'), enabled: mine }).data ?? []
  if (!me || !list.length) return null
  return (
    <section id="proofs" className="mt-6 scroll-mt-24 rounded-[22px] bg-sun p-5 text-[#121212] sm:p-7" aria-label="Proof to verify">
      <h3 className="text-[#121212]!">{plural(list.length, 'outside event')} to verify</h3>
      <p className="mt-1 text-sm">These events are not on the calendar. Check the proof and sign. The teachers plan after that.</p>
      {!me.signature && <p className="note mt-3">First upload your signature under <Link className="font-semibold underline" to="/account">My account</Link>.</p>}
      <ul className="mt-4 grid gap-3 text-ink">{list.map(p => <One key={p.trip} p={p} ready={!!me.signature} />)}</ul>
    </section>
  )
}
