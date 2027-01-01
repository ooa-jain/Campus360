import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, useAct, useDepartment, useMeta, useTeachers, type Department, type Login, type User } from '../lib/api'
import { plural } from '../lib/utils'
import { Failed, Field } from './common'
import { Logins, type LoginFile } from './Logins'
import { Template, UploadTimetable } from './Timetable'
import { UploadButton } from './Upload'

type Row = { id: string; semester: string; section: string; specialization: string; code: string; subject: string; teacher: string }
type Read = { saved: boolean; added: number; sections: number; errors: string[]; people: { name: string; email: string }[]; subjects: string[]; created: Login[]; file: string; mailed: number }

const post = async (file: File, query = '') => {
  const res = await fetch(`/api/admin/teaching/import${query}`, { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } })
  const data = await res.json().catch(() => null)
  if (!res.ok) throw new Error(data?.detail || 'The file could not be uploaded.')
  return data as Read
}

/** Which teacher takes which subject in which section. The office checks what was read before anything is saved. */
function Mapping({ count }: { count: number }) {
  const qc = useQueryClient(), act = useAct(), { data: meta } = useMeta()
  const list = useQuery({ queryKey: ['teaching'], queryFn: () => api<Row[]>('/admin/teaching'), enabled: count > 0 })
  const [file, setFile] = useState<File | null>(null)
  const [read, setRead] = useState<Read | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [send, setSend] = useState(false)
  const [logins, setLogins] = useState<{ list: Login[]; files: LoginFile[]; mailed: number | null } | null>(null)
  const run = async (f: File, save: boolean) => {
    setBusy(true)
    setError('')
    try {
      const r = await post(f, save ? `?save=true&send_mail=${send}` : '')
      if (!save) { setFile(f); setRead(r) } else {
        setFile(null)
        setRead(null)
        toast.success(`${plural(r.added, 'line')} saved for ${plural(r.sections, 'section')}`)
        if (r.created.length) setLogins({ list: r.created, files: [{ name: 'faculty', file: r.file, count: r.created.length }], mailed: send ? r.mailed : null })
        qc.invalidateQueries({ predicate: q => q.queryKey[0] !== 'meta' })
      }
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return (
    <section className="border-t border-line pt-6">
      <h4 className="text-lg font-bold">Faculty mapping{count > 0 && ` · ${count}`}</h4>
      <p className="mt-1 text-sm text-muted">Which teacher takes which subject in which section. A student's request then goes to the right teacher. New faculty and new subjects in the file are added too. Two teachers for one subject: write two lines.</p>
      <div className="mt-4 flex flex-wrap gap-2.5"><UploadButton label="Upload the faculty list" busy={busy} onFile={f => run(f, false)} /><Template kind="faculty-mapping" /></div>
      {error && <p className="note r mt-3" role="alert">{error}</p>}
      {read && file && (
        <div className="mt-4 grid gap-3 rounded-2xl bg-paper p-5 text-sm">
          <p><b>{plural(read.added, 'line')}</b> for {plural(read.sections, 'section')}. Nothing is saved yet.</p>
          {read.people.length > 0 && <details open={read.people.length < 8}><summary className="cursor-pointer font-semibold">{plural(read.people.length, 'new faculty login')}</summary><ul className="mt-1">{read.people.map(p => <li key={p.email} className="break-words">{p.name} · {p.email}</li>)}</ul></details>}
          {read.subjects.length > 0 && <details open={read.subjects.length < 8}><summary className="cursor-pointer font-semibold">{plural(read.subjects.length, 'new subject')}</summary><ul className="mt-1">{read.subjects.map(s => <li key={s}>{s}</li>)}</ul></details>}
          {read.errors.length > 0 && <div className="note r max-h-40 overflow-y-auto"><b>Left out:</b>{read.errors.map((e, i) => <div key={i}>{e}</div>)}</div>}
          {read.people.length > 0 && meta?.mail && <label className="opt bg-surface"><input type="checkbox" checked={send} onChange={e => setSend(e.target.checked)} /><span><b>Email each new teacher their login</b><br />Check the names and addresses above first.</span></label>}
          <p className="text-muted">The sections in this file replace what is here for them. Other sections stay.</p>
          <div className="flex flex-wrap gap-2"><button type="button" className="btn sm" disabled={busy} onClick={() => run(file, true)}><Check size={15} aria-hidden /> {busy ? 'Saving…' : 'Save this list'}</button><button type="button" className="btn sm ghost" disabled={busy} onClick={() => { setRead(null); setFile(null) }}>Cancel</button></div>
        </div>
      )}
      {!!list.data?.length && (
        <details className="mt-4"><summary className="cursor-pointer text-sm font-semibold">See the list</summary>
          <div className="table-wrap mt-3 max-h-96 overflow-y-auto"><table className="data min-w-[620px]">
            <thead><tr><th>Subject</th><th>Teacher</th><th>Semester</th><th>Section</th><th>Specialization</th><th></th></tr></thead>
            <tbody>{list.data.map(r => <tr key={r.id}><td><b>{r.subject}</b><br />{r.code}</td><td>{r.teacher}</td><td>{r.semester || 'All'}</td><td>{r.section || 'All'}</td><td>{r.specialization || 'All'}</td><td><button className="text-[13px] font-semibold underline" onClick={() => confirm(`Remove ${r.teacher} from ${r.subject}?`) && act.mutate({ path: `/admin/teaching/${r.id}`, method: 'DELETE', done: 'Removed' })}>Remove</button></td></tr>)}</tbody>
          </table></div>
        </details>
      )}
      {logins && <Logins {...logins} door="faculty" onClose={() => setLogins(null)} />}
    </section>
  )
}

function Rules({ d, teachers }: { d: Department; teachers: User[] }) {
  const act = useAct(), qc = useQueryClient()
  const [f, setF] = useState({ specializations: d.specializations.join('\n'), plan_template: d.plan_template, area_chair: d.area_chair, program_coordinator: d.program_coordinator })
  const people = (k: 'area_chair' | 'program_coordinator', label: string) => (
    <div>
      <Field label={label}><select className="input" value="" onChange={e => setF({ ...f, [k]: [...f[k], e.target.value] })}><option value="">{f[k].length ? 'Add another' : 'Choose a faculty member'}</option>{teachers.filter(t => !f[k].includes(t.id)).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
      <div className="mt-2 flex flex-wrap gap-2">{f[k].map(id => { const name = teachers.find(t => t.id === id)?.name ?? 'Left'; return <button key={id} type="button" className="chip on" aria-label={`Remove ${name}`} onClick={() => setF({ ...f, [k]: f[k].filter(x => x !== id) })}>{name} ✕</button> })}</div>
    </div>
  )
  return (
    <form className="grid gap-5" onSubmit={e => {
      e.preventDefault()
      act.mutate({ path: '/admin/department', method: 'PUT', done: 'Department saved', body: { ...f, specializations: f.specializations.split('\n').map(s => s.trim()).filter(Boolean) } }, { onSuccess: () => qc.invalidateQueries({ queryKey: ['meta'] }) })
    }}>
      <div className="two">{people('area_chair', 'Area chair')}{people('program_coordinator', 'Program coordinator')}</div>
      <p className="text-sm text-muted">Both check and sign the proof of an event that is not on the calendar. The teachers plan only after that. If nobody is chosen here, the teacher checks the proof.</p>
      <div className="two">
        <Field label="Specializations, one on each line"><textarea className="input" rows={6} value={f.specializations} onChange={e => setF({ ...f, specializations: e.target.value })} /></Field>
        <Field label="Assessment plan format (optional)"><textarea className="input" rows={6} maxLength={4000} value={f.plan_template} onChange={e => setF({ ...f, plan_template: e.target.value })} placeholder="One activity on each line. Teachers can start their plan from this." /></Field>
      </div>
      <button className="btn sm justify-self-start" disabled={act.isPending}>Save</button>
    </form>
  )
}

/** What the department sets up once, and again for a new semester. */
export function DepartmentCard() {
  const d = useDepartment(), teachers = useTeachers()
  if (d.isError) return <Failed error={d.error} retry={d.refetch} />
  if (!d.data || !teachers.data) return null
  return (
    <div className="card mt-6 grid gap-6">
      <div><h3>Department</h3><p className="mt-1 text-sm text-muted">Who verifies, the specializations, who teaches what, and the timetable.</p></div>
      <Rules d={d.data} teachers={teachers.data} />
      <Mapping count={d.data.teaching} />
      <section className="border-t border-line pt-6">
        <h4 className="text-lg font-bold">Timetable{d.data.timetable > 0 && ` · ${plural(d.data.timetable, 'class hour')}`}</h4>
        <p className="mt-1 mb-4 text-sm text-muted">Upload the faculty list first. Teachers can also upload the timetable of their own classes, at least 3 weeks before the classes start.</p>
        <UploadTimetable />
      </section>
    </div>
  )
}
