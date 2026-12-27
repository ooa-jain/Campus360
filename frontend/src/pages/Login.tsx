import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight } from 'lucide-react'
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
      const user = await api<User>(path, 'POST', body)
      await qc.invalidateQueries({ queryKey: ['meta'] })   // says whether this is a sample account
      qc.setQueryData(['me'], user)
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
          <h3>Try it with one click</h3>
          <p className="mt-1 text-sm">No password. These open with sample people and events, never real records.</p>
          <div className="mt-5 grid gap-3">
            {([['student', 'Student', 'Calendar, own committees, requests and record'], ['faculty', 'Faculty', 'Class lists, plans, reviews and the register'], ['admin', 'Admin', 'Everything, with people, courses and events']] as const).map(([role, label, about]) => {
              const first = demo.data.find(u => u.role === role)
              return first && (
                <button key={role} className="flex items-center justify-between gap-4 rounded-2xl bg-white p-4 text-left transition-transform hover:-translate-y-0.5" disabled={busy} onClick={() => enter('/auth/demo', { user_id: first.id })}>
                  <span><b className="block text-navy">Login as {label}</b><span className="text-sm text-muted">{about}</span></span><ArrowRight className="shrink-0" aria-hidden />
                </button>
              )
            })}
          </div>
          {!demo.data.some(u => u.role === 'admin') && <p className="mt-4 text-sm">Admin: use the sign-in form with your own password.</p>}
          {demo.data.length > 3 && <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-semibold">Other sample people</summary>
            <div className="mt-3 flex flex-wrap gap-2">{demo.data.map(u => <button key={u.id} className="chip bg-white" disabled={busy} onClick={() => enter('/auth/demo', { user_id: u.id })}>{u.name}</button>)}</div>
          </details>}
        </div>
      ) : <p className="big hidden pt-10 text-[clamp(40px,5.2vw,64px)] text-navy lg:block"><Roll text="Play the match." /><br /><Roll text="Keep the marks." from={0.22} /></p>}
    </div></section>
  )
}
