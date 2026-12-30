import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Failed, Field, Head, Loading, Modal } from '../components/common'
import { FestTeams } from '../components/FestTeams'
import { UploadButton, UploadErrors } from '../components/Upload'
import { ClassSwitch } from '../components/TopTabs'
import { useAct, useGoing, useMe } from '../lib/api'
import { roleLine, useClassList, useMembers, useUpload, type Member } from '../lib/calendar'
import { useChosenClass } from '../lib/chosen'
import { fmtRange, plural } from '../lib/utils'

const PAGE = 100
const has = (q: string, ...words: string[]) => words.join(' ').toLowerCase().includes(q.trim().toLowerCase())
const sections = (rows: { section: string }[]) => [...new Set(rows.map(r => r.section).filter(Boolean))].sort()

/** Lists that were uploaded before a class had logins. They are shown until their students are in a class. */
function EarlierLists() {
  const { data: me } = useMe()
  const list = useClassList()
  const act = useAct()
  const [q, setQ] = useState('')
  const [section, setSection] = useState('')
  const [only, setOnly] = useState(false)
  const [max, setMax] = useState(PAGE)
  if (list.isError) return <Failed error={list.error} retry={list.refetch} />
  if (!list.data?.length) return null
  const rows = list.data.filter(s => (!section || s.section === section) && (!only || s.roles.length > 0) && has(q, s.name, s.usn, ...s.roles.map(r => `${r.group} ${r.team} ${r.role}`)))
  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center gap-2.5"><h3 className="mr-auto">Earlier class lists · {plural(list.data.length, 'student')}</h3><Link className="btn sm" to="/classes?add=1">Make a class of them</Link></div>
      <p className="mt-1 text-sm text-muted">Uploaded before classes had logins. Add them as a class and every student gets one.</p>
      <div className="two mt-4">
        <input className="input" aria-label="Search students" placeholder="Search name, USN, committee or role" value={q} onChange={e => setQ(e.target.value)} />
        <select className="input" aria-label="Section" value={section} onChange={e => setSection(e.target.value)}><option value="">All sections</option>{sections(list.data).map(s => <option key={s}>{s}</option>)}</select>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={only} onChange={e => setOnly(e.target.checked)} /> Only students in a committee</label>
      </div>
      <div className="table-wrap mt-3 max-h-[480px] overflow-y-auto"><table className="data min-w-[680px]">
        <thead><tr><th>Student</th><th>USN</th><th>Section</th><th>Committee or forum, and role</th>{me?.role === 'admin' && <th></th>}</tr></thead>
        <tbody>{rows.slice(0, max).map(s => (
          <tr key={s.id}><td><b>{s.name}</b></td><td>{s.usn}</td><td>{s.section}</td>
            <td>{s.roles.length ? s.roles.map((r, i) => <div key={i}><b>{r.group}</b>: {roleLine(r)}</div>) : <span className="text-muted">None on record</span>}</td>
            {me?.role === 'admin' && <td><button className="text-[13px] font-semibold underline" onClick={() => confirm(`Take ${s.name} off the class list?`) && act.mutate({ path: `/class-list/${s.id}`, method: 'DELETE', done: `${s.name} removed` })}>Remove</button></td>}
          </tr>
        ))}</tbody>
      </table></div>
      {rows.length > max && <button className="btn sm ghost mt-3" onClick={() => setMax(max + PAGE)}>Show more ({rows.length - max} left)</button>}
      {rows.length === 0 && <p className="mt-3 text-sm text-muted">No students match.</p>}
    </div>
  )
}

const blank = { group: '', team: '', role: 'Member', name: '', usn: '', section: '' }

function MemberForm({ member, groups, onClose }: { member: Member | null; groups: string[]; onClose: () => void }) {
  const act = useAct()
  const [f, setF] = useState(member ? { group: member.group, team: member.team, role: member.role, name: member.name, usn: member.usn, section: member.section } : blank)
  const bind = (k: keyof typeof blank) => ({ className: 'input', maxLength: k === 'usn' ? 40 : 160, value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <Modal title={member ? 'Edit member' : 'Add a member'} onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/admin/memberships' + (member ? `/${member.id}` : ''), method: member ? 'PUT' : 'POST', body: f, done: 'Member saved' }, { onSuccess: onClose }) }}>
        <div className="two"><Field label="Name"><input {...bind('name')} required /></Field><Field label="USN"><input {...bind('usn')} /></Field></div>
        <Field label="Committee or forum"><input {...bind('group')} required list="groups" /></Field>
        <datalist id="groups">{groups.map(g => <option key={g} value={g} />)}</datalist>
        <div className="two"><Field label="Role"><input {...bind('role')} required /></Field><Field label="Team"><input {...bind('team')} /></Field><Field label="Section"><input {...bind('section')} /></Field></div>
        <button className="btn justify-self-start" disabled={act.isPending}>Save member</button>
      </form>
    </Modal>
  )
}

function Members() {
  const { data: me } = useMe()
  const members = useMembers(), chosen = useChosenClass()
  const act = useAct()
  const file = useUpload<{ added: number; groups: string[]; errors: string[] }>('/admin/memberships/import', r => `${plural(r.added, 'member')} added to ${r.groups.join(', ')}`)
  const [q, setQ] = useState('')
  const [group, setGroup] = useState('')
  const [show, setShow] = useState('')
  const [max, setMax] = useState(PAGE)
  const [form, setForm] = useState<Member | 'new' | null>(null)
  if (members.isError) return <Failed error={members.error} retry={members.refetch} />
  if (!members.data) return <Loading />
  const admin = me?.role === 'admin'
  const all = chosen.one ? members.data.filter(m => m.match?.class_id === chosen.id) : members.data
  const groups = [...new Set(all.map(m => m.group))].sort()
  const views: Record<string, [string, (m: Member) => boolean]> = {
    check: ['Needs a check', m => m.maybe.length > 0 || m.check_name], matched: ['Matched to a student', m => !!m.match], waiting: ['Not matched yet', m => !m.match],
  }
  const checks = all.filter(views.check[1]).length
  const rows = all.filter(m => (!group || m.group === group) && (!show || views[show][1](m)) && has(q, m.name, m.usn, m.team, m.role, m.section))
  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto">Committees and forums · {plural(all.length, 'entry').replace('entrys', 'entries')}</h3>
        {admin && <><button className="btn sm ghost" onClick={() => setForm('new')}><Plus size={15} /> Add a member</button><UploadButton label="Upload committee lists" busy={file.busy} onFile={file.send} ask="Each committee in this file will replace the list already here for that committee. Continue?" /></>}
      </div>
      <UploadErrors errors={file.errors} />
      {checks > 0 && <div className="note mt-3">{plural(checks, 'member')} {checks === 1 ? 'needs' : 'need'} a check: the name fits a student but the USN does not, or the USN belongs to somebody with another name. <button className="font-semibold underline" onClick={() => { setShow('check'); setGroup(''); setQ('') }}>Show them</button></div>}
      {all.length === 0 ? <p className="mt-3 text-sm text-muted">{chosen.one ? 'Nobody from this class is on a committee list.' : admin ? 'No lists yet. Upload an Excel file with the headings Committee, Team, Role, Name, USN and Section.' : 'No lists yet. The admin adds them.'}</p> : (
        <>
          <div className="two mt-4">
            <input className="input" aria-label="Search members" placeholder="Search name, USN, team or role" value={q} onChange={e => setQ(e.target.value)} />
            <select className="input" aria-label="Committee" value={group} onChange={e => setGroup(e.target.value)}><option value="">All committees</option>{groups.map(g => <option key={g}>{g}</option>)}</select>
            <select className="input" aria-label="Match" value={show} onChange={e => setShow(e.target.value)}><option value="">Everyone</option>{Object.entries(views).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}</select>
          </div>
          <div className="table-wrap mt-3 max-h-[560px] overflow-y-auto"><table className="data min-w-[820px]">
            <thead><tr><th>Name</th><th>USN in the list</th><th>Committee and role</th><th>Student</th>{admin && <th></th>}</tr></thead>
            <tbody>{rows.slice(0, max).map(m => (
              <tr key={m.id}><td><b>{m.name}</b><br /><span className="text-muted">{m.section}</span></td><td>{m.usn || <span className="text-muted">None</span>}</td>
                <td><b>{m.group}</b><br />{roleLine(m)}</td>
                <td>
                  {m.match ? <><span className={`badge ${m.check_name ? 'requested' : 'approved'}`}>{m.check_name ? 'Different name' : 'Matched'}</span> {m.match.name}</>
                    : m.maybe.length === 0 ? <span className="text-muted">Not in a class list yet</span>
                    : m.maybe.map(p => <div key={p.usn} className="mb-1">Same name: {p.usn}{p.section && `, ${p.section}`} {admin && <button className="ml-1 font-semibold text-link underline" disabled={act.isPending} onClick={() => act.mutate({ path: `/admin/memberships/${m.id}/match`, body: { usn: p.usn }, done: `${m.name} matched` })}>Same person</button>}</div>)}
                </td>
                {admin && <td><div className="flex gap-2"><button className="btn sm ghost" onClick={() => setForm(m)}>Edit</button><button className="px-1 text-[13px] font-semibold underline" onClick={() => confirm(`Remove ${m.name} from ${m.group}?`) && act.mutate({ path: `/admin/memberships/${m.id}`, method: 'DELETE', done: `${m.name} removed` })}>Remove</button></div></td>}
              </tr>
            ))}</tbody>
          </table></div>
          {rows.length > max && <button className="btn sm ghost mt-3" onClick={() => setMax(max + PAGE)}>Show more ({rows.length - max} left)</button>}
          {rows.length === 0 && <p className="mt-3 text-sm text-muted">No members match.</p>}
        </>
      )}
      {form && <MemberForm member={form === 'new' ? null : form} groups={groups} onClose={() => setForm(null)} />}
    </div>
  )
}

/** Event by event, the students who take part in what is coming up. */
function Going() {
  const going = useGoing(), chosen = useChosenClass()
  const [q, setQ] = useState('')
  if (going.isError) return <Failed error={going.error} retry={going.refetch} />
  if (!going.data) return <Loading />
  const all = chosen.only(going.data), events = new Map<string, typeof all>()
  for (const r of all.filter(r => has(q, r.name, r.usn, r.event, r.as))) { const key = r.link || r.event + r.date_from; events.set(key, [...(events.get(key) ?? []), r]) }
  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3>Who takes part · {plural(new Set(all.map(r => r.student_id)).size, 'student')}</h3>
        {all.length > 0 && <input className="input w-auto! min-w-60" aria-label="Search who takes part" placeholder="Search student or event" value={q} onChange={e => setQ(e.target.value)} />}
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">{[...events].map(([key, rows]) => (
        <section key={key} className="rounded-[18px] bg-paper p-4">
          <h4 className="font-bold">{rows[0].link ? <Link className="underline-offset-4 hover:underline" to={rows[0].link}>{rows[0].event}</Link> : rows[0].event}</h4>
          <p className="text-[13px] text-muted">{fmtRange(rows[0].date_from, rows[0].date_to)} · {plural(rows.length, 'student')}</p>
          <ul className="mt-2 max-h-72 overflow-y-auto">{rows.map(r => <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-line py-2 text-sm"><Link className="font-semibold underline-offset-4 hover:underline" to={`/passport/${r.student_id}`}>{r.name}</Link><span className="text-[13px] text-muted">{[r.as, !chosen.one && r.class_name].filter(Boolean).join(' · ')}</span></li>)}</ul>
        </section>
      ))}</div>
      {!events.size && <p className="text-sm text-muted">{all.length ? 'Nobody matches.' : `Nobody ${chosen.one ? 'from this class ' : ''}has signed up for anything that is coming up.`}</p>}
    </div>
  )
}

export default function Committees() {
  const { one } = useChosenClass()
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <ClassSwitch />
      <Head kicker={one?.name ?? 'Students'} title="Who takes part" sub="Who goes to what is coming up, who may go to fests at other colleges, and who does what in the committees." />
      <Going />
      <FestTeams />
      <Members />
      {!one && <EarlierLists />}
    </div></section>
  )
}
