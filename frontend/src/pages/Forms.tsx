import { ArrowRight, Plus } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { Failed, Head, Loading } from '../components/common'
import { useAct, useMe } from '../lib/api'
import { tone } from '../lib/campus'
import { starters, useForms, type CampusForm } from '../lib/forms'
import { fmtDate, plural } from '../lib/utils'

export const State = ({ f }: { f: CampusForm }) => <span className={`badge ${f.status === 'draft' ? '' : f.shut ? 'submitted' : 'approved'}`}>{f.status === 'draft' ? 'Not shared yet' : f.shut ? 'Closed' : 'Open'}</span>

/** Every form of the forum, and a new one from a starter. */
export default function Forms() {
  const { data: me } = useMe()
  const forms = useForms(), act = useAct<CampusForm>(), navigate = useNavigate()
  if (forms.isError) return <Failed error={forms.error} retry={forms.refetch} />
  if (!forms.data || !me) return <Loading />
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker={me.role === 'forum' ? me.name : 'Academic office'} title="Forms" sub="Make a form, share its link, and see the answers as they arrive. The link opens only the form: nobody needs a login, and nobody gets into Campus360 with it." />
      <h3 className="mt-8 mb-3">Start a new form</h3>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {starters.map(s => (
          <button key={s.key} disabled={act.isPending} onClick={() => act.mutate({ path: '/forms', body: s.make() }, { onSuccess: f => navigate(`/forms/${f.id}`) })} className="rounded-[18px] border-2 border-dashed border-head/40 p-4 text-left transition-transform hover:-translate-y-0.5">
            <span className="mb-2 grid size-9 place-items-center rounded-full bg-sun"><Plus size={20} aria-hidden /></span><b className="block text-head">{s.name}</b><span className="text-[13px] text-muted">{s.about}</span>
          </button>
        ))}
      </div>
      <h3 className="mt-9 mb-3">{me.role === 'forum' ? 'Our forms' : 'All forms'} · {forms.data.length}</h3>
      {forms.data.length === 0 && <p className="note max-w-xl">No forms yet. Choose a starter above. You can change everything in it.</p>}
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {forms.data.map(f => (
          <li key={f.id}><Link to={`/forms/${f.id}${f.answers ? '?show=answers' : ''}`} className="flex h-full flex-col overflow-hidden rounded-[22px] bg-surface shadow-[0_14px_40px_rgba(18,28,59,.07)] transition-transform hover:-translate-y-0.5">
            <span className="block h-3" style={{ background: tone(f.color).background }} />
            <span className="flex flex-1 flex-col p-5">
              <span className="flex items-start justify-between gap-3"><b className="min-w-0 font-display text-lg leading-tight break-words text-head">{f.title}</b><State f={f} /></span>
              <span className="mt-1 text-[13px] text-muted">{me.role === 'admin' && `${f.by} · `}{f.event ? `For ${f.event.title}` : `Made ${fmtDate(f.created_at)}`}</span>
              <span className="mt-auto flex items-end justify-between pt-5"><span><b className="num-display text-3xl">{f.answers}</b> <span className="text-sm text-muted">{plural(f.answers, 'answer').replace(/^\d+ /, '')}</span></span><ArrowRight size={20} aria-hidden /></span>
            </span>
          </Link></li>
        ))}
      </ul>
    </div></section>
  )
}
