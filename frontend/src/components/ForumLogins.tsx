import { useQuery } from '@tanstack/react-query'
import { KeyRound, Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, useAct, useTeachers, type Login, type User } from '../lib/api'
import { plural } from '../lib/utils'
import { Avatar } from './Avatar'
import { Field, Modal } from './common'
import { Logins } from './Logins'
import { Arrive } from './Motion'

type Row = User & { coordinator_id: string; members: number; signed_in: boolean }
const blank = { id: '', name: '', username: '', password: '', coordinator_id: '' }

/** Only the academic office makes a forum: its name, username and first password. The forum does the rest itself. */
export function ForumLogins() {
  const forums = useQuery({ queryKey: ['admin-forums'], queryFn: () => api<Row[]>('/admin/forums') })
  const teachers = useTeachers()
  const act = useAct(), make = useAct<Login>()
  const [f, setF] = useState<typeof blank | null>(null)
  const [shown, setShown] = useState<Login | null>(null)
  const bind = (k: keyof typeof blank) => ({ className: 'input', value: f![k], onChange: (e: { target: { value: string } }) => setF({ ...f!, [k]: e.target.value }) })
  const save = async () => {
    const { id, name, username, password, coordinator_id } = f!
    if (id) return act.mutate({ path: `/admin/forums/${id}`, method: 'PUT', body: { name, coordinator_id }, done: 'Forum saved' }, { onSuccess: () => setF(null) })
    const made = await make.mutateAsync({ path: '/admin/forums', body: { name, username, password, coordinator_id } }).catch(() => null)   // the reason is already on screen
    if (made) { setF(null); setShown(made) }
  }
  return (
    <div className="card mt-6" id="forums">
      {forums.data && teachers.data && <Arrive />}
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto">Forums · {forums.data?.length ?? 0}</h3>
        <button className="btn sm" onClick={() => setF(blank)}><Plus size={15} aria-hidden /> Create a forum</button>
      </div>
      {forums.isError && <p className="note r mt-4">{forums.error.message}</p>}
      {forums.data?.length === 0 && <p className="note mt-4">No forums yet. Create one with a name, a username and a password, then hand the login to the forum's team.</p>}
      {!!forums.data?.length && (
        <div className="table-wrap mt-3"><table className="data min-w-[680px]">
          <thead><tr><th>Forum</th><th>Username</th><th>Coordinator</th><th>Team</th><th>Account</th></tr></thead>
          <tbody>{forums.data.map(x => (
            <tr key={x.id} className={x.active ? '' : 'text-muted'}>
              <td>{x.active ? <Link to={`/forums/${x.id}`} className="flex items-center gap-2.5 font-bold underline-offset-4 hover:underline"><Avatar user={x} />{x.name}</Link> : <span className="flex items-center gap-2.5 font-bold"><Avatar user={x} />{x.name}</span>}</td>
              <td>{x.username}{!x.signed_in && <span className="badge requested mt-1 flex! w-fit">Not signed in yet</span>}</td>
              <td>{x.coordinator_name}</td><td>{plural(x.members, 'member')}</td>
              <td><div className="flex gap-2">
                <button className="btn sm ghost" aria-label={`Edit ${x.name}`} onClick={() => setF({ ...blank, id: x.id, name: x.name, username: x.username ?? '', coordinator_id: x.coordinator_id })}><Pencil size={15} /></button>
                <button className="btn sm ghost" disabled={act.isPending} onClick={() => act.mutate({ path: `/admin/users/${x.id}`, method: 'PATCH', body: { active: !x.active }, done: x.active ? `${x.name} can no longer sign in` : `${x.name} can sign in again` })}>{x.active ? 'Switch off' : 'Switch on'}</button>
                <button className="btn sm ghost" aria-label={`New password for ${x.name}`} disabled={make.isPending} onClick={() => confirm(`Make a new password for ${x.name}? The current one stops working.`) && make.mutate({ path: `/admin/users/${x.id}/reset-password` }, { onSuccess: setShown })}><KeyRound size={15} /></button>
              </div></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {f && (
        <Modal title={f.id ? `Edit ${f.name}` : 'Create a forum'} onClose={() => setF(null)}>
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); save() }}>
            <Field label="Name of the forum"><input {...bind('name')} required maxLength={160} placeholder="e.g. Finance Forum" /></Field>
            {!f.id && (
              <div className="two">
                <Field label="Username for signing in"><input {...bind('username')} required minLength={3} maxLength={40} pattern="[A-Za-z0-9][A-Za-z0-9._\-]+" title="Letters, numbers, dots and dashes, without spaces" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="finance.forum" /></Field>
                <Field label="First password (leave empty to make one)"><input {...bind('password')} minLength={10} maxLength={128} autoComplete="new-password" placeholder="10 characters or more" /></Field>
              </div>
            )}
            <Field label="Faculty coordinator (optional)"><select {...bind('coordinator_id')}><option value="">Nobody</option>{teachers.data?.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            <p className="text-sm text-muted">The coordinator is told about every event of this forum and sees everyone who signs up.{!f.id && ' The forum chooses its own password the first time it signs in.'}</p>
            <button className="btn justify-self-start" disabled={act.isPending || make.isPending}>{f.id ? 'Save' : 'Create forum'}</button>
          </form>
        </Modal>
      )}
      {shown && <Logins list={[shown]} door="forum" onClose={() => setShown(null)} />}
    </div>
  )
}
