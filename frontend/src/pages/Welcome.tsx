import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { Field, Head, Loading } from '../components/common'
import { ForumPicker, joinBody } from '../components/ForumPicker'
import { useAct, useForums, useMe, useMeta, type Meta, type User } from '../lib/api'
import { academicYears } from '../lib/utils'
import { Upload } from './Account'

const Part = ({ n, title, children }: { n: number; title: string; children: React.ReactNode }) => (
  <section className="card grid gap-4"><h3 className="flex items-center gap-2.5"><span className="num">{n}</span>{title}</h3>{children}</section>
)

/** The first page a student sees: a picture, four details and their forums. Everything else can wait. */
export default function Welcome() {
  const { data: me } = useMe(), { data: meta } = useMeta()
  if (!me || !meta) return <Loading />
  return <Profile me={me} meta={meta} />
}

function Profile({ me, meta }: { me: User; meta: Meta }) {
  const navigate = useNavigate()
  const act = useAct(), forums = useForums()
  const [f, setF] = useState({ personal_email: me.personal_email || me.email, usn: me.usn ?? '', section: me.section ?? '', semester: me.semester ?? '' })
  const [picked, setPicked] = useState<Record<string, string>>({})
  const teacher = me.class_teacher_name || 'the academic office'
  const open = forums.data?.filter(x => x.login && x.mine?.status !== 'active') ?? [], mine = forums.data?.filter(x => x.mine?.status === 'active') ?? []
  const bind = (k: keyof typeof f) => ({ className: 'input', required: true, value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) })
  const asking = Object.keys(picked).length > 0

  const save = async () => {
    const at = meta.semesters.indexOf(f.semester)
    const body = {
      ...f, class_name: me.class_name || 'BBA', degree: me.degree || 'BBA', specialization: me.specialization ?? '', academic_year: academicYears(meta.today)[1],
      year: at < 0 ? me.year || '1st year' : ['1st year', '2nd year', '3rd year', '4th year'][at >> 1],
    }
    try {
      await act.mutateAsync({ path: '/profile/student', method: 'PUT', body })
      if (asking) await act.mutateAsync({ path: '/forums/join', body: joinBody(picked), done: `Sent to ${teacher} to confirm` })
      else await act.mutateAsync({ path: '/forums/asked', method: 'PUT', done: 'Your profile is ready' })
      navigate('/room')
    } catch { /* the reason is already on screen */ }
  }
  const later = () => act.mutateAsync({ path: '/forums/asked', method: 'PUT' }).then(() => navigate('/room'), () => {})

  return (
    <section className="pt-9 pb-16"><div className="wrap max-w-3xl!">
      <Head kicker="Welcome" title={`Hello, ${me.name}`} sub="Three small steps, and you are in." />
      <form className="mt-6 grid gap-5" onSubmit={e => { e.preventDefault(); save() }}>
        <Part n={1} title="Your picture">
          <div className="flex flex-wrap items-center gap-5"><Avatar user={me} size={96} /><div className="grid gap-2"><Upload kind="photo" label={me.photo ? 'Change photo' : 'Add a photo'} longest={512} /><p className="text-sm text-muted">Your teachers can see it.</p></div></div>
        </Part>
        <Part n={2} title="Check your details">
          <div className="two">
            <Field label="Email ID"><input {...bind('personal_email')} type="email" maxLength={160} autoComplete="email" /></Field>
            <Field label="Register number (USN)"><input {...bind('usn')} minLength={3} maxLength={40} autoCapitalize="characters" /></Field>
            <Field label="Semester"><select {...bind('semester')}><option value="" disabled>Choose</option>{(f.semester && !meta.semesters.includes(f.semester) ? [f.semester, ...meta.semesters] : meta.semesters).map(s => <option key={s}>{s}</option>)}</select></Field>
            <Field label="Section"><input {...bind('section')} maxLength={60} placeholder="A" /></Field>
          </div>
        </Part>
        <Part n={3} title="Which forums are you in?">
          {mine.length > 0 && <p className="note g">You are already in {mine.map(x => `${x.name} (${x.mine!.role})`).join(' and ')}.</p>}
          {open.length > 0
            ? <><p className="text-sm">Tick your forums and say what you do there. {teacher} gets your request and confirms it. In none? Leave this empty.</p><ForumPicker forums={open} picked={picked} onChange={setPicked} teacher={teacher} /></>
            : forums.data && <p className="text-sm text-muted">No other forums yet. You can come back to this under Forums.</p>}
        </Part>
        <div className="flex flex-wrap items-center gap-4">
          <button className="btn" disabled={act.isPending || !forums.data}>{asking ? `Save and send to ${teacher}` : 'Save and start'}</button>
          <button type="button" className="text-sm font-semibold underline" disabled={act.isPending} onClick={later}>Do this later</button>
        </div>
      </form>
    </div></section>
  )
}
