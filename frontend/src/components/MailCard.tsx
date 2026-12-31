import { useQuery } from '@tanstack/react-query'
import { Mail } from 'lucide-react'
import { useState } from 'react'
import { api, useAct } from '../lib/api'

/** Says whether teachers get emails, and sends a test. */
export function MailCard() {
  const mail = useQuery({ queryKey: ['mail'], queryFn: () => api<{ on: boolean; sender: string }>('/admin/mail') })
  const act = useAct()
  const [to, setTo] = useState('')
  if (!mail.data) return null
  return (
    <div className="card mt-6" id="email">
      <h3 className="flex items-center gap-2.5"><Mail size={20} aria-hidden /> Email <span className={`badge ${mail.data.on ? 'approved' : ''}`}>{mail.data.on ? 'On' : 'Off'}</span></h3>
      <p className="mt-1 max-w-2xl text-sm text-muted">{mail.data.on ? `Teachers get an email from ${mail.data.sender} when a student sends a request. ` : 'No email goes out yet. The mail account is entered once on the server, with bash deploy/settings.sh. '}Students get their login and their 6-digit sign-in codes. Event emails have their own switch below. All other news is in the bell.</p>
      {mail.data.on && (
        <form className="mt-4 flex max-w-xl flex-wrap gap-2.5" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/admin/mail/test', body: { to }, done: `Test email sent to ${to}` }) }}>
          <input className="input min-w-52 flex-1" type="email" required aria-label="Send a test email to" placeholder="Your email address" value={to} onChange={e => setTo(e.target.value)} />
          <button className="btn sm" disabled={act.isPending}>{act.isPending ? 'Sending…' : 'Send a test'}</button>
        </form>
      )}
    </div>
  )
}
