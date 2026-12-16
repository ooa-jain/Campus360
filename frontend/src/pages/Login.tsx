import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Field, Head } from '../components/common'
import { Roll } from '../components/Motion'
import { api, useMe, type User } from '../lib/api'

export default function Login() {
  const me = useMe()
  const qc = useQueryClient()
  const demo = useQuery({ queryKey: ['demo'], queryFn: () => api<User[]>('/auth/demo') })
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  // Everyone starts in the book room.
  if (me.data) return <Navigate to="/room" replace />

  const enter = async (path: string, body: object) => {
    setBusy(true)
    setError('')
    try {
      qc.setQueryData(['me'], await api<User>(path, 'POST', body))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="pt-12 pb-20"><div className="wrap grid items-start gap-10 lg:grid-cols-2">
      <div>
        <Head kicker="Sign in" title="Pick up where you left off" sub="Students can use their register number. Faculty and office staff use their email." />
        <form className="card mt-7 grid gap-4" onSubmit={e => { e.preventDefault(); enter('/auth/login', { identifier, password }) }}>
          <Field label="Email or register number"><input className="input" required autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} /></Field>
          <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
          {error && <p className="note r" role="alert">{error}</p>}
          <button className="btn justify-self-start" disabled={busy}>Sign in</button>
          <p className="text-sm text-muted">No account, or forgot your password? Ask the academic office.</p>
        </form>
      </div>
      {demo.data?.length ? (
        <div className="rounded-[22px] bg-sun p-7">
          <h3>Try it with a sample account</h3>
          <p className="mt-1 text-sm">Shown only while the site runs in demo mode.</p>
          {([['student', 'Students'], ['faculty', 'Faculty'], ['admin', 'Academic office']] as const).map(([role, label]) => (
            <div key={role} className="mt-5">
              <b className="text-sm">{label}</b>
              <div className="mt-2 flex flex-wrap gap-2">
                {demo.data.filter(u => u.role === role).map(u => <button key={u.id} className="chip bg-white" disabled={busy} onClick={() => enter('/auth/demo', { user_id: u.id })}>{u.name}</button>)}
              </div>
            </div>
          ))}
        </div>
      ) : <p className="big hidden pt-10 text-[clamp(40px,5.2vw,64px)] text-navy lg:block"><Roll text="Play the match." /><br /><Roll text="Keep the marks." from={0.22} /></p>}
    </div></section>
  )
}
