import { Pencil, UserMinus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { FindStudent, studyOf, type Found } from '../components/FindStudent'
import { Failed, Field, Head, Loading, Modal, Stats } from '../components/common'
import { useAct, useEvents, useForum, useMe, useMeta, type Member } from '../lib/api'

/** Any role can be typed. The usual ones are offered while typing. */
const RoleField = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => {
  const { data: meta } = useMeta()
  return (
    <Field label="Role in the forum">
      <input className="input" required maxLength={60} list="roles" value={value} onChange={e => onChange(e.target.value)} placeholder="President, Event Head or your own" />
      <datalist id="roles">{meta?.forum_roles.map(r => <option key={r} value={r} />)}</datalist>
    </Field>
  )
}

const blank = { name: '', email: '', usn: '', department: 'BBA', semester: '' }

function AddMember() {
  const act = useAct<{ linked: boolean; name: string }>()
  const { data: meta } = useMeta()
  const [picked, setPicked] = useState<Found | null>(null)
  const [byHand, setByHand] = useState(false)
  const [f, setF] = useState(blank)
  const [role, setRole] = useState('')
  const bind = (k: keyof typeof blank) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const clear = () => { setPicked(null); setF(blank); setRole('') }
  const send = () => act.mutate({ path: '/forum/members', body: byHand ? { ...f, usn: f.usn || null, role } : { student_id: picked!.id, role }, done: `${byHand ? f.name : picked!.name} is on the team` }, { onSuccess: clear })
  return (
    <form className="card grid gap-4" onSubmit={e => { e.preventDefault(); send() }}>
      <h3>Add someone to the team</h3>
      {byHand ? (
        <>
          <p className="text-sm">For a student whose class is not in the portal yet. As soon as their teacher uploads the class, this entry links to them by email.</p>
          <div className="two">
            <Field label="Name"><input {...bind('name')} required maxLength={60} /></Field>
            <Field label="Email ID"><input {...bind('email')} type="email" required maxLength={160} /></Field>
            <Field label="Department"><input {...bind('department')} maxLength={60} /></Field>
            <Field label="Semester"><select {...bind('semester')}><option value="">Choose</option>{meta?.semesters.map(s => <option key={s}>{s}</option>)}</select></Field>
          </div>
        </>
      ) : picked ? (
        <div className="flex items-center justify-between gap-3 rounded-[14px] bg-paper px-4 py-3 text-sm"><span><b className="block text-base">{picked.name}</b>{studyOf(picked)}</span><button type="button" className="rounded-full p-1.5 hover:bg-white" aria-label="Choose someone else" onClick={() => setPicked(null)}><X size={18} /></button></div>
      ) : <FindStudent label="Find the student" onPick={setPicked} taken={s => s.member ? 'On the team' : ''} />}
      {(picked || byHand) && (
        <>
          <RoleField value={role} onChange={setRole} />
          <button className="btn justify-self-start" disabled={act.isPending}>Add to the team</button>
        </>
      )}
      <button type="button" className="justify-self-start text-[13px] font-semibold underline" onClick={() => { setByHand(!byHand); clear() }}>{byHand ? 'Search the portal instead' : 'Not in the portal yet? Add them by email'}</button>
    </form>
  )
}

/** The desk of a forum: its team and their roles. */
export default function Team() {
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const forum = useForum(me?.id ?? ''), events = useEvents()
  const act = useAct()
  const [editing, setEditing] = useState<Member | null>(null)
  const [role, setRole] = useState('')
  if (forum.isError) return <Failed error={forum.error} retry={forum.refetch} />
  if (!me || !meta || !forum.data) return <Loading />
  const everyone = forum.data.team ?? [], team = everyone.filter(m => m.status === 'active'), asking = everyone.filter(m => m.status === 'requested')
  const own = events.data?.filter(e => e.manage && e.status === 'open') ?? [], next = own.filter(e => e.date_to >= meta.today)
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker="Forum desk" title={me.name} sub="Add your president, vice president and everyone else. Their department and semester come from their student record." />
      {!me.about && <p className="note mt-5">Tell students what your forum does. <Link className="font-semibold underline" to="/account">Write a few words and add your logo</Link>.</p>}
      <Stats items={[['On the team', team.length], ['With a role', team.filter(m => m.role !== 'Member').length], ['Events coming up', next.length], ['Volunteers signed up', next.reduce((n, e) => n + e.volunteers, 0)]]} />
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_360px]">
        <div className="card order-2 lg:order-1">
          <h3>The team · {team.length}</h3>
          {team.length === 0 && <p className="note mt-4">Nobody yet. Start with your president and vice president.</p>}
          <ul className="mt-2">{team.map(m => (
            <li key={m.id} className="flex items-center gap-3 border-b border-line py-3 last:border-0">
              <div className="min-w-0 flex-1">
                <div className="mb-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1"><b className="break-words">{m.name}</b><span className={`badge whitespace-normal! ${m.role === 'Member' ? '' : 'planned'}`}>{m.role}</span></div>
                <span className="block text-[13px] text-muted">{studyOf(m)}</span>
                <span className="block text-[13px] break-all text-muted">{m.email}</span>
                {!m.linked && <span className="mt-0.5 block text-[13px] font-semibold text-[#5c4300]">No account yet. Links when their class is uploaded.</span>}
                {m.listed && <span className="mt-0.5 block text-[13px] text-muted">From the college's committee list. The academic office changes it.</span>}
              </div>
              {!m.listed && <div className="flex flex-none gap-1">
                <button className="rounded-full p-2 hover:bg-paper" aria-label={`Change the role of ${m.name}`} title="Change role" onClick={() => { setEditing(m); setRole(m.role) }}><Pencil size={16} /></button>
                <button className="rounded-full p-2 hover:bg-paper" aria-label={`Take ${m.name} off the team`} title="Take off the team" disabled={act.isPending} onClick={() => confirm(`Take ${m.name} off the team?`) && act.mutate({ path: `/forum/members/${encodeURIComponent(m.id)}`, method: 'DELETE', done: `${m.name} is off the team` })}><UserMinus size={16} /></button>
              </div>}
            </li>
          ))}</ul>
          {asking.length > 0 && (
            <div className="note mt-4"><b>Waiting for their class teacher:</b> {asking.map(m => m.name).join(', ')}. They join your team once it is confirmed.</div>
          )}
        </div>
        <div className="order-1 grid gap-5 lg:order-2">
          <AddMember />
          <div className="rounded-[22px] bg-sun p-7">
            <h3>Something coming up?</h3>
            <p className="mt-1 text-sm">Post it once. The right students are told, and they can take part or volunteer.</p>
            <Link className="btn navy mt-4" to="/events/new">Post an event</Link>
          </div>
        </div>
      </div>
      {editing && (
        <Modal title={`Role of ${editing.name}`} onClose={() => setEditing(null)}>
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: `/forum/members/${encodeURIComponent(editing.id)}`, method: 'PATCH', body: { role }, done: `${editing.name} is now ${role}` }, { onSuccess: () => setEditing(null) }) }}>
            <RoleField value={role} onChange={setRole} />
            <button className="btn justify-self-start" disabled={act.isPending}>Save</button>
          </form>
        </Modal>
      )}
    </div></section>
  )
}
