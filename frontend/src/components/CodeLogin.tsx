import { Mail } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type User } from '../lib/api'
import { Field } from './common'

/** A student types their email and register number, gets six digits by email, and is in. */
export function CodeLogin({ onUser }: { onUser: (u: User) => void }) {
  const [f, setF] = useState({ email: '', usn: '' })
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [wait, setWait] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait(wait - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const run = async (job: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try { await job() } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  const ask = () => run(async () => {
    const r = await api<{ wait: number }>('/auth/code', 'POST', f)
    setSent(true)
    setCode('')
    setWait(r.wait)
  })
  const enter = (digits: string) => run(async () => {
    try { onUser(await api<User>('/auth/code/enter', 'POST', { ...f, code: digits })) } catch (e) { setCode(''); throw e }
  })
  const trouble = error && <p className="note r" role="alert">{error}</p>

  if (!sent) return (
    <form className="grid gap-4" onSubmit={e => { e.preventDefault(); ask() }}>
      <Field label="Email ID"><input className="input" type="email" required autoComplete="email" value={f.email} onChange={e => setF({ ...f, email: e.target.value })} /></Field>
      <Field label="Register number (USN)"><input className="input uppercase" required minLength={3} maxLength={40} autoCapitalize="characters" autoComplete="off" spellCheck={false} value={f.usn} onChange={e => setF({ ...f, usn: e.target.value })} /></Field>
      {trouble}
      <button className="btn justify-self-start" disabled={busy}><Mail size={17} aria-hidden /> {busy ? 'Sending…' : 'Email me a code'}</button>
    </form>
  )
  return (
    <form className="grid gap-4" onSubmit={e => { e.preventDefault(); enter(code) }}>
      <p className="text-sm" role="status">If <b className="break-all">{f.email}</b> and <b className="uppercase">{f.usn}</b> belong to the same student, a 6-digit code is on its way. It works for 10 minutes. Look in the spam folder too.</p>
      <Field label="6-digit code">
        <input className="input text-center text-2xl! font-bold! tracking-[.4em] tabular-nums" autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} title="The six digits from the email" value={code}
          onChange={e => { const digits = e.target.value.replace(/\D/g, '').slice(0, 6); setCode(digits); if (digits.length === 6 && !busy) enter(digits) }} />
      </Field>
      {trouble}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <button className="btn" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Sign in'}</button>
        <button type="button" className="text-sm font-semibold underline underline-offset-4 disabled:no-underline" disabled={busy || wait > 0} onClick={ask}>{wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}</button>
        <button type="button" className="text-sm font-semibold underline underline-offset-4" onClick={() => { setSent(false); setError('') }}>Change email or USN</button>
      </div>
    </form>
  )
}
