import { useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, History, Upload as UploadIcon } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'
import { api, useAct, useMe, useMeta, type Login, type User } from '../lib/api'
import { readFile } from '../lib/campus'
import { plural } from '../lib/utils'
import { Field } from './common'
import type { LoginFile } from './Logins'

const DETAILS = ['degree', 'specialization', 'class_name', 'section', 'semester'] as const
type Detail = typeof DETAILS[number]
type Person = Record<Detail | 'name' | 'email' | 'usn' | 'department', string>
type Row = Person & { state: 'new' | 'same' | 'join' | 'move' | 'no'; why: string }
type Read = { rows: Row[]; has: string[]; missing: Detail[]; note: string; twin: { id: string; name: string; teacher_name: string; students: number } | null }
type Answer = { class: { id: string; name: string }; created: Login[]; updated: number; joined: string[]; mailed: number; errors: { row: number; error: string }[]; file: string }
/** What the page gets back: the one-time logins, and the classes that now exist. */
export type Saved = { classes: { id: string; name: string }[]; created: Login[]; files: LoginFile[]; added: number; mailed: number | null }

const labels: Record<Detail, string> = { degree: 'Degree', specialization: 'Specialization', class_name: 'Class', section: 'Section', semester: 'Semester' }
const hints: Record<Detail, string> = { degree: 'BBA', specialization: 'Finance', class_name: 'BBA 2nd year', section: 'A', semester: '' }
const AT_ONCE = 150, SAMPLE_AT_ONCE = 20   // making passwords safe takes time, so a long list goes in parts. Sample accounts may send fewer.

/** What everyone in the list has in common, such as the semester. */
const shared = (rows: Person[], k: Detail) => { const all = new Set(rows.map(r => r[k]).filter(Boolean)); return all.size === 1 ? [...all][0] : '' }
/** BBA Finance · Sem IV · Section A. The server makes the same name when none is typed. */
const nameFor = (rows: Person[]) => {
  const d = Object.fromEntries(DETAILS.map(k => [k, shared(rows, k)])) as Record<Detail, string>
  return [[d.degree || d.class_name, d.specialization].filter(Boolean).join(' '), d.semester && `Sem ${d.semester}`, d.section && `Section ${d.section}`].filter(Boolean).join(' · ')
}
const groupOf = (r: Person) => [r.class_name, r.semester, r.section].join('|').toLowerCase()

/**
 * A class list from Excel becomes a class, and each student gets a login: choose the file, check what was read, create.
 * With `into`, the students are added to that class. The page keeps the result, because the first passwords are shown only once.
 */
export function UploadClass({ into, teachers, earlier = 0, onSaved, onHandle }: {
  into?: { id: string; name: string }; teachers?: User[]; earlier?: number; onSaved: (s: Saved) => void; onHandle?: (id: string) => void
}) {
  const { data: meta } = useMeta()
  const step = useMe().data?.demo ? SAMPLE_AT_ONCE : AT_ONCE
  const qc = useQueryClient()
  const read = useAct<Read>()
  const [list, setList] = useState<Read | null>(null)
  const [fill, setFill] = useState<Partial<Record<Detail, string>>>({})
  const [name, setName] = useState('')
  const [split, setSplit] = useState(true)
  const [teacher, setTeacher] = useState('')
  const [paste, setPaste] = useState('')
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState('')
  const [send, setSend] = useState(true)

  const look = (body: object) => read.mutate(
    { path: '/class-list/read?' + new URLSearchParams({ class_id: into?.id ?? '', teacher_id: teacher }), body },
    { onSuccess: r => { setList(r); setFill({}); setName(''); setSplit(true) } },
  )
  const choose = async (f?: File) => {
    if (!f) return
    if (f.size > 2_900_000) return void toast.error('This file is too large. Keep only the class list in it.')
    try { look({ data: await readFile(f) }) } catch (e) { toast.error((e as Error).message) }
  }

  if (!list) return (
    <div className="grid gap-4">
      {teachers && !into && (
        <Field label="Class teacher (you can choose later too)">
          <select className="input" value={teacher} onChange={e => setTeacher(e.target.value)}><option value="">Nobody yet</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
        </Field>
      )}
      <label
        onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); choose(e.dataTransfer.files[0]) }}
        className={`grid cursor-pointer justify-items-center gap-2 rounded-[18px] border-2 border-dashed px-5 py-9 text-center transition-colors focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-blue ${over ? 'border-green bg-tint-green' : 'border-line bg-field'}`}>
        <span className="grid size-13 place-items-center rounded-full bg-sky text-head"><UploadIcon size={24} aria-hidden /></span>
        <b className="text-lg text-head">{read.isPending ? 'Reading the list…' : 'Choose your class list'}</b>
        <span className="text-sm text-muted">Excel (.xlsx) or CSV, up to 1000 students. You can also drop the file here.</span>
        <input type="file" className="sr-only" aria-label="Choose your class list" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={read.isPending} onChange={e => { choose(e.target.files?.[0]); e.target.value = '' }} />
      </label>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <a className="btn sm ghost" href="/api/classes/template.xlsx" download><FileSpreadsheet size={16} aria-hidden /> Download the template</a>
        <p className="min-w-56 flex-1 text-sm text-muted">Your own Excel works too. It needs each student's name, and an email or a register number. Degree, specialization, class, section and semester are read if they are there.</p>
      </div>
      {earlier > 0 && (
        <button type="button" className="note flex w-full items-center gap-3 text-left" disabled={read.isPending} onClick={() => look({ earlier: true })}>
          <History size={20} className="flex-none text-link" aria-hidden /><span><b>Use the list that is already here</b><br />{plural(earlier, 'student')} from an earlier upload {earlier === 1 ? 'has' : 'have'} no login yet.</span>
        </button>
      )}
      <details className="rounded-[14px] border border-line p-4">
        <summary className="cursor-pointer text-sm font-semibold">Or paste it from Excel</summary>
        <textarea aria-label="Paste the class list" className="input mt-3 font-mono text-sm!" rows={6} value={paste} onChange={e => setPaste(e.target.value)} placeholder={'Name\tEmail ID\tRegister number\tSemester\nAnanya Rao\tananya@example.com\t24BBAR0101\t4'} />
        <button type="button" className="btn sm mt-3" disabled={!paste.trim() || read.isPending} onClick={() => look({ text: paste })}>Read this list</button>
      </details>
    </div>
  )

  const good = list.rows.filter(r => r.state !== 'no'), bad = list.rows.filter(r => r.state === 'no')
  const count = (s: Row['state']) => list.rows.filter(r => r.state === s).length
  const filled: Person[] = good.map(({ state: _, why: __, ...r }) => ({ ...r, ...Object.fromEntries(list.missing.filter(k => fill[k]).map(k => [k, fill[k]!])) }))
  // A list of a whole year or department has several sections. Each one is a class of its own.
  const groups = into ? [] : [...new Set(filled.map(groupOf))].map(g => filled.filter(r => groupOf(r) === g))
  const several = groups.length > 1 && groups.length <= 30
  const parts = several && split ? groups : [filled]

  const create = async () => {
    const made: Saved = { classes: [], created: [], files: [], added: 0, mailed: meta?.mail && send ? 0 : null }
    const failed: string[] = []
    let updated = 0, joined = 0
    try {
      for (const [n, rows] of parts.entries()) {
        let target = into
        for (let i = 0; i < rows.length; i += step) {
          setBusy(parts.length > 1 ? `Class ${n + 1} of ${parts.length}…` : rows.length > step ? `${i} of ${rows.length} done…` : 'Creating…')
          const r = await api<Answer>(target ? `/classes/${target.id}/students` : '/classes', 'POST', target ? { rows: rows.slice(i, i + step), send_mail: made.mailed !== null } : { rows: rows.slice(i, i + step), send_mail: made.mailed !== null, name: parts.length > 1 ? '' : name.trim(), teacher_id: teacher })
          target = r.class
          if (!made.classes.some(c => c.id === target!.id)) made.classes.push(target)
          made.created.push(...r.created)
          if (r.file) made.files.push({ name: r.class.name, file: r.file, count: r.created.length })
          failed.push(...r.errors.map(e => `${rows[i + e.row - 1]?.name || `Line ${e.row}`}: ${e.error}`))
          updated += r.updated
          joined += r.joined.length
          if (made.mailed !== null) made.mailed += r.mailed
        }
      }
    } catch (e) {
      toast.error(made.classes.length ? `Stopped before the end. ${(e as Error).message} What was made so far is saved.` : (e as Error).message, { duration: 12_000 })
    }
    setBusy('')
    if (!made.classes.length) return
    const news = [updated && `${plural(updated, 'student')} updated`, joined && `${plural(joined, 'student')} joined`].filter(Boolean).join(', ')
    made.added = made.created.length + joined
    if (!made.created.length || news) toast.success(news || 'Saved')
    if (failed.length) toast.error(`${plural(failed.length, 'line')} could not be saved. ${failed.slice(0, 3).join(' ')}`, { duration: 12_000 })
    qc.invalidateQueries({ predicate: q => q.queryKey[0] !== 'meta' })
    onSaved(made)
  }

  return (
    <form className="grid gap-4" onSubmit={e => { e.preventDefault(); create() }}>
      <div className="flex flex-wrap gap-2">
        {count('new') > 0 && <span className="badge approved">{plural(count('new'), 'new login')}</span>}
        {count('same') > 0 && <span className="badge planned">{count('same')} already in this class</span>}
        {count('join') > 0 && <span className="badge planned">{count('join')} with an account join this class</span>}
        {count('move') > 0 && <span className="badge requested">{count('move')} move here from another class of yours</span>}
        {bad.length > 0 && <span className="badge submitted">{plural(bad.length, 'line')} left out</span>}
      </div>
      <p className="text-sm">Read from your list: {list.has.join(', ')}.</p>
      {list.note && <p className="note">{list.note}</p>}
      {list.twin && (
        <div className="note flex flex-wrap items-center gap-3">
          <span className="min-w-56 flex-1">{list.twin.students} of these students are already in <b>{list.twin.name}</b>{list.twin.teacher_name && <>, the class of <b>{list.twin.teacher_name}</b></>}. Do you teach them a subject? Then use that class.</span>
          {onHandle && <button type="button" className="btn sm" onClick={() => onHandle(list.twin!.id)}>Add it to my classes</button>}
        </div>
      )}
      {!into && good.length > 0 && (several && split
        ? null
        : <Field label="Name of the class"><input className="input" maxLength={80} placeholder={nameFor(filled) || 'e.g. BBA Finance · Sem IV · Section A'} value={name} onChange={e => setName(e.target.value)} /></Field>)}
      {several && (
        <fieldset className="grid gap-2.5 sm:grid-cols-2">
          <legend className="mb-2 text-[13px] font-semibold">This list has {groups.length} sections</legend>
          <label className="opt"><input type="radio" name="split" checked={split} onChange={() => setSplit(true)} /><span><b>Make {groups.length} classes</b><br />{groups.slice(0, 4).map(g => `${nameFor(g) || 'No section'} (${g.length})`).join(', ')}{groups.length > 4 && ` and ${groups.length - 4} more`}</span></label>
          <label className="opt"><input type="radio" name="split" checked={!split} onChange={() => setSplit(false)} /><span><b>Keep everyone in one class</b><br />{plural(filled.length, 'student')} together</span></label>
        </fieldset>
      )}
      {list.missing.length > 0 && good.length > 0 && (
        <fieldset className="rounded-[18px] bg-paper p-5">
          <legend className="sr-only">Details for everyone</legend>
          <p className="mb-3 text-sm"><b>For everyone in this list.</b> Your list does not have these. Events are matched by semester and specialization, so they are worth filling in.</p>
          <div className="two">
            {list.missing.map(k => (
              <Field key={k} label={labels[k]}>
                {k === 'semester'
                  ? <select className="input" value={fill[k] ?? ''} onChange={e => setFill({ ...fill, [k]: e.target.value })}><option value="">Leave empty</option>{meta?.semesters.map(s => <option key={s}>{s}</option>)}</select>
                  : <input className="input" maxLength={60} placeholder={hints[k]} value={fill[k] ?? ''} onChange={e => setFill({ ...fill, [k]: e.target.value })} />}
              </Field>
            ))}
          </div>
        </fieldset>
      )}
      <div className="table-wrap max-h-[34dvh] overflow-y-auto rounded-xl border border-line"><table className="data min-w-[640px]">
        <thead><tr><th>Name</th><th>Email</th><th>Register number</th><th>Class</th><th>What happens</th></tr></thead>
        <tbody>{[...bad, ...good].map((r, i) => (
          <tr key={i} className={r.state === 'no' ? 'bg-tint-coral' : ''}>
            <td><b>{r.name || 'No name'}</b></td><td className="break-all">{r.email}</td><td>{r.usn}</td>
            <td>{[r.class_name, r.section, r.semester && `Sem ${r.semester}`, r.specialization].filter(Boolean).join(' · ')}</td>
            <td>{r.state === 'new' ? 'New login' : r.why}</td>
          </tr>
        ))}</tbody>
      </table></div>
      {count('new') > 0 && (meta?.mail
        ? <label className="opt"><input type="checkbox" checked={send} onChange={e => setSend(e.target.checked)} /><span><b>Email each student their own login</b><br />{plural(good.filter(r => r.state === 'new' && r.email).length, 'new student')} {good.filter(r => r.state === 'new' && r.email).length === 1 ? 'has' : 'have'} an email address in this list. Check the names and addresses above first.</span></label>
        : <p className="note">{meta?.demo ? 'This practice account sends no emails.' : 'Email is not set up on this site yet, so you hand out the logins yourself.'} You get them in an Excel file next.</p>)}
      <div className="flex flex-wrap items-center gap-2.5">
        <button className="btn" disabled={!good.length || !!busy}>{busy || (into ? `Add ${plural(good.length, 'student')}` : parts.length > 1 ? `Create ${parts.length} classes` : 'Create the class')}</button>
        <button type="button" className="btn ghost" disabled={!!busy} onClick={() => setList(null)}>Choose another list</button>
        {busy && <span className="text-sm text-muted" role="status">Please keep this page open.</span>}
      </div>
    </form>
  )
}
