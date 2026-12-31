import { useQuery } from '@tanstack/react-query'
import { ArrowRight, GraduationCap, Megaphone, Presentation } from 'lucide-react'
import { useState } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CodeLogin } from '../components/CodeLogin'
import { Field, Head } from '../components/common'
import { Roll } from '../components/Motion'
import { api, useMe, useMeta, useSwitchPerson, type Role, type User } from '../lib/api'

type Door = 'student' | 'faculty' | 'forum'
// `tint` picks the arch colour that the home page also uses.
const doors: Record<Door, { name: string; tint: string; icon: typeof Megaphone; label: string; help: string }> = {
  student: { name: 'Student', tint: 'Student', icon: GraduationCap, label: 'Username, email or register number', help: 'Your class teacher gives you your username and first password. Forgot it? Ask your class teacher for a new one.' },
  faculty: { name: 'Faculty', tint: 'Faculty', icon: Presentation, label: 'Email', help: 'For faculty and the academic office. No account, or forgot your password? Ask the academic office.' },
  forum: { name: 'Forum', tint: 'Joint', icon: Megaphone, label: 'Forum username', help: 'One login for each campus forum, kept by its team. The academic office creates it.' },
}
const samples: [Role, string, string][] = [
  ['student', 'a student', 'Events, plan an absence, my library and forums'], ['faculty', 'a teacher', 'Add a class, see its forums, approve and check work'],
  ['forum', 'a forum', 'Build the team, post an event, see who comes'], ['admin', 'an admin', 'Everything, with people, courses and events'],
]
const isDoor = (d?: string | null): d is Door => !!d && d in doors

export default function Login() {
  const me = useMe()
  const sample = useQuery({ queryKey: ['demo'], queryFn: () => api<{ id: string; role: Role; name: string }[]>('/auth/demo') }).data ?? []
  const switchPerson = useSwitchPerson()
  const navigate = useNavigate()
  // The page someone wanted before they were asked to sign in, such as an event's check-in.
  const { state } = useLocation() as { state: { to?: string } | null }
  const { who: asked } = useParams()
  const last = localStorage.getItem('door')
  const who: Door = isDoor(asked) ? asked : isDoor(last) ? last : 'student'
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [way, setWay] = useState<'code' | 'password'>('code')
  const { data: meta } = useMeta()
  const [busy, setBusy] = useState(false)

  // Everyone starts in the book room, unless they were on their way somewhere.
  if (me.data) return <Navigate to={state?.to ?? '/room'} replace />

  const come = (user: User) => {
    localStorage.setItem('door', user.role === 'admin' ? 'faculty' : user.role)
    switchPerson(user)
  }
  const enter = async (path: string, body: object) => {
    setBusy(true)
    setError('')
    try {
      come(await api<User>(path, 'POST', body))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <section className="pt-12 pb-20"><div className="wrap grid items-start gap-10 lg:grid-cols-2">
      <div>
        <Head kicker="Sign in" title="Who is coming in?" />
        <div role="group" aria-label="Choose how you sign in" className="mt-7 grid grid-cols-3 gap-2.5 sm:gap-3.5">
          {(Object.keys(doors) as Door[]).map(d => {
            const Icon = doors[d].icon
            return (
              <button key={d} type="button" aria-pressed={d === who} data-w={doors[d].tint} className={`stop px-2! ${d === who ? 'on' : ''}`} onClick={() => { setError(''); navigate(`/login/${d}`, { replace: true, state }) }}>
                <i><Icon size={24} aria-hidden /></i>{doors[d].name}
              </button>
            )
          })}
        </div>
        <div className="card mt-5 grid gap-4">
          <h3>{doors[who].name} login</h3>
          {who === 'student' && meta?.mail && (
            <div className="grid grid-cols-2 gap-1 rounded-full bg-paper p-1" role="group" aria-label="How to sign in">
              {([['code', 'Code by email'], ['password', 'Password']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={way === k} className={`rounded-full px-3 py-2 text-sm font-semibold ${way === k ? 'bg-blue text-white' : ''}`} onClick={() => { setWay(k); setError('') }}>{label}</button>)}
            </div>
          )}
          {who === 'student' && meta?.mail && way === 'code' ? <><CodeLogin onUser={come} /><p className="text-sm text-muted">Use the email address your class teacher has for you. No email address, or no register number? Sign in with your password.</p></> : (
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); enter('/auth/login', { identifier, password, who }) }}>
          <Field label={doors[who].label}><input className="input" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={e => setIdentifier(e.target.value)} /></Field>
          <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
          {error && <p className="note r" role="alert">{error}</p>}
          <button className="btn justify-self-start" disabled={busy}>Sign in</button>
          <p className="text-sm text-muted">{doors[who].help}</p>
          </form>)}
        </div>
      </div>
      <div className="lg:pt-10">
        <p className="big mb-9 hidden text-[clamp(27px,2.9vw,38px)] text-head lg:block"><Roll text="Perform the best." /><br /><Roll text="Raise the bar." from={0.22} /></p>
        {sample.length > 0 && <div className="rounded-[22px] bg-sun p-7">
          <h3>Try it with one click</h3>
          <p className="mt-1 text-sm">No password. These open with sample people and events, never real records.</p>
          <div className="mt-5 grid gap-3">
            {samples.map(([role, label, about]) => {
              const first = sample.find(u => u.role === role)
              return first && (
                <button key={role} className="flex items-center justify-between gap-4 rounded-2xl bg-surface p-4 text-left transition-transform hover:-translate-y-0.5" disabled={busy} onClick={() => enter('/auth/demo', { user_id: first.id })}>
                  <span><b className="block text-head">Look around as {label}</b><span className="text-sm text-muted">{about}</span></span><ArrowRight className="shrink-0" aria-hidden />
                </button>
              )
            })}
          </div>
          {!sample.some(u => u.role === 'admin') && <p className="mt-4 text-sm">Academic office: use the Faculty sign-in with your own password.</p>}
          {sample.length > 3 && <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-semibold">Other sample people</summary>
            <div className="mt-3 flex flex-wrap gap-2">{sample.map(u => <button key={u.id} className="chip bg-surface" disabled={busy} onClick={() => enter('/auth/demo', { user_id: u.id })}>{u.name}</button>)}</div>
          </details>}
        </div>}
      </div>
    </div></section>
  )
}
