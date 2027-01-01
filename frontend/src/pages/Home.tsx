import { useQuery } from '@tanstack/react-query'
import { ArrowRight, CalendarCheck, CirclePlay, Trophy } from 'lucide-react'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Failed, Head, Loading, Stats } from '../components/common'
import { Flood, Reveal, Roll } from '../components/Motion'
import { SignIn } from '../components/SignIn'
import { api, useMe, useMeta } from '../lib/api'
import { DownloadApp } from '../components/DownloadApp'
import { file } from '../lib/file'

const tracks = [
  ['College fests', 'Organising, performing and competing.', 'var(--color-tint-coral)', 'fest'],
  ['University sports', 'Inter-university and zonal championships.', 'var(--color-tint-sky)', 'sport'],
  ['Forum events', 'Events run by the campus forums.', 'var(--color-tint-sun)', 'work'],
]
// Whose step it is sets the panel colour.
const tone: Record<string, string> = { Student: '#121c3b', Faculty: '#1e4e8a', Joint: '#1f4d31' }
const pillarText: Record<string, string> = {
  loss: 'Missed topics matched to learning modules, peer notes and bridge sessions.',
  attendance: 'Attendance is regularised only after the teacher\'s activities are complete.',
  performance: 'How the student rejoins discussion and uses the experience in class.',
  assessment: 'Compensatory quizzes, presentations and case work stay on schedule.',
}

export default function Home() {
  const meta = useMeta(), me = useMe()
  const stats = useQuery({
    queryKey: ['stats'],
    queryFn: () => api<{ requests: number; approved: number; hours: number; recognitions: number }>('/public/stats'),
  })
  const [cur, setCur] = useState(0)
  const [who, setWho] = useState('All')
  const trail = useRef<HTMLDivElement>(null)
  const [from, setFrom] = useState(0)

  const go = (i: number) => {
    const r = trail.current!.children[i].getBoundingClientRect()
    setFrom(r.left + r.width / 2)
    setCur(i)
  }

  const next = () => {
    const n = (cur + 1) % (meta.data?.steps.length ?? 1)
    go(n)
    const t = trail.current
    const el = t?.children[n] as HTMLElement | undefined
    if (t && el) t.scrollTo({ left: el.offsetLeft - t.offsetLeft - 200, behavior: 'smooth' })
  }

  return (
    <>
      <header className={`wrap grid items-center gap-8 py-8 md:min-h-[calc(100svh-169px)] xl:min-h-[calc(100svh-109px)] ${me.data ? 'min-h-[calc(100svh-106px)]' : 'lg:grid-cols-[1.25fr_1fr] lg:gap-12'}`}>
        <div className="min-w-0">
        <h1 className={`big ${me.data ? 'text-[clamp(20px,min(6.6vw,14svh),84px)]' : 'text-[min(6vw,50px)] lg:text-[clamp(30px,3.25vw,46px)]'}`}><Roll text="Perform the best." /><br /><Roll text="Raise the bar." from={0.22} /></h1>
        <p className="mt-5 mb-6 max-w-[500px] text-muted">
          Enablement of Academic Advancement and Assurance of Learning (EAA &amp; AoL). Represent JAIN in fests, sports and forum events, with every class you miss covered before you go.
        </p>
        <div className="relative z-10 flex flex-wrap gap-3">
          {me.data && <Link className="btn" to="/room">Open my room <ArrowRight size={17} /></Link>}
          <Link className="btn sun" to="/how-it-works"><CirclePlay size={18} /> Watch how it works</Link>
          <DownloadApp className="btn navy" />
        </div>
        </div>
        {/* The address of the site is the one link students need, so they sign in right here. */}
        {me.isSuccess && !me.data && <div id="sign-in" className="max-lg:order-first"><SignIn who="student" /></div>}
      </header>

      <section className="sec bg-surface"><div className="wrap">
        <Head kicker="Who it covers" title="Three ways to be away, one way to stay on track" />
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {tracks.map(([t, d, bg, pic], i) => (
            <Reveal key={t} delay={i * 0.07} className="h-full">
              <div className="track" style={{ background: bg }}><div className="mb-5 flex items-start justify-between"><b>0{i + 1}</b><img src={file(`/art/${pic}.webp`)} alt="" width="512" height="512" loading="lazy" /></div><h3>{t}</h3>{d}</div>
            </Reveal>
          ))}
        </div>
      </div></section>

      {!!stats.data?.requests && (
        <section className="pt-16"><div className="wrap">
          <Head kicker="Live from the database" title="Where things stand today" />
          <Stats items={[['Active requests', stats.data.requests], ['Approved', stats.data.approved], ['Learning hours logged', stats.data.hours], ['Letters issued', stats.data.recognitions]]} />
        </div></section>
      )}

      {meta.isPending && <Loading />}
      {meta.isError && <Failed error={meta.error} retry={meta.refetch} />}
      {meta.data && (
        <>
          <section className="sec"><div className="wrap">
            <Head kicker="The 11-step journey" title="Follow the trail" />
            <div className="mt-6 mb-3 flex flex-wrap gap-2">
              {['All', 'Student', 'Faculty', 'Joint'].map(w => <button key={w} aria-pressed={w === who} className={`chip ${w === who ? 'on' : ''}`} onClick={() => setWho(w)}>{w}</button>)}
            </div>
            <div ref={trail} className="flex gap-3.5 overflow-x-auto px-1 pt-3.5 pb-5">
              {meta.data.steps.map((s, i) => (
                <button key={s.title} data-w={s.who} aria-pressed={i === cur} onClick={() => go(i)} className={`stop ${i === cur ? 'on' : ''} ${who !== 'All' && who !== s.who ? 'off' : ''}`}><i>{i + 1}</i>{s.title}</button>
              ))}
            </div>
            <Flood color={tone[meta.data.steps[cur].who]} x={from} className="flex flex-wrap items-center justify-between gap-5 rounded-[22px] px-8 py-7 text-white">
              <div aria-live="polite">
                <div className="text-[13px] font-bold text-sun">STEP {cur + 1} OF {meta.data.steps.length} · {meta.data.steps[cur].who.toUpperCase()}</div>
                <h3 className="text-2xl text-white"><Roll key={cur} text={meta.data.steps[cur].title} gap={0.015} /></h3>
                <p className="max-w-[640px] text-[#c3cbe2]">{meta.data.steps[cur].text}</p>
                <p className="mt-2 text-sm">You end up with: <b>{meta.data.steps[cur].output}</b></p>
              </div>
              <button className="btn sun" onClick={next}>Next step <ArrowRight size={17} /></button>
            </Flood>
          </div></section>

          <section className="sec bg-surface"><div className="wrap">
            <Head kicker="Assurance of learning" title="Four pillars, checked every week" />
            <div className="mt-8 grid gap-x-10 gap-y-7 sm:grid-cols-2">
              {Object.entries(meta.data.pillars).map(([k, v], i) => (
                <div key={k} className="flex gap-4"><span className="num mt-0.5">{i + 1}</span><div><h3>{v}</h3><p className="mt-1 text-muted">{pillarText[k]}</p></div></div>
              ))}
            </div>
          </div></section>
        </>
      )}

      <div className="bg-surface"><svg className="block h-[60px] w-full" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true"><path fill="#2f6b45" d="M0 40Q300 0 600 35T1200 25V60H0Z" /></svg></div>
      <section className="sec bg-green pt-8!"><div className="wrap">
        <div className="kicker text-white">Rhythm</div><h2 className="text-white">Small checks, no surprises</h2>
        <div className="mt-7 grid gap-4.5 md:grid-cols-2">
          <div className="rounded-[22px] bg-paper p-7"><CalendarCheck className="mb-3 text-link" /><h3>Every Friday</h3><p>Check learning loss, attendance, classroom engagement and continuous assessment deliverables.</p></div>
          <div className="rounded-[22px] bg-paper p-7"><Trophy className="mb-3 text-link" /><h3>Every month end</h3><p>Sign off competencies and issue appreciation letters, employer recommendations and honours.</p></div>
        </div>
      </div></section>
    </>
  )
}
