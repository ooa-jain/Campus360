import { useQuery } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, useAct } from '../lib/api'
import { Field } from './common'

type Way = 'off' | 'script' | 'smtp'
type Settings = { on: boolean; way: Way; url: string; host: string; port: number; user: string; sender: string; has_secret: boolean; where: string; sample: boolean; left?: number | null }

const WAYS: [Way, string, string][] = [
  ['script', 'Google Apps Script', 'A small script in a Google account sends the emails'],
  ['smtp', 'Mail account', 'Hostinger, Gmail or a mail service such as Amazon SES'],
  ['off', 'Off', 'No email goes out'],
]

/** Says how email goes out, changes it, and sends a test. */
export function MailCard() {
  const mail = useQuery({ queryKey: ['mail'], queryFn: () => api<Settings>('/admin/mail') })
  const act = useAct()
  const [to, setTo] = useState('')
  const [open, setOpen] = useState(false)
  const m = mail.data
  if (!m) return null
  const by = m.way === 'script' ? 'through a Google Apps Script' : `from ${m.sender}`
  return (
    <div className="card mt-6" id="email">
      <h3 className="flex items-center gap-2.5"><Mail size={20} aria-hidden /> Email <span className={`badge ${m.on ? 'approved' : ''}`}>{m.on ? 'On' : 'Off'}</span></h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">{m.on ? `Emails go out ${by}. ` : 'No email goes out yet. '}Teachers hear when a student sends a request. Students get their login and their 6-digit sign-in codes. All other news is in the bell.</p>
      {m.sample ? <p className="note mt-3">A practice visit never sends email.</p> : open ? <MailForm now={m} close={() => setOpen(false)} /> : <button type="button" className={`btn sm mt-4 ${m.on ? 'ghost' : ''}`} onClick={() => setOpen(true)}>{m.on ? 'Change the mail settings' : 'Set up email'}</button>}
      {m.on && !open && (
        <form className="mt-4 flex max-w-xl flex-wrap gap-2.5" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/admin/mail/test', body: { to }, done: `Test email sent to ${to}` }) }}>
          <input className="input min-w-52 flex-1" type="email" required aria-label="Send a test email to" placeholder="Your email address" value={to} onChange={e => setTo(e.target.value)} />
          <button className="btn sm" disabled={act.isPending}>{act.isPending ? 'Sending…' : 'Send a test'}</button>
        </form>
      )}
    </div>
  )
}

function MailForm({ now, close }: { now: Settings; close: () => void }) {
  const act = useAct<Settings>()
  const [f, setF] = useState({ way: now.way === 'off' ? 'script' as Way : now.way, url: now.url, host: now.host, port: now.port, user: now.user, sender: now.sender, secret: '' })
  const same = now.has_secret && f.way === now.way && f.url === now.url && f.host === now.host && f.port === now.port && f.user === now.user
  const bind = (k: 'url' | 'host' | 'user' | 'sender' | 'secret') => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const save = async (way: Way | 'server') => {
    const done = await act.mutateAsync({ path: '/admin/mail', method: 'PUT', body: way === 'script' ? { way, url: f.url, secret: f.secret } : way === 'smtp' ? { way, host: f.host, port: f.port, user: f.user, sender: f.sender, secret: f.secret } : { way } }).catch(() => null)
    if (!done) return   // the reason is already on screen
    toast.success(way === 'script' ? `It works. This account can still email ${done.left} people today` : way === 'smtp' ? 'It works. The mail settings are saved' : 'The mail settings are saved')
    close()
  }
  const secret = (label: string) => <Field label={same ? `${label} (leave empty to keep the present one)` : label}><input {...bind('secret')} type="password" autoComplete="off" required={!same} maxLength={300} /></Field>
  return (
    <form className="mt-4 grid max-w-2xl gap-4" onSubmit={e => { e.preventDefault(); save(f.way) }}>
      <fieldset className="grid gap-2.5 sm:grid-cols-3"><legend className="mb-2 text-sm font-semibold">How should email go out?</legend>
        {WAYS.map(([id, name, text]) => <label key={id} className="opt"><input type="radio" name="way" checked={f.way === id} onChange={() => setF({ ...f, way: id, secret: '' })} /><span><b>{name}</b><br /><small>{text}</small></span></label>)}
      </fieldset>
      {f.way === 'script' && <>
        <Field label="Web app URL"><input {...bind('url')} type="url" required maxLength={300} placeholder="https://script.google.com/macros/s/…/exec" /></Field>
        <p className="-mt-2 text-[13px] text-muted">In the script: Deploy, New deployment, Web app. Execute as Me, Who has access Anyone. The URL ends in /exec. The link of the editor does not work here.</p>
        {secret('Key of the script')}
      </>}
      {f.way === 'smtp' && <>
        <div className="two">
          <Field label="Mail server"><input {...bind('host')} required maxLength={200} placeholder="smtp.hostinger.com" /></Field>
          <Field label="Port"><select className="input" value={f.port} onChange={e => setF({ ...f, port: Number(e.target.value) })}>{[465, 587, 2465, 2587].map(p => <option key={p}>{p}</option>)}</select></Field>
          <Field label="Login of the mail account"><input {...bind('user')} required maxLength={200} autoComplete="off" /></Field>
          <Field label="Sender that people see"><input {...bind('sender')} type="email" required maxLength={160} /></Field>
        </div>
        {secret('Password')}
        <p className="-mt-2 text-[13px] text-muted">Gmail needs an app password, not your own password.</p>
      </>}
      {f.way === 'off' && <p className="note">Students can then only sign in with their password, and teachers hear of requests in the bell.</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="btn sm" disabled={act.isPending}>{act.isPending ? 'Checking…' : f.way === 'off' ? 'Switch email off' : 'Check and save'}</button>
        <button type="button" className="btn sm ghost" disabled={act.isPending} onClick={close}>Cancel</button>
        {now.where === 'admin' && <button type="button" className="text-sm font-semibold underline" disabled={act.isPending} onClick={() => confirm('Forget these settings and use the ones on the server again?') && save('server')}>Use the settings on the server</button>}
      </div>
    </form>
  )
}
