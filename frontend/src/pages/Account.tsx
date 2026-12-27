import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Field, Head } from '../components/common'
import { Stats } from '../components/common'
import { LetterModal } from '../components/Letter'
import { MyRoles } from './EventsCalendar'
import { useAct, useLetters, useMe, useRegister, useRequests, type LetterData } from '../lib/api'

/** The student's own numbers and letters. */
function Record() {
  const register = useRegister(), requests = useRequests(), letters = useLetters()
  const [letter, setLetter] = useState<LetterData | null>(null)
  const list = requests.data ?? []
  return (
    <>
      <Stats items={[
        ['Events', new Set(list.filter(r => !['declined', 'withdrawn'].includes(r.status)).map(r => r.trip)).size], ['Subjects completed', list.filter(r => r.status === 'approved').length],
        ['Study hours', list.reduce((a, r) => a + r.hours_logged, 0)], ['AoL score this month', register.data?.rows[0]?.score ?? 0, '%'],
      ]} />
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Link className="btn sm" to="/register">My AoL record</Link>
        {letters.data?.map(l => <button key={l.code} className="btn sm green" onClick={() => setLetter(l)}>{l.label}</button>)}
      </div>
      {letter && <LetterModal letter={letter} onClose={() => setLetter(null)} />}
    </>
  )
}

export default function Account() {
  const { data: me } = useMe()
  const act = useAct()
  const navigate = useNavigate()
  const [f, setF] = useState({ current: '', new: '', again: '' })
  if (!me) return null
  const mismatch = !!f.again && f.new !== f.again
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker="My profile" title={me.name} sub={[me.email, me.usn, me.semester && `Semester ${me.semester}`, me.section && `Section ${me.section}`, me.department].filter(Boolean).join(' · ')} />
      {me.must_change_password && <p className="note mt-5 max-w-xl">You signed in with a temporary password. Choose your own to continue.</p>}
      {me.role === 'student' && !me.must_change_password && <><Record /><MyRoles /></>}
      <form className="card mt-6 grid max-w-xl gap-4" onSubmit={e => {
        e.preventDefault()
        act.mutate({ path: '/auth/password', body: { current: f.current, new: f.new }, done: 'Password changed. Other devices are signed out.' }, { onSuccess: () => { setF({ current: '', new: '', again: '' }); if (me.must_change_password) navigate('/room') } })
      }}>
        <h3>Change password</h3>
        <Field label="Current password"><input className="input" type="password" required autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} /></Field>
        <Field label="New password (10 characters or more)"><input className="input" type="password" required minLength={10} autoComplete="new-password" value={f.new} onChange={e => setF({ ...f, new: e.target.value })} /></Field>
        <Field label="New password again"><input className="input" type="password" required autoComplete="new-password" value={f.again} onChange={e => setF({ ...f, again: e.target.value })} /></Field>
        {mismatch && <p className="note r" role="alert">The two new passwords are different.</p>}
        <button className="btn justify-self-start" disabled={mismatch || act.isPending}>Change password</button>
      </form>
    </div></section>
  )
}
