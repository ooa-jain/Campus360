import { ArrowLeft, ArrowUpRight, CalendarDays, CircleCheck, KeyRound, Mail, Pencil, Plus, Search, Settings2, Trash2, UserPlus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Avatar } from '../components/Avatar'
import { Failed, Field, Head, Loading, Modal, Stats } from '../components/common'
import { ForumMark } from '../components/ForumMark'
import { Logins } from '../components/Logins'
import { Big } from '../components/Motion'
import { Timetable, UploadTimetable } from '../components/Timetable'
import { ClassTabs } from '../components/TopTabs'
import { UploadClass, type Saved } from '../components/UploadClass'
import { api, useAct, useClasses, useClassForum, useClassPage, useForumRequests, useMe, useMeta, useTeachers, type ClassCard, type ClassDetail, type ClassForumEvent, type ClassStudent, type Classmate, type ForumRequest, type Login, type User } from '../lib/api'
import { useChosenClass } from '../lib/chosen'
import { tone } from '../lib/campus'
import { fmtRange, fmtShort, plural } from '../lib/utils'

const LOOSE = 'none'   // students who are not in a class yet; only the academic office sees them
const facts = (s: { specialization?: string; semester?: string; section?: string }) => [s.specialization, s.semester && `Semester ${s.semester}`, s.section && `Section ${s.section}`].filter(Boolean).join(' · ')

/** Students who say they are in a forum. The class teacher knows them, so the class teacher confirms. */
function Requests({ list, admin }: { list: ForumRequest[]; admin: boolean }) {
  const act = useAct()
  const [declining, setDeclining] = useState<ForumRequest | null>(null)
  const [reason, setReason] = useState('')
  const answer = (r: ForumRequest, approve: boolean, why = '') =>
    act.mutate({ path: `/forum-requests/${r.id}`, body: { approve, reason: why }, done: approve ? `${r.student.name} is now in ${r.forum}` : 'Request declined' }, { onSuccess: () => { setDeclining(null); setReason('') } })
  return (
    <section className="mt-6 rounded-[22px] bg-sun p-5 sm:p-7" aria-label="Forum requests">
      <h3>{plural(list.length, 'student')} waiting for your word</h3>
      <p className="mt-1 text-sm">They say they are in a forum. Confirm the ones you know are right.</p>
      <ul className="mt-4 grid max-h-96 gap-2.5 overflow-y-auto">
        {list.map(r => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-[16px] bg-surface p-3.5">
            <Avatar user={r.student} size={42} />
            <div className="min-w-48 flex-1 text-sm">
              <b className="text-base">{r.student.name}</b> <span className="text-muted">for</span> <b>{r.forum}</b> <span className="badge planned">{r.role}</span>
              <span className="block text-muted">{[facts(r.student), admin && r.student.class_teacher_name, `asked ${fmtShort(r.asked_at)}`].filter(Boolean).join(' · ')}</span>
              {r.note && <span className="mt-0.5 block break-words">“{r.note}”</span>}
            </div>
            <div className="flex gap-2">
              <button className="btn sm green" disabled={act.isPending} onClick={() => answer(r, true)}>Confirm</button>
              <button className="btn sm ghost" disabled={act.isPending} onClick={() => setDeclining(r)}>Decline</button>
            </div>
          </li>
        ))}
      </ul>
      {declining && (
        <Modal title={`Decline ${declining.student.name}?`} onClose={() => setDeclining(null)}>
          <form className="grid gap-4" onSubmit={e => { e.preventDefault(); answer(declining, false, reason) }}>
            <Field label="Reason for the student (optional)"><input className="input" maxLength={400} value={reason} onChange={e => setReason(e.target.value)} placeholder="e.g. Ask the forum's president to add you" /></Field>
            <button className="btn justify-self-start" disabled={act.isPending}>Decline</button>
          </form>
        </Modal>
      )}
    </section>
  )
}

function EditStudent({ s, classId, classes, onClose }: { s: ClassStudent; classId: string; classes: ClassCard[]; onClose: () => void }) {
  const act = useAct()
  const { data: meta } = useMeta()
  const [f, setF] = useState({
    name: s.name, email: s.email, username: s.username ?? '', usn: s.usn ?? '', degree: s.degree ?? '', specialization: s.specialization ?? '', class_name: s.class_name ?? '', section: s.section ?? '', semester: s.semester ?? '',
  })
  const now = classId === LOOSE ? '' : classId
  const [group, setGroup] = useState(now)
  const bind = (k: keyof typeof f) => ({ className: 'input', maxLength: k === 'name' || k === 'email' ? 160 : 60, value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <Modal title={`Edit ${s.name}`} onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: `/students/${s.id}`, method: 'PUT', body: { ...f, username: f.username || null, ...(group !== now ? { class_id: group } : {}) }, done: 'Details saved' }, { onSuccess: onClose }) }}>
        <div className="two">
          <Field label="Name"><input {...bind('name')} required /></Field>
          <Field label="Email"><input {...bind('email')} type="email" required={!!s.email || !f.usn} /></Field>
          <Field label="Register number"><input {...bind('usn')} maxLength={40} required={!f.email} /></Field>
          <Field label="Username"><input {...bind('username')} maxLength={40} minLength={3} required={!!s.username} pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,39}" title="Letters, numbers, dots and dashes" autoCapitalize="none" spellCheck={false} /></Field>
          <Field label="Degree"><input {...bind('degree')} /></Field>
          <Field label="Specialization"><input {...bind('specialization')} list="specialization-list" /><datalist id="specialization-list">{meta?.specializations.map(s => <option key={s} value={s} />)}</datalist></Field>
          <Field label="Class"><input {...bind('class_name')} /></Field>
          <Field label="Section"><input {...bind('section')} /></Field>
          <Field label="Semester"><select {...bind('semester')}><option value="">Not known</option>{[...(f.semester && !meta?.semesters.includes(f.semester) ? [f.semester] : []), ...(meta?.semesters ?? [])].map(x => <option key={x}>{x}</option>)}</select></Field>
        </div>
        {(classes.length > 1 || !now) && (
          <Field label="Which class is this student in?">
            <select className="input" value={group} onChange={e => setGroup(e.target.value)}>{!now && <option value="">Not in a class yet</option>}{classes.map(c => <option key={c.id} value={c.id}>{c.name}{c.teacher_name && `, ${c.teacher_name}`}</option>)}</select>
          </Field>
        )}
        <button className="btn justify-self-start" disabled={act.isPending}>Save</button>
      </form>
    </Modal>
  )
}

function EditClass({ c, teachers, onClose, onGone }: { c: ClassDetail; teachers?: User[]; onClose: () => void; onGone: () => void }) {
  const act = useAct()
  const { data: meta } = useMeta()
  const [f, setF] = useState({ name: c.name, section: c.section, semester: c.semester })
  const [teacher, setTeacher] = useState(c.teacher_id)
  const bind = (k: keyof typeof f) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <Modal title="Edit this class" onClose={onClose}>
      <form className="grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: `/classes/${c.id}`, method: 'PUT', body: { ...f, ...(teachers ? { teacher_id: teacher } : {}) }, done: 'Class saved' }, { onSuccess: onClose }) }}>
        <Field label="Name of the class"><input {...bind('name')} required maxLength={80} /></Field>
        <div className="two">
          <Field label="Semester"><select {...bind('semester')}><option value="">Different or not known</option>{meta?.semesters.map(x => <option key={x}>{x}</option>)}</select></Field>
          <Field label="Section"><input {...bind('section')} maxLength={60} /></Field>
        </div>
        <p className="text-sm text-muted">A new semester or section is given to every student in the class, so at the end of a semester you change it once, here.</p>
        {teachers && <Field label="Class teacher"><select className="input" value={teacher} onChange={e => setTeacher(e.target.value)}><option value="">Nobody yet</option>{teachers.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>}
        <div className="flex flex-wrap items-center gap-4">
          <button className="btn" disabled={act.isPending}>Save</button>
          {!c.signed_in && <button type="button" className="text-[13px] font-semibold underline" disabled={act.isPending} onClick={() => confirm(`Delete ${c.name} and the ${plural(c.students.length, 'login')} in it? Do this only for a class that was added by mistake. It cannot be undone.`) && act.mutate({ path: `/classes/${c.id}`, method: 'DELETE', done: `${c.name} was deleted` }, { onSuccess: onGone })}>Delete this class</button>}
        </div>
      </form>
    </Modal>
  )
}

const NotYet = ({ s, className }: { s: ClassStudent; className: string }) => (
  <span className={`badge ${s.login_mail === 'failed' ? 'submitted' : 'requested'} ${className}`}>{s.login_mail === 'failed' ? 'Email could not be sent' : s.login_mail === 'waiting' ? 'Email on its way' : s.login_mail === 'sent' ? 'Login emailed, not signed in yet' : 'Not signed in yet'}</span>
)

/** The students of one class, with the forums they work in. */
function Students({ c, admin, classes, onLogins, onAdd }: { c: ClassDetail; admin: boolean; classes: ClassCard[]; onLogins: (s: Saved) => void; onAdd: () => void }) {
  const act = useAct()
  const { data: meta } = useMeta()
  const post = meta?.mail ? ' Those with an email address get it by email.' : ''
  const [editing, setEditing] = useState<ClassStudent | null>(null)
  const [q, setQ] = useState('')
  const [busy, setBusy] = useState(false)
  const loose = c.id === LOOSE, change = c.change || (admin && loose)
  const all = c.students, newcomers = all.filter(s => !s.signed_in && s.active), failed = newcomers.filter(s => s.login_mail === 'failed')
  const list = all.filter(s => `${s.name} ${s.email} ${s.usn ?? ''} ${s.username ?? ''} ${s.section ?? ''} ${s.specialization ?? ''} ${s.forums.map(f => f.name).join(' ')}`.toLowerCase().includes(q.trim().toLowerCase()))
  // Only what differs between the students is worth a line under each name.
  const varies = (['specialization', 'semester', 'section'] as const).filter(k => new Set(all.map(s => s[k])).size > 1)

  const fresh = async (people: ClassStudent[], ask: string) => {
    if (!confirm(ask)) return
    setBusy(true)
    const made: Saved = { classes: [c], created: [], files: [], added: 0, mailed: meta?.mail ? 0 : null }
    try {
      for (let i = 0; i < people.length; i += 150) {
        const r = await api<{ created: Login[]; file: string; mailed: number }>(`/classes/${c.id}/logins`, 'POST', { student_ids: people.slice(i, i + 150).map(s => s.id), send_mail: !!meta?.mail })
        if (made.mailed !== null) made.mailed += r.mailed
        made.created.push(...r.created)
        made.files.push({ name: c.name, file: r.file, count: r.created.length })
      }
    } catch (e) { toast.error((e as Error).message) }
    setBusy(false)
    if (made.created.length) onLogins(made)
  }
  return (
    <div className="card">
      <div className="flex flex-wrap items-center gap-2.5">
        <h3 className="mr-auto">Students · {all.length}</h3>
        {change && !!meta?.mail && failed.length > 0 && <button className="btn sm ghost" disabled={busy} onClick={() => fresh(failed, `${plural(failed.length, 'email')} could not be sent. Make new passwords for these students and email them again? If the daily limit was reached, do this tomorrow.`)}><Mail size={15} aria-hidden /> Email {failed.length} again</button>}
        {change && newcomers.length > 0 && <button className="btn sm ghost" disabled={busy} onClick={() => fresh(newcomers, `Make new passwords for the ${plural(newcomers.length, 'student')} who have not signed in yet? The ones you sent before stop working.${post}`)}><KeyRound size={15} aria-hidden /> New logins for {newcomers.length} not signed in</button>}
        {c.change && <button className="btn sm" onClick={onAdd}><UserPlus size={15} aria-hidden /> Add students</button>}
      </div>
      {all.length > 8 && <label className="relative mt-4 block"><span className="sr-only">Search students</span><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input pl-10!" placeholder="Search name, register number or forum" value={q} onChange={e => setQ(e.target.value)} /></label>}
      <div className="table-wrap mt-3 md:max-h-[640px] md:overflow-y-auto md:[&_th]:sticky md:[&_th]:top-0 md:[&_th]:z-1 md:[&_th]:bg-surface"><table className="data">
        <thead className="max-md:hidden"><tr><th>Student</th><th>Forums and role</th><th>Events</th><th>Signs in with</th>{change && <th><span className="sr-only">Actions</span></th>}</tr></thead>
        <tbody>{list.map(s => (
          <tr key={s.id} className={s.active ? '' : 'text-muted'}>
            <td className="align-top"><Link to={`/passport/${s.id}`} className="flex items-center gap-2.5 font-bold underline-offset-4 hover:underline"><Avatar user={s} />{s.name}</Link>
              <div className="ml-9.5 text-[13px] text-muted">
                {s.usn && <span className="block">{s.usn}</span>}
                {varies.length > 0 && <span className="block">{[varies.includes('specialization') && s.specialization, varies.includes('semester') && s.semester && `Sem ${s.semester}`, varies.includes('section') && s.section && `Section ${s.section}`].filter(Boolean).join(' · ')}</span>}
                <div className="text-ink md:hidden">
                  {s.forums.map(f => <span key={f.id} className="block"><b>{f.name}</b> {f.role}</span>)}
                  <span className="block break-all text-muted">{s.username ?? s.email}</span>
                  {!s.signed_in && <NotYet s={s} className="mt-1" />}
                </div>
              </div></td>
            <td className="align-top max-md:hidden">{s.forums.map(f => <span key={f.id} className="block text-[13px]"><b>{f.name}</b> {f.role}</span>)}</td>
            <td className="align-top max-md:hidden">{s.events || ''}</td>
            <td className="align-top text-[13px] break-all max-md:hidden">{s.username ?? s.email}{!s.signed_in && <NotYet s={s} className="mt-1 flex! w-fit" />}</td>
            {change && <td className="align-top"><div className="flex justify-end gap-0.5 max-md:flex-col">
              <button className="rounded-full p-2 hover:bg-paper" aria-label={`Edit ${s.name}`} title="Edit" onClick={() => setEditing(s)}><Pencil size={16} /></button>
              <button className="rounded-full p-2 hover:bg-paper" aria-label={`New password for ${s.name}`} title="New password" disabled={busy} onClick={() => fresh([s], `Make a new password for ${s.name}? The current one stops working.${meta?.mail && s.email ? ` It goes to ${s.email}.` : ''}`)}><KeyRound size={16} /></button>
              {!s.signed_in && <button className="rounded-full p-2 hover:bg-paper" aria-label={`Remove ${s.name}`} title="Remove" onClick={() => confirm(`Remove ${s.name}? Do this only for a line that was uploaded by mistake.`) && act.mutate({ path: `/students/${s.id}`, method: 'DELETE', done: `${s.name} was removed` })}><Trash2 size={16} /></button>}
            </div></td>}
          </tr>
        ))}</tbody>
      </table></div>
      {all.length === 0 && <p className="note mt-4">No students in this class yet.</p>}
      {all.length > 0 && list.length === 0 && <p className="mt-3 text-sm text-muted">No student matches “{q.trim()}”.</p>}
      {editing && <EditStudent s={editing} classId={c.id} classes={classes.filter(x => x.change)} onClose={() => setEditing(null)} />}
    </div>
  )
}

const Mate = ({ p, note, tick }: { p: Classmate; note: string; tick?: boolean }) => (
  <li className="flex items-center gap-2.5 rounded-2xl bg-paper py-2 pr-3.5 pl-2 text-sm">
    <Avatar user={p} size={34} />
    <span className="min-w-0"><Link to={`/passport/${p.id}`} className="block truncate font-bold underline-offset-4 hover:underline">{p.name}</Link><span className="block text-[13px] text-muted">{note}</span></span>
    {tick && <CircleCheck size={17} className="ml-auto flex-none text-good" aria-label="Was there" />}
  </li>
)

function EventRow({ e, past }: { e: ClassForumEvent; past?: boolean }) {
  const came = e.people.filter(p => p.came).length
  return (
    <li className="border-t border-line py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <Link to={e.link} className="inline-flex items-center gap-1 font-bold text-head underline-offset-4 hover:underline">{e.title}<ArrowUpRight size={15} aria-hidden /></Link>
        <span className="text-[13px] text-muted">{[fmtRange(e.date_from, e.date_to), e.venue].filter(Boolean).join(' · ')}</span>
      </div>
      {e.people.length > 0 ? (
        <>
          <p className="mt-1 text-[13px] font-semibold">{past ? `${came} of ${e.people.length} from this class ${came === 1 ? 'was' : 'were'} there` : `${e.people.length} from this class`}</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">{e.people.map(p => <Mate key={p.id} p={p} note={past && p.came ? `${p.as} · was there` : p.as} tick={p.came} />)}</ul>
        </>
      ) : <p className="mt-1 text-[13px] text-muted">{past ? 'Nobody from this class took part.' : 'Nobody from this class has signed up yet.'}</p>}
    </li>
  )
}

/** One forum, seen from this class: who works in it, what is coming up, and who took part. */
function InForum({ classId, forumId, onBack }: { classId: string; forumId: string; onBack: () => void }) {
  const forum = useClassForum(classId, forumId)
  const top = useRef<HTMLDivElement>(null)
  useEffect(() => { if (top.current && top.current.getBoundingClientRect().top < 0) top.current.scrollIntoView({ block: 'start' }) }, [forumId])
  const f = forum.data
  return (
    <div ref={top} className="card scroll-mt-24 overflow-hidden p-0!">
      {forum.isError ? <div className="p-6"><p className="note r">{forum.error.message}</p><button className="btn sm mt-4" onClick={onBack}>Back to all students</button></div> : !f ? <Loading /> : (
        <>
          <header className="flex flex-wrap items-end justify-between gap-4 px-6 pt-5 pb-6 sm:px-7" style={tone(f.color)}>
            <div className="min-w-0 flex-1 basis-60">
              <button className="-ml-1 mb-5 inline-flex items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline" onClick={onBack}><ArrowLeft size={16} aria-hidden /> All students</button>
              <Big as="h3" text={f.name} max="38px" />
              {f.tagline && <p className="mt-2 text-sm">{f.tagline}</p>}
            </div>
            <Link to={`/forums/${f.id}`} className="btn sm bg-surface! text-ink!">Open the forum's page</Link>
          </header>
          <div className="grid gap-8 p-6 sm:p-7">
            {!f.login && <p className="note">This forum has no login of its own yet. Its members come from the college's committee lists.</p>}
            <section>
              <h3>In this forum from your class · {f.members.length}</h3>
              {f.members.length ? <ul className="mt-3 grid gap-2 sm:grid-cols-2">{f.members.map(p => <Mate key={p.id} p={p} note={p.role} />)}</ul> : <p className="mt-2 text-sm text-muted">Nobody from this class works in this forum.</p>}
            </section>
            <section>
              <h3>Coming up · {f.coming.length}</h3>
              {f.coming.length ? <ul className="mt-3">{f.coming.map(e => <EventRow key={e.id} e={e} />)}</ul> : <p className="mt-2 text-sm text-muted">This forum has nothing planned right now.</p>}
            </section>
            <section>
              <h3>Who took part · {plural(f.past.length, 'event')}</h3>
              {f.past.length ? <ul className="mt-3">{f.past.map(e => <EventRow key={e.id} e={e} past />)}</ul> : <p className="mt-2 text-sm text-muted">No events in the last twelve months.</p>}
            </section>
          </div>
        </>
      )}
    </div>
  )
}

/** The list at the side: every forum, with how many of this class work in it. */
function AllForums({ c, open, onOpen }: { c: ClassDetail; open: string; onOpen: (id: string) => void }) {
  const list = [...c.forums].sort((a, b) => b.here - a.here || b.coming - a.coming || a.name.localeCompare(b.name))
  return (
    <nav className="card p-4!" aria-label="All forums">
      <h3 className="px-2">All forums · {list.length}</h3>
      <p className="mt-0.5 px-2 text-[13px] text-muted">Choose one to see who from this class works in it, and its events.</p>
      {list.length === 0 && <p className="note mt-3">No forums yet. The academic office creates them.</p>}
      <ul className="mt-3 flex gap-1.5 overflow-x-auto pb-1 lg:grid lg:max-h-[660px] lg:overflow-y-auto lg:pb-0">
        {list.map(f => (
          <li key={f.id} className="flex-none lg:flex-auto">
            <button aria-pressed={f.id === open} onClick={() => onOpen(f.id === open ? '' : f.id)} className={`flex w-full items-center gap-3 rounded-2xl border-2 p-2 text-left max-lg:w-64 ${f.id === open ? 'border-head bg-paper' : 'border-transparent max-lg:border-line hover:bg-paper'}`}>
              <ForumMark f={f} />
              <span className="min-w-0 flex-1 text-sm"><b className="block leading-tight">{f.name}</b>
                <span className={`text-[13px] ${f.here ? 'font-semibold text-good' : 'text-muted'}`}>{f.here ? `${f.here} from this class` : 'Nobody from this class'}</span>
                {f.coming > 0 && <span className="flex items-center gap-1 text-[13px] text-muted"><CalendarDays size={13} aria-hidden />{plural(f.coming, 'event')} coming up</span>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  )
}

function OneClass({ id, admin, classes, teachers, onSaved }: { id: string; admin: boolean; classes: ClassCard[]; teachers?: User[]; onSaved: (s: Saved) => void }) {
  const page = useClassPage(id)
  const act = useAct()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [form, setForm] = useState<'add' | 'edit' | null>(null)
  const forum = params.get('forum') ?? ''
  const openForum = (f: string) => setParams(f ? { forum: f } : {}, { replace: true })
  if (page.isError) return <div className="mt-8"><p className="note r">{page.error.message}</p><Link className="btn sm mt-4" to="/classes">Back to my classes</Link></div>
  if (!page.data) return <Loading />
  const c = page.data, loose = c.id === LOOSE
  return (
    <>
      <div className="mt-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-3xl!">{c.name}</h2>
          <p className="mt-1 text-sm text-muted">{loose ? 'These students have an account, but no class teacher. Edit a student to choose the class.' : c.change && !admin ? 'You are the class teacher.' : `Class teacher: ${c.teacher_name || 'nobody yet'}`}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {c.change && <button className="btn sm ghost" onClick={() => setForm('edit')}><Settings2 size={15} aria-hidden /> Edit class</button>}
          {!c.change && !admin && <button className="btn sm ghost" disabled={act.isPending} onClick={() => confirm(`Take ${c.name} off your classes? The class itself stays.`) && act.mutate({ path: `/classes/${c.id}/handle`, method: 'DELETE', done: `${c.name} is off your classes` }, { onSuccess: () => navigate('/classes') })}>Take off my classes</button>}
        </div>
      </div>
      <Stats items={[['Students', c.students.length], ['Have signed in', c.students.filter(s => s.signed_in).length], ['In a forum', c.students.filter(s => s.forums.length).length], ['Times at an event', c.students.reduce((n, s) => n + s.events, 0)]]} />
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="min-w-0 max-lg:order-2">
          {forum ? <InForum key={forum} classId={c.id} forumId={forum} onBack={() => openForum('')} /> : <Students c={c} admin={admin} classes={classes} onLogins={onSaved} onAdd={() => setForm('add')} />}
        </div>
        <div className="min-w-0"><AllForums c={c} open={forum} onOpen={openForum} /></div>
      </div>
      {!loose && <section className="card mt-6"><h3>Timetable</h3><p className="mt-1 mb-4 text-sm text-muted">Upload it at least 3 weeks before the classes start. Plans for missed classes then get the right times.</p><UploadTimetable /><Timetable classId={c.id} /></section>}
      {form === 'add' && <Modal wide title={`Add students to ${c.name}`} onClose={() => setForm(null)}><UploadClass into={c} onSaved={s => { setForm(null); onSaved(s) }} /></Modal>}
      {form === 'edit' && <EditClass c={c} teachers={admin ? teachers : undefined} onClose={() => setForm(null)} onGone={() => navigate('/classes')} />}
    </>
  )
}

/** A teacher who takes a subject in a class adds it here. They can look at it; the class teacher still runs it. */
function PickClass({ list, onPick, onClose }: { list: ClassCard[]; onPick: (id: string) => void; onClose: () => void }) {
  const [q, setQ] = useState('')
  const shown = list.filter(c => `${c.name} ${c.teacher_name}`.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <Modal title="Which class do you teach?" onClose={onClose}>
      <p className="text-sm">For a class that already has a class teacher. You see its students and their forums. The class teacher is told.</p>
      <input className="input mt-4" aria-label="Search classes" placeholder="Search class or class teacher" value={q} onChange={e => setQ(e.target.value)} />
      <ul className="mt-2 max-h-[46dvh] overflow-y-auto">
        {shown.map(c => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-3"><span className="min-w-0"><b>{c.name}</b><span className="block text-[13px] text-muted">{[c.teacher_name || 'No class teacher yet', plural(c.students, 'student')].join(' · ')}</span></span><button className="btn sm" onClick={() => onPick(c.id)}>I teach this class</button></li>
        ))}
      </ul>
      {shown.length === 0 && <p className="mt-3 text-sm text-muted">No other class matches.</p>}
    </Modal>
  )
}

/** My Classes: add a class at the top, the classes this teacher handles beside it, and the open one below with every forum at its side. */
export default function Classes() {
  const { id } = useParams()
  const { data: me } = useMe()
  const admin = me?.role === 'admin'
  const classes = useClasses(), asked = useForumRequests(), chosen = useChosenClass()
  const teachers = useTeachers(admin).data
  const act = useAct()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [box, setBox] = useState<'add' | 'pick' | null>(null)
  const dialog = params.has('add') ? 'add' : box   // the plus in the row of classes is a link, from any page
  const setDialog = (to: 'add' | 'pick' | null) => { if (params.has('add')) setParams({}, { replace: true }); setBox(to) }
  const [logins, setLogins] = useState<Saved | null>(null)   // kept here, because they are shown only once
  if (classes.isError) return <Failed error={classes.error} retry={classes.refetch} />
  if (!me || !classes.data) return <Loading />

  const own = classes.data.classes.filter(c => c.mine), others = classes.data.classes.filter(c => !c.mine)
  const real = own.filter(c => c.id !== LOOSE)
  const open = id ?? (own.length === 1 || !admin ? chosen.id && !admin ? chosen.id : own[0]?.id : undefined)
  const long = !!open && own.length > 6   // many classes: one line to slide through, so the open one stays in view
  const saved = (s: Saved) => { setDialog(null); if (s.created.length) setLogins(s); else if (s.classes.length === 1) navigate(`/classes/${s.classes[0].id}`) }
  const handle = (to: string) => act.mutate({ path: `/classes/${to}/handle`, done: 'Added to your classes' }, { onSuccess: () => { setDialog(null); navigate(`/classes/${to}`) } })
  // One class at a time: a teacher sees the requests of the class that is open. The numbers on the tabs show the others.
  const asks = (asked.data ?? []).filter(r => admin || !r.student.class_id || r.student.class_id === open)
  const pick = !admin && others.length > 0 && <button className="mt-5 text-sm font-semibold underline" onClick={() => setDialog('pick')}>I teach a class that is already here</button>
  const upload = <UploadClass teachers={admin ? teachers : undefined} earlier={classes.data.earlier} onSaved={saved} onHandle={admin ? undefined : handle} />
  const tile = `flex h-full w-full flex-col rounded-[18px] p-4.5 text-left transition-transform hover:-translate-y-0.5 ${long ? 'min-w-58' : ''}`
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      {!admin && <ClassTabs on={open} />}
      {(admin || !own.length) && <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <Head kicker={admin ? 'Academic office' : 'For faculty'} title={admin ? 'Classes' : 'My classes'} sub="Add a class from its Excel list, and every student gets a username and a first password. Then see which forums the class works in." />
        {admin && open && own.length > 1 && <Link className="btn sm ghost" to="/classes">See all classes</Link>}
      </div>}
      {admin && <ul className={`mt-6 gap-3 ${long ? 'flex overflow-x-auto pt-1 pb-2' : 'grid sm:grid-cols-2 lg:grid-cols-4'}`} aria-label="Classes">
        <li className="flex-none">
          <button className={`${tile} border-2 border-dashed border-head/40 bg-transparent`} onClick={() => setDialog('add')}>
            <span className="mb-2 grid size-9 place-items-center rounded-full bg-sun text-head"><Plus size={20} aria-hidden /></span><b className="text-head">Add new class</b><span className="text-[13px] text-muted">Upload the list from Excel</span>
          </button>
        </li>
        {own.map(c => {
          const on = c.id === open
          return (
            <li key={c.id} className="flex-none"><Link to={`/classes/${c.id}`} aria-current={on ? 'page' : undefined} className={`${tile} ${on ? 'bg-navy text-white' : 'bg-surface'}`}>
              <b className={`leading-snug ${on ? '' : 'text-head'}`}>{c.name}</b>
              <span className={`mt-1 text-[13px] ${on ? 'text-[#c3cbe2]' : 'text-muted'}`}>{plural(c.students, 'student')} · {c.signed_in} signed in</span>
              {c.id !== LOOSE && <span className={`text-[13px] ${on ? 'text-[#c3cbe2]' : 'text-muted'}`}>{admin ? c.teacher_name || 'No class teacher yet' : c.change ? 'You are the class teacher' : `Class teacher: ${c.teacher_name || 'nobody yet'}`}</span>}
              {c.asked > 0 && c.change && <span className="badge requested mt-2 w-fit">{c.asked} to confirm</span>}
            </Link></li>
          )
        })}
      </ul>}
      {asks.length > 0 && <Requests list={asks} admin={admin} />}
      {real.length === 0 && !dialog && !open && <div className="card mt-6 max-w-3xl"><h3 className="mb-4 text-2xl">Start with your class list</h3>{upload}{pick}</div>}
      {open && <OneClass key={open} id={open} admin={admin} classes={real} teachers={teachers} onSaved={saved} />}
      {dialog === 'add' && <Modal wide title="Add new class" onClose={() => setDialog(null)}>{upload}{pick}</Modal>}
      {dialog === 'pick' && <PickClass list={others} onPick={handle} onClose={() => setDialog(null)} />}
      {logins && <Logins list={logins.created} files={logins.files} added={logins.added} mailed={logins.mailed} door="student" onClose={() => { const made = logins.classes; setLogins(null); if (made.length === 1 && made[0].id !== open) navigate(`/classes/${made[0].id}`) }} />}
    </div></section>
  )
}
