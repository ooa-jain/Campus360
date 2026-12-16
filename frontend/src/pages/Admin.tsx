import { useQuery } from '@tanstack/react-query'
import { Download, KeyRound, Plus } from 'lucide-react'
import { useState } from 'react'
import { Failed, Field, Head, Loading, Modal } from '../components/common'
import { api, useAct, useCourses, useMe, useMeta, type Course, type User } from '../lib/api'
import { plural } from '../lib/utils'

type Created = { name: string; email: string; temporary_password: string }
type AddResult = { created: Created[]; errors: { row: number; error: string }[] }
const emptyUser = { role: 'student', name: '', email: '', usn: '', section: '', semester: '', department: '' }
const emptyCourse = { code: '', name: '', concept: '', assessment: '', hours: 4, faculty_id: '' }

const roleNames: Record<string, string> = { student: 'Student', faculty: 'Faculty', admin: 'Admin' }

/** Temporary passwords are only ever shown here, once. */
function Passwords({ list, onClose }: { list: Created[]; onClose: () => void }) {
  const csv = 'data:text/csv;charset=utf-8,' + encodeURIComponent(['Name,Email,Temporary password', ...list.map(c => [c.name, c.email, c.temporary_password].map(v => `"${(/^[=+\-@]/.test(v) ? "'" : '') + v.replace(/"/g, '""')}"`).join(','))].join('\r\n'))
  return (
    <Modal title="Temporary passwords" onClose={onClose}>
      <p className="note mb-3">Copy or save these now. They cannot be shown again. Each person must change theirs at first sign-in.</p>
      <div className="table-wrap"><table className="data"><thead><tr><th>Name</th><th>Email</th><th>Password</th></tr></thead><tbody>{list.map(c => <tr key={c.email}><td>{c.name}</td><td>{c.email}</td><td className="font-mono">{c.temporary_password}</td></tr>)}</tbody></table></div>
      <a className="btn sm mt-4" download="temporary-passwords.csv" href={csv}><Download size={15} /> Save list</a>
    </Modal>
  )
}

function People() {
  const { data: me } = useMe()
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('/admin/users') })
  const act = useAct()
  const add = useAct<AddResult>()
  const reset = useAct<{ temporary_password: string }>()
  const [mode, setMode] = useState<'' | 'one' | 'many'>('')
  const [f, setF] = useState(emptyUser)
  const [paste, setPaste] = useState('')
  const [errors, setErrors] = useState<AddResult['errors']>([])
  const [shown, setShown] = useState<Created[]>([])
  const [q, setQ] = useState('')
  if (users.isError) return <Failed error={users.error} retry={users.refetch} />
  if (!users.data) return <Loading />

  const lines = paste.split(/\r?\n/).filter(l => l.trim())
  const rows = lines.map(line => {
    const [name = '', email = '', usn = '', section = '', semester = ''] = line.split(/[,\t]/).map(x => x.trim())
    return { role: 'student', name, email, usn, section, semester, department: 'BBA' }
  })
  const send = (list: object[]) => {
    setErrors([])
    add.mutate({ path: '/admin/users', body: { users: list } }, {
      onSuccess: r => {
        // Keep only the lines that failed, so trying again does not add the same people twice.
        if (mode === 'many') setPaste(r.errors.map(e => lines[e.row - 1]).join('\n'))
        setErrors(r.errors.map((e, i) => ({ ...e, row: i + 1 })))
        if (r.created.length) setShown(r.created)
        if (!r.errors.length) { setMode(''); setF(emptyUser); setPaste('') }
      },
    })
  }
  const list = users.data.filter(u => `${u.name} ${u.email} ${u.usn ?? ''}`.toLowerCase().includes(q.toLowerCase()))
  const bind = (k: keyof typeof emptyUser) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })

  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto">People · {users.data.length}</h3>
        <button className="btn sm" onClick={() => { setErrors([]); setMode('one') }}><Plus size={15} /> Add a person</button>
        <button className="btn sm ghost" onClick={() => { setErrors([]); setMode('many') }}>Paste a class list</button>
      </div>
      <input aria-label="Search people" className="input mt-4" placeholder="Search name, email or register number" value={q} onChange={e => setQ(e.target.value)} />
      <div className="table-wrap mt-3 max-h-[480px] overflow-y-auto"><table className="data min-w-[680px]">
        <thead><tr><th>Name</th><th>Role</th><th>Email</th><th>Register number</th><th>Account</th></tr></thead>
        <tbody>{list.map(u => (
          <tr key={u.id} className={u.active ? '' : 'text-muted'}>
            <td><b>{u.name}</b></td><td>{roleNames[u.role]}</td><td>{u.email}</td><td>{u.usn}</td>
            <td><div className="flex gap-2">
              <button className="btn sm ghost" disabled={u.id === me?.id} onClick={() => act.mutate({ path: `/admin/users/${u.id}`, method: 'PATCH', body: { active: !u.active }, done: u.active ? `${u.name} can no longer sign in` : `${u.name} can sign in again` })}>{u.active ? 'Switch off' : 'Switch on'}</button>
              <button className="btn sm ghost" aria-label={`Reset password for ${u.name}`} disabled={u.id === me?.id} onClick={() => confirm(`Reset the password for ${u.name}? Their current one stops working.`) && reset.mutate({ path: `/admin/users/${u.id}/reset-password` }, { onSuccess: r => setShown([{ name: u.name, email: u.email, ...r }]) })}><KeyRound size={15} /></button>
            </div></td>
          </tr>
        ))}</tbody>
      </table></div>

      {mode && !shown.length && (
        <Modal title={mode === 'one' ? 'Add a person' : 'Paste a class list'} onClose={() => setMode('')}>
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); send(mode === 'one' ? [f.role === 'student' ? f : { ...f, usn: null }] : rows) }}>
            {mode === 'one' ? (
              <>
                <Field label="Role"><select {...bind('role')}><option value="student">Student</option><option value="faculty">Faculty</option><option value="admin">Admin</option></select></Field>
                <div className="two"><Field label="Name"><input {...bind('name')} required /></Field><Field label="Email"><input {...bind('email')} type="email" required /></Field></div>
                {f.role === 'student'
                  ? <div className="two"><Field label="Register number"><input {...bind('usn')} required minLength={3} /></Field><Field label="Section"><input {...bind('section')} /></Field><Field label="Semester"><input {...bind('semester')} /></Field></div>
                  : <Field label="Department"><input {...bind('department')} /></Field>}
              </>
            ) : (
              <>
                <p className="text-sm">One student per line, copied from Excel or typed with commas: name, email, register number, section, semester.</p>
                <Field label="Students"><textarea className="input font-mono text-sm!" rows={8} required value={paste} onChange={e => setPaste(e.target.value)} placeholder="Full Name, name@example.com, 24BBA001, A, IV" /></Field>
              </>
            )}
            {errors.length > 0 && <div className="note r" role="alert">{errors.map(e => <div key={e.row}>{mode === 'many' && <b>Line {e.row}: </b>}{e.error}</div>)}</div>}
            <button className="btn justify-self-start" disabled={add.isPending}>{mode === 'one' ? 'Create account' : `Create ${plural(rows.length, 'account')}`}</button>
          </form>
        </Modal>
      )}
      {shown.length > 0 && <Passwords list={shown} onClose={() => setShown([])} />}
    </div>
  )
}

function Courses() {
  const courses = useCourses()
  const users = useQuery({ queryKey: ['users'], queryFn: () => api<User[]>('/admin/users') })
  const act = useAct()
  const [f, setF] = useState<typeof emptyCourse | null>(null)
  const [editing, setEditing] = useState(false)
  const faculty = users.data?.filter(u => u.role === 'faculty' && u.active) ?? []
  const edit = ({ faculty_name: _, ...c }: Course) => { setEditing(true); setF(c) }
  const bind = (k: 'code' | 'name' | 'concept' | 'assessment') => ({ className: 'input', required: true, maxLength: 160, value: f![k], onChange: (e: { target: { value: string } }) => setF({ ...f!, [k]: e.target.value }) })
  return (
    <div className="card mt-6">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto">Courses · {courses.data?.length ?? 0}</h3>
        <button className="btn sm" onClick={() => { setEditing(false); setF({ ...emptyCourse, faculty_id: faculty[0]?.id ?? '' }) }}><Plus size={15} /> Add a course</button>
      </div>
      <div className="table-wrap mt-3"><table className="data min-w-[680px]">
        <thead><tr><th>Course</th><th>Concept</th><th>Assessment</th><th>In-charge</th><th>Hours</th><th></th></tr></thead>
        <tbody>{courses.data?.map(c => (
          <tr key={c.code}><td><b>{c.code}</b> {c.name}</td><td>{c.concept}</td><td>{c.assessment}</td><td>{c.faculty_name}</td><td>{c.hours}</td>
            <td><div className="flex gap-2"><button className="btn sm ghost" onClick={() => edit(c)}>Edit</button><button className="px-1 text-[13px] font-semibold underline" onClick={() => confirm(`Remove ${c.code}? Past requests keep their details.`) && act.mutate({ path: `/admin/courses/${c.code}`, method: 'DELETE', done: `${c.code} removed` })}>Remove</button></div></td></tr>
        ))}</tbody>
      </table></div>
      {f && (
        <Modal title={editing ? `Edit ${f.code}` : 'Add a course'} onClose={() => setF(null)}>
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/admin/courses', method: 'PUT', body: f, done: 'Course saved' }, { onSuccess: () => setF(null) }) }}>
            <div className="two"><Field label="Code"><input {...bind('code')} disabled={editing} pattern="[A-Za-z0-9\-]{2,20}" /></Field><Field label="Name"><input {...bind('name')} /></Field></div>
            <Field label="Current unit or concept"><input {...bind('concept')} /></Field>
            <Field label="Assessment"><input {...bind('assessment')} /></Field>
            <div className="two">
              <Field label="Notional hours"><input className="input" type="number" min={1} max={60} required value={f.hours} onChange={e => setF({ ...f, hours: Number(e.target.value) })} /></Field>
              <Field label="Course in-charge"><select className="input" required value={f.faculty_id} onChange={e => setF({ ...f, faculty_id: e.target.value })}><option value="" disabled>Choose</option>{faculty.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></Field>
            </div>
            <button className="btn justify-self-start" disabled={act.isPending}>Save course</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

export default function Admin() {
  const { data: meta } = useMeta()
  const act = useAct()
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker="Academic office" title="People and courses" sub="Add the class list, name each course in-charge and keep the current unit up to date." />
      <People />
      <Courses />
      {meta?.demo && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-[22px] bg-sun p-6">
          <div><h3>Reset sample data</h3><p className="text-sm">Puts the sample people and requests back as they were. It refuses to run once real accounts exist.</p></div>
          <button className="btn navy" disabled={act.isPending} onClick={() => confirm('Delete everything and reload the sample data?') && act.mutate({ path: '/admin/reset-demo', done: 'Sample data restored' })}>Reset</button>
        </div>
      )}
    </div></section>
  )
}
