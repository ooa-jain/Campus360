import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { api, useMeta, useSwitchPerson, type Role, type User } from '../lib/api'
import { CodeLogin } from './CodeLogin'
import { Field } from './common'

const doors: Record<Role, { title: string; label: string; help: string }> = {
  student: { title: 'Student sign-in', label: 'Username, email or register number', help: 'Your teacher gives you your username and first password. Forgot it? Ask your class teacher for a new one.' },
  faculty: { title: 'Faculty sign-in', label: 'Email', help: 'No account, or forgot your password? Ask the academic office.' },
  forum: { title: 'Forum sign-in', label: 'Forum username', help: 'One login for each campus forum, kept by its team. The academic office creates it.' },
  admin: { title: 'Admin sign-in', label: 'Username or email', help: 'Only for the academic office. Forgot your password? It is set again on the server.' },
}
/** Where someone signs in. Students use the home page, and everyone else has a page of their own. */
export const signInPage = (who: Role) => who === 'student' ? '/' : `/login/${who}`
/** The last kind of user on this device, so a link that several kinds may open asks for the right login. */
export const lastDoor = (): Role => { const d = localStorage.getItem('door'); return d && d in doors ? d as Role : 'student' }

/** The sign-in form for one kind of user. */
export function SignIn({ who }: { who: Role }) {
  const switchPerson = useSwitchPerson()
  const navigate = useNavigate()
  // The page someone wanted before they were asked to sign in, such as an event's check-in.
  const { state } = useLocation() as { state: { to?: string } | null }
  const { data: meta } = useMeta()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [way, setWay] = useState<'code' | 'password'>('code')
  const [busy, setBusy] = useState(false)
  const codes = who === 'student' && !!meta?.mail, door = doors[who]

  const come = (user: User) => {
    localStorage.setItem('door', user.role)
    switchPerson(user)
    navigate(state?.to ?? (user.role === 'admin' ? '/admin' : '/room'), { replace: true })
  }
  const enter = async () => {
    setBusy(true)
    setError('')
    try {
      come(await api<User>('/auth/login', 'POST', { identifier, password, who }))
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <div className="card grid gap-4">
      <h2 className="text-2xl!">{door.title}</h2>
      {state?.to && <p className="text-sm">Sign in to open the page you asked for.</p>}
      {codes && (
        <div className="grid grid-cols-2 gap-1 rounded-full bg-paper p-1" role="group" aria-label="How to sign in">
          {([['code', 'Code by email'], ['password', 'Password']] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={way === k} className={`rounded-full px-3 py-2 text-sm font-semibold ${way === k ? 'bg-blue text-white' : ''}`} onClick={() => { setWay(k); setError('') }}>{label}</button>)}
        </div>
      )}
      {codes && way === 'code' ? <><CodeLogin onUser={come} /><p className="text-sm text-muted">Use the email address your teacher has for you. No email address, or no register number? Sign in with your password.</p></> : (
        <form className="grid gap-4" onSubmit={e => { e.preventDefault(); enter() }}>
          <Field label={door.label}><input className="input" required autoComplete="username" autoCapitalize="none" spellCheck={false} value={identifier} onChange={e => setIdentifier(e.target.value)} /></Field>
          <Field label="Password"><input className="input" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} /></Field>
          {error && <p className="note r break-words" role="alert">{error}</p>}
          <button className="btn justify-self-start" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="text-sm text-muted">{door.help}</p>
        </form>
      )}
    </div>
  )
}
