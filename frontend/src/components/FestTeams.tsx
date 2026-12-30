import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useAct, useFestTeams, useMe } from '../lib/api'
import { useUpload } from '../lib/calendar'
import { useChosenClass } from '../lib/chosen'
import { plural } from '../lib/utils'
import { Failed, Field, Loading, Modal } from './common'
import { UploadButton, UploadErrors } from './Upload'

const blank = { team: '', name: '', usn: '', role: 'Member' }

/** The only students who may go to a fest at another college. Teachers see it on every request. */
export function FestTeams() {
  const { data: me } = useMe()
  const list = useFestTeams(), act = useAct(), chosen = useChosenClass()
  const file = useUpload<{ added: number; teams: string[]; errors: string[] }>('/admin/fest-teams/import', r => `${plural(r.added, 'student')} added to ${r.teams.join(', ')}`)
  const [q, setQ] = useState('')
  const [team, setTeam] = useState('')
  const [f, setF] = useState<typeof blank | null>(null)
  if (list.isError) return <Failed error={list.error} retry={list.refetch} />
  if (!list.data) return <Loading />
  const admin = me?.role === 'admin', all = chosen.only(list.data), teams = [...new Set(all.map(m => m.team))]
  const rows = all.filter(m => (!team || m.team === team) && `${m.name} ${m.usn} ${m.role} ${m.team}`.toLowerCase().includes(q.trim().toLowerCase()))
  const bind = (k: keyof typeof blank) => ({ className: 'input', maxLength: k === 'usn' ? 40 : k === 'role' ? 60 : 160, value: f![k], onChange: (e: { target: { value: string } }) => setF({ ...f!, [k]: e.target.value }) })
  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto">Festing teams · {plural(all.length, 'student')}</h3>
        {admin && <><button className="btn sm ghost" onClick={() => setF(blank)}><Plus size={15} /> Add a student</button><UploadButton label="Upload festing teams" busy={file.busy} onFile={file.send} ask="Each team in this file will replace the list already here for that team. Continue?" /></>}
      </div>
      <p className="mt-1 text-sm text-muted">Only these students go to fests at other colleges. When one of them asks to miss a class, the teacher sees the team at once, and a warning if the student is on none.</p>
      <UploadErrors errors={file.errors} />
      {!list.data.length ? <p className="note mt-4">{admin ? 'No teams yet. Upload an Excel file with the headings Team, Name, USN and Role.' : 'No teams yet. The academic office adds them.'}</p> : (
        <>
          <div className="two mt-4">
            <input className="input" aria-label="Search the festing teams" placeholder="Search name, USN or role" value={q} onChange={e => setQ(e.target.value)} />
            <select className="input" aria-label="Team" value={team} onChange={e => setTeam(e.target.value)}><option value="">All teams</option>{teams.map(t => <option key={t}>{t}</option>)}</select>
          </div>
          <div className="table-wrap mt-3 max-h-[480px] overflow-y-auto"><table className="data min-w-[520px]">
            <thead><tr><th>Name</th><th>USN</th><th>Class</th><th>Team</th><th>Role</th>{admin && <th></th>}</tr></thead>
            <tbody>{rows.map(m => (
              <tr key={m.id}><td><b>{m.name}</b></td><td>{m.usn || <span className="text-muted">None</span>}</td><td>{m.class_name || <span className="text-muted">Not matched</span>}</td><td>{m.team}</td><td>{m.role}</td>
                {admin && <td><button className="text-[13px] font-semibold underline" onClick={() => confirm(`Take ${m.name} off ${m.team}?`) && act.mutate({ path: `/admin/fest-teams/${m.id}`, method: 'DELETE', done: `${m.name} removed` })}>Remove</button></td>}</tr>
            ))}</tbody>
          </table></div>
          {!rows.length && <p className="mt-3 text-sm text-muted">{chosen.one && !all.length ? 'Nobody from this class is on a festing team.' : 'Nobody matches.'}</p>}
        </>
      )}
      {f && (
        <Modal title="Add a student to a festing team" onClose={() => setF(null)}>
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/admin/fest-teams', body: f, done: `${f.name} added` }, { onSuccess: () => setF(null) }) }}>
            <div className="two"><Field label="Name"><input {...bind('name')} required /></Field><Field label="USN"><input {...bind('usn')} /></Field><Field label="Team"><input {...bind('team')} required list="fest-teams" /></Field><Field label="Role"><input {...bind('role')} required /></Field></div>
            <datalist id="fest-teams">{teams.map(t => <option key={t} value={t} />)}</datalist>
            <button className="btn justify-self-start" disabled={act.isPending}>Add</button>
          </form>
        </Modal>
      )}
    </div>
  )
}
