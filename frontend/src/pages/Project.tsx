import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Cover } from '../components/Cover'
import { Head } from '../components/common'
import { OpenBook, type Page } from '../components/OpenBook'
import { looks } from '../lib/books'
import '../project.css'

// Change a stage here, and the ring, the cover and the count follow.
type State = 'done' | 'next' | 'later'
const STAGES: [name: string, state: State][] = [['Plan', 'done'], ['Design', 'done'], ['Build', 'done'], ['Test', 'done'], ['Put online', 'done'], ['Enrol', 'next'], ['Review', 'later']]
const DONE = STAGES.filter(s => s[1] === 'done').length, DAY = '2nd week of January'

/** What each group does, step by step. The step with a date is the one that comes next. */
const PLANS: { id: string; title: string; steps: [what: string, how: string, when?: string][] }[] = [
  {
    id: 'faculty', title: 'Faculty plan', steps: [
      ['Sign in', 'The academic office gives the login.'],
      ['Add the class', 'Upload the Excel list. Every student gets a login.', DAY],
      ['Confirm the forums', 'Check the forums of each student.'],
      ['Approve the absence', 'Give activities, check the work.'],
      ['Tick the register', 'Every Friday, for each student.'],
    ],
  },
  {
    id: 'student', title: 'Student plan', steps: [
      ['Sign in', 'Use the login from the class teacher.', DAY],
      ['Choose the forums', 'Tick the ones you are in.'],
      ['See the events', 'Take part, or volunteer for a job.'],
      ['Plan the absence', 'At least 7 days before the event.'],
      ['Submit the work', 'At least 2 days before the event.'],
    ],
  },
  {
    id: 'forum', title: 'Forum plan', steps: [
      ['Sign in', 'The academic office gives the login.', DAY],
      ['Add the team', 'President, vice president and every other role.'],
      ['Post the events', 'The right students are told at once.'],
      ['Find volunteers', 'See who is coming, and who helps.'],
      ['Check in at the door', 'Each student gets a certificate.'],
    ],
  },
]

// Every stage is an arrow that points at the next one, and the last one points at the first.
const OUT = 192, HOLE = 112, MID = (OUT + HOLE) / 2, SLICE = 360 / STAGES.length, GAP = 3, TIP = 8
const spot = (deg: number, r: number): [number, number] => [200 + r * Math.cos(deg * Math.PI / 180), 200 + r * Math.sin(deg * Math.PI / 180)]
const to = (deg: number, r: number) => spot(deg, r).map(n => n.toFixed(1)).join(' ')
const arrow = (i: number) => {
  const a = -90 - SLICE / 2 - TIP / 2 + i * SLICE + GAP / 2, b = a + SLICE - GAP
  return `M${to(a, OUT)}A${OUT} ${OUT} 0 0 1 ${to(b, OUT)}L${to(b + TIP, MID)}L${to(b, HOLE)}A${HOLE} ${HOLE} 0 0 0 ${to(a, HOLE)}L${to(a + TIP, MID)}Z`
}
const paint: Record<State, [fill: string, ink: string]> = { done: ['#1e4e8a', '#fff'], next: ['#f5bd1f', '#121212'], later: ['#e4dfd1', '#121c3b'] }
/** Its turn, for things that appear one after another. */
const turn = (i: number) => ({ '--i': i }) as CSSProperties

const Ring = () => (
  <svg className="cycle" viewBox="0 0 400 400" role="img" aria-label={`The stages of the project: ${STAGES.map(([name, state]) => `${name}, ${state}`).join('; ')}. Then it starts again.`}>
    {STAGES.map(([name, state], i) => {
      const [x, y] = spot(-90 + i * SLICE, MID), words = name.split(' '), top = y - (state === 'done' ? 9 : 0) - 9 * (words.length - 1) + 6, low = top + 18 * (words.length - 1) + 14
      return (
        <g key={name} className={`part ${state}`} style={turn(i)}>
          <path d={arrow(i)} fill={paint[state][0]} stroke={paint[state][0]} strokeWidth="3" strokeLinejoin="round" />
          <text fill={paint[state][1]}>{words.map((w, k) => <tspan key={w} x={x} y={top + 18 * k}>{w}</tspan>)}</text>
          {state === 'done' && <path className="drawn" pathLength="1" d={`M${x - 7} ${low}l5 5 9-10`} fill="none" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />}
        </g>
      )
    })}
    <g className="part" style={turn(STAGES.length)}><text className="soft" x="200" y="169">Next</text><text className="mid" x="200" y="195">Enrol one</text><text className="mid" x="200" y="220">department</text><text className="soft" x="200" y="245">{DAY}</text></g>
  </svg>
)
const cover = {
  title: 'Campus360', by: 'Project plan', look: looks.blue,
  art: <svg viewBox="0 0 400 400" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">{STAGES.map(([name, state], i) => <path key={name} d={arrow(i)} fill={state === 'next' ? '#f5bd1f' : '#f4f2ec'} opacity={state === 'later' ? 0.38 : 1} />)}</svg>,
}
const Status = () => <span className="badge in-dev"><i aria-hidden />Still in development</span>

/** One page. The first time it lies open its steps appear one after another. When it is turned or seen again, everything is there at once. */
function Sheet({ id, seen, children }: { id: string; seen: Set<string>; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [fresh] = useState(!seen.has(id))
  useEffect(() => { if (!box.current!.closest('.leaf')) seen.add(id) }, [id, seen])
  return <div ref={box} className={`project ${fresh ? 'fresh' : ''}`}>{children}</div>
}

/** `/plan`: the plan of the project itself, as a book of four pages. Everyone may open it, so that the link works without a login. `/plan#student` opens it at that page. */
export default function Project() {
  const { search, hash } = useLocation(), old = new URLSearchParams(search)
  const shelf = useRef<HTMLButtonElement>(null), seen = useRef(new Set<string>()).current
  const [open, setOpen] = useState(false)
  // The closed book is seen for a moment, then it opens by itself.
  useEffect(() => { const t = setTimeout(() => setOpen(true), matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 900); return () => clearTimeout(t) }, [])
  // Until 28 December 2026 the plans for missed classes were at this address. Links from that time go to their new pages.
  if (old.has('by')) return <Navigate to={`/plans${search}`} replace />
  if (old.has('event') || old.has('for')) return <Navigate to={`/absence${search}`} replace />
  const pages = (): Page[] => [
    { id: 'plan', content: <Sheet id="plan" seen={seen}><Status /><h2>Campus360 project plan</h2><p>{DONE} of {STAGES.length} stages are done.</p><Ring /></Sheet> },
    ...PLANS.map(({ id, title, steps }) => ({
      id, content: (
        <Sheet id={id} seen={seen}>
          <h2>{title}</h2>
          <ol className="steps">{steps.map(([what, how, when], i) => (
            <li key={what} className={when && 'next'} style={turn(i)}><b className="num" aria-hidden>{i + 1}</b><div><h3>{what}{when && <span className="badge">{when}</span>}</h3><p>{how}</p></div></li>
          ))}</ol>
        </Sheet>
      ),
    })),
  ]
  return (
    <section className="pt-9 pb-16"><div className="wrap flex flex-wrap items-center justify-between gap-x-16 gap-y-10">
      <div className="max-w-xl flex-1 basis-80">
        <Head kicker="Project plan" title="How Campus360 is planned" sub="By the 2nd week of January 2027 we can enrol one department." />
        <div className="mt-7 flex flex-wrap items-center gap-4"><button className="btn" onClick={() => setOpen(true)}>Open the book</button><Status /></div>
      </div>
      <div className="room mx-auto pb-4 md:mr-10"><button ref={shelf} className="tome w-64!" aria-haspopup="dialog" aria-label="Open the project plan" onClick={() => setOpen(true)}><span className="lid"><Cover b={cover} /></span></button></div>
      {open && <OpenBook title="Campus360 project plan" look={cover.look} cover={<Cover b={cover} />} pages={pages} start={PLANS.findIndex(p => `#${p.id}` === hash) + 1} from={() => shelf.current} onClose={() => { seen.clear(); setOpen(false) }} />}
    </div></section>
  )
}
