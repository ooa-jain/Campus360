import { Camera, IdCard, Trash2 } from 'lucide-react'
import { useState, type ChangeEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { Avatar, pictureOf } from '../components/Avatar'
import { Field, Head, Stats } from '../components/common'
import { LetterModal } from '../components/Letter'
import { ApiError, useAct, useLetters, useMe, useMeta, useRegister, useRequests, type LetterData, type User } from '../lib/api'
import { tone } from '../lib/campus'
import { shrink } from '../lib/picture'
import { academicYears } from '../lib/utils'
import { MyRoles } from './EventsCalendar'

const years = ['1st year', '2nd year', '3rd year', '4th year']
const semesters = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII']
/** A button that opens the camera or the gallery, shrinks the picture and saves it. */
export function Upload({ kind, label, longest, what = 'Photo' }: { kind: 'photo' | 'id_card' | 'signature'; label: string; longest: number; what?: string }) {
  const act = useAct()
  const [busy, setBusy] = useState(false)
  const pick = async (e: ChangeEvent<HTMLInputElement>) => {
    const chosen = e.target.files?.[0]
    e.target.value = ''   // so the same file can be chosen again
    if (!chosen) return
    setBusy(true)
    try {
      await act.mutateAsync({ path: `/profile/${kind}`, method: 'PUT', body: { image: await shrink(chosen, longest) }, done: kind === 'id_card' ? 'ID card saved' : `${what} saved` })
    } catch (error) {
      // Answers from the server are already shown by useAct.
      if (!(error instanceof ApiError)) toast.error((error as Error).message)
    }
    setBusy(false)
  }
  const Icon = kind === 'photo' ? Camera : IdCard
  return (
    <label className={`btn sm ghost cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 ${busy ? 'opacity-60' : ''}`}>
      <Icon size={16} aria-hidden />{busy ? 'Saving…' : label}
      <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={pick} />
    </label>
  )
}

function Remove({ kind, what }: { kind: 'photo' | 'id_card' | 'signature'; what: string }) {
  const act = useAct()
  return <button type="button" className="btn sm ghost" disabled={act.isPending} onClick={() => confirm(`Remove your ${what}?`) && act.mutate({ path: `/profile/${kind}`, method: 'DELETE', done: `Your ${what} was removed` })}><Trash2 size={15} aria-hidden />Remove</button>
}

function Choose({ label, value, options, onChange }: { label: string; value: string; options: string[]; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      <select className="input" required value={value} onChange={e => onChange(e.target.value)}>
        <option value="" disabled>Choose</option>
        {(value && !options.includes(value) ? [value, ...options] : options).map(o => <option key={o}>{o}</option>)}
      </select>
    </Field>
  )
}

function StudentForm({ me }: { me: User }) {
  const act = useAct()
  const { data: meta } = useMeta()
  const [f, setF] = useState({
    personal_email: me.personal_email ?? me.email, usn: me.usn ?? '', class_name: me.class_name ?? '', section: me.section ?? '',
    year: me.year ?? '', academic_year: me.academic_year ?? '', semester: me.semester ?? '', degree: me.degree ?? '', specialization: me.specialization ?? '',
  })
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v })
  const bind = (k: keyof typeof f) => ({ className: 'input', required: true, value: f[k], onChange: (e: { target: { value: string } }) => set(k)(e.target.value) })
  return (
    <form className="card grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/profile/student', method: 'PUT', body: f, done: 'Profile saved' }) }}>
      <h3>My details</h3>
      <div className="two">
        <Field label="Email ID"><input {...bind('personal_email')} type="email" maxLength={160} autoComplete="email" /></Field>
        <Field label="Register number (USN)"><input {...bind('usn')} minLength={3} maxLength={40} autoCapitalize="characters" /></Field>
        <Field label="Degree"><input {...bind('degree')} required={false} maxLength={60} placeholder="BBA" /></Field>
        {meta?.specializations.length
          ? <Field label="Specialization"><select className="input" value={f.specialization} onChange={e => set('specialization')(e.target.value)}><option value="">Not chosen yet</option>{[...new Set([...(f.specialization ? [f.specialization] : []), ...meta.specializations])].map(s => <option key={s}>{s}</option>)}</select></Field>
          : <Field label="Specialization"><input {...bind('specialization')} required={false} maxLength={60} placeholder="Finance" /></Field>}
        <Field label="Class"><input {...bind('class_name')} maxLength={60} placeholder="BBA" /></Field>
        <Field label="Section"><input {...bind('section')} maxLength={60} placeholder="A" /></Field>
        <Choose label="Year" value={f.year} options={years} onChange={set('year')} />
        <Choose label="Academic year" value={f.academic_year} options={meta ? academicYears(meta.today) : []} onChange={set('academic_year')} />
        <Choose label="Semester" value={f.semester} options={semesters} onChange={set('semester')} />
      </div>
      <p className="text-sm text-muted">Campus events are matched to your semester and specialization.{me.class_teacher_name && <> Your class teacher is <b className="text-ink">{me.class_teacher_name}</b>.</>}</p>
      <button className="btn justify-self-start" disabled={act.isPending}>Save my details</button>
    </form>
  )
}

function StaffForm({ me }: { me: User }) {
  const act = useAct()
  const [f, setF] = useState({ name: me.name, employee_id: me.employee_id ?? '', official_email: me.official_email ?? '', personal_email: me.personal_email ?? '', department: me.department ?? '' })
  const bind = (k: keyof typeof f) => ({ className: 'input', maxLength: 160, value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <form className="card grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/profile/staff', method: 'PUT', body: f, done: 'Profile saved' }) }}>
      <h3>My details</h3>
      <div className="two">
        <Field label="Name"><input {...bind('name')} required autoComplete="name" /></Field>
        <Field label="Employee ID (optional)"><input {...bind('employee_id')} maxLength={40} /></Field>
        <Field label="Official email (JAIN University)"><input {...bind('official_email')} type="email" required placeholder="name@jainuniversity.ac.in" /></Field>
        <Field label="Personal email"><input {...bind('personal_email')} type="email" required /></Field>
        <Field label="Department (optional)"><input {...bind('department')} /></Field>
      </div>
      <button className="btn justify-self-start" disabled={act.isPending}>Save my details</button>
    </form>
  )
}

/** How a forum shows itself to students. */
function ForumForm({ me }: { me: User }) {
  const act = useAct()
  const { data: meta } = useMeta()
  const [f, setF] = useState({ name: me.name, tagline: me.tagline ?? '', about: me.about ?? '', contact: me.contact ?? '', link: me.link ?? '', color: me.color ?? 'coral' })
  const bind = (k: keyof typeof f) => ({ className: 'input', value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  return (
    <form className="card grid gap-4" onSubmit={e => { e.preventDefault(); act.mutate({ path: '/profile/forum', method: 'PUT', body: f, done: 'Forum profile saved' }) }}>
      <h3>About our forum</h3>
      <Field label="Name of the forum"><input {...bind('name')} required maxLength={160} /></Field>
      <Field label="One line that says it all"><input {...bind('tagline')} maxLength={100} placeholder="e.g. Markets, money and the people behind them" /></Field>
      <Field label="What we do"><textarea {...bind('about')} required rows={5} maxLength={4000} placeholder="What students can expect, and how to join in." /></Field>
      <div className="two">
        <Field label="Email for questions (optional)"><input {...bind('contact')} type="email" maxLength={160} /></Field>
        <Field label="Link, such as Instagram (optional)"><input {...bind('link')} type="url" maxLength={500} placeholder="https://" /></Field>
      </div>
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">Our colour</legend>
        <div className="flex flex-wrap gap-2.5">{meta?.forum_colors.map(c => (
          <label key={c} className="cursor-pointer"><input type="radio" name="color" className="peer sr-only" checked={f.color === c} onChange={() => setF({ ...f, color: c })} /><span className="block size-11 rounded-full border-4 border-white outline-2 outline-transparent peer-checked:outline-head peer-focus-visible:outline-blue" style={{ background: tone(c).background }} /><span className="sr-only">{c}</span></label>
        ))}</div>
      </fieldset>
      <button className="btn justify-self-start" disabled={act.isPending}>Save</button>
    </form>
  )
}

function PasswordForm({ me }: { me: User }) {
  const act = useAct()
  const navigate = useNavigate()
  const empty = { current: '', new: '', again: '' }
  const [f, setF] = useState(empty)
  const mismatch = !!f.again && f.new !== f.again
  return (
    <form className="card grid gap-4" onSubmit={e => {
      e.preventDefault()
      act.mutate({ path: '/auth/password', body: { current: f.current, new: f.new }, done: 'Password changed. Other devices are signed out.' }, { onSuccess: () => { setF(empty); if (me.must_change_password && (me.role === 'student' || me.profile_done)) navigate(me.role === 'student' ? '/welcome' : '/room') } })
    }}>
      <h3>{me.has_password ? 'Change password' : 'Choose a password'}</h3>
      {!me.has_password && <p className="text-sm text-muted">You sign in with a code by email. If you like, choose a password too, for when you cannot open your email.</p>}
      {me.has_password && <Field label="Current password"><input className="input" type="password" required autoComplete="current-password" value={f.current} onChange={e => setF({ ...f, current: e.target.value })} /></Field>}
      <Field label="New password (10 characters or more)"><input className="input" type="password" required minLength={10} autoComplete="new-password" value={f.new} onChange={e => setF({ ...f, new: e.target.value })} /></Field>
      <Field label="New password again"><input className="input" type="password" required autoComplete="new-password" value={f.again} onChange={e => setF({ ...f, again: e.target.value })} /></Field>
      {mismatch && <p className="note r" role="alert">The two new passwords are different.</p>}
      <button className="btn justify-self-start" disabled={mismatch || act.isPending}>{me.has_password ? 'Change password' : 'Save password'}</button>
    </form>
  )
}

function EventEmails({ me }: { me: User }) {
  const act = useAct()
  return (
    <label className="card flex cursor-pointer items-start gap-3">
      <input type="checkbox" className="mt-1 size-5 flex-none accent-(--color-link)" checked={me.event_emails} disabled={act.isPending} onChange={e => act.mutate({ path: '/event-emails', method: 'PUT', body: { on: e.target.checked }, done: e.target.checked ? 'Event emails are on' : 'Event emails are off' })} />
      <span><b>Emails about events</b><span className="block text-sm text-muted">At most two a week. Your login and sign-in codes always come.</span></span>
    </label>
  )
}

/** The student's own numbers and letters. */
function Record() {
  const register = useRegister(), requests = useRequests(), letters = useLetters()
  const [letter, setLetter] = useState<LetterData | null>(null)
  const list = requests.data ?? []
  return (
    <>
      <Stats items={[
        ['Events', new Set(list.filter(r => !['declined', 'withdrawn'].includes(r.status)).map(r => r.trip)).size], ['Subjects completed', list.filter(r => r.status === 'approved').length],
        ['Study hours', list.reduce((a, r) => a + r.hours_logged, 0)], ['AoL score this month', register.data?.rows[0]?.score ?? 0, '%'],
      ]} />
      <div className="mt-5 flex flex-wrap gap-2.5">
        <Link className="btn sm" to="/register">My AoL record</Link>
        {letters.data?.map(l => <button key={l.code} className="btn sm green" onClick={() => setLetter(l)}>{l.label}</button>)}
      </div>
      {letter && <LetterModal letter={letter} onClose={() => setLetter(null)} />}
    </>
  )
}

export default function Account() {
  const { data: me } = useMe()
  if (!me) return null
  const student = me.role === 'student', forum = me.role === 'forum', card = pictureOf(me, 'id_card')
  const logins = [me.username, !forum && me.email, student && me.usn].filter(Boolean)
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker={forum ? 'Forum account' : 'My account'} title={me.name} sub={`You sign in with ${logins.join(' or ')}.`} />
      {me.must_change_password ? (
        <div className="mt-5 max-w-xl">
          <p className="note mb-5">You signed in with a temporary password. Choose your own to continue.</p>
          <PasswordForm me={me} />
        </div>
      ) : (
        <>
          {!me.profile_done && <p className="note mt-5">{forum ? 'Please say what your forum does, so students know what to expect.' : <>Please fill in your details and save them, so your {student ? 'course in-charge and the academic office have' : 'students and the academic office have'} the right information.</>}</p>}
          {student && <><Record /><MyRoles /></>}
          <div className="mt-6 grid items-start gap-5 lg:grid-cols-[320px_1fr]">
            <div className="grid gap-5">
              <div className="card grid justify-items-center gap-4 text-center">
                <Avatar user={me} size={128} />
                <div className="flex flex-wrap justify-center gap-2">
                  <Upload kind="photo" label={forum ? me.photo ? 'Change logo' : 'Add your logo' : me.photo ? 'Change photo' : 'Add a photo'} what={forum ? 'Logo' : 'Photo'} longest={512} />
                  {me.photo && <Remove kind="photo" what={forum ? 'logo' : 'photo'} />}
                </div>
                <p className="text-sm text-muted">{forum ? 'Your logo shows on your page, on your events and everywhere your forum is named.' : student ? 'Faculty and the academic office can see your photo.' : 'Other faculty and the academic office can see your photo.'}</p>
              </div>
              {student && (
                <div className="card grid gap-3">
                  <h3>ID card (optional)</h3>
                  {card && <img src={card} alt="Your ID card" className="w-full rounded-xl border border-line" />}
                  <div className="flex flex-wrap gap-2">
                    <Upload kind="id_card" label={card ? 'Change ID card' : 'Upload ID card'} longest={1600} />
                    {card && <Remove kind="id_card" what="ID card" />}
                  </div>
                  <p className="text-sm text-muted">Upload a clear picture, or just enter your USN. Only you and the academic office can see the card.</p>
                </div>
              )}
              {(me.role === 'admin' || me.duties.length > 0) && (
                <div className="card grid gap-3">
                  <h3>My signature</h3>
                  {me.signature && <img src={`/api/people/${me.id}/signature?at=${encodeURIComponent(me.signature)}`} alt="Your signature" className="max-h-28 w-fit rounded-xl border border-line bg-white p-2" />}
                  <div className="flex flex-wrap gap-2"><Upload kind="signature" label={me.signature ? 'Change my signature' : 'Upload my signature'} longest={700} what="Signature" />{me.signature && <Remove kind="signature" what="signature" />}</div>
                  <p className="text-sm text-muted">Sign on white paper and take a picture. It is added when you verify the proof of an outside event. Students never see it.</p>
                </div>
              )}
              {student && <EventEmails me={me} />}
            </div>
            <div className="grid gap-5">
              {student ? <StudentForm me={me} /> : forum ? <ForumForm me={me} /> : <StaffForm me={me} />}
              <PasswordForm me={me} />
            </div>
          </div>
        </>
      )}
    </div></section>
  )
}
