import { ArrowLeft, ArrowRight, LogOut, UserRound, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { CalendarStrip } from '../components/CalendarStrip'
import { Failed, Loading } from '../components/common'
import { GuideWelcome } from '../components/Guide'
import { Bellbox, useSignOut } from '../components/Layout'
import { ClassSwitch, ForumEventTabs } from '../components/TopTabs'
import { ThemeToggle } from '../components/ThemeToggle'
import { useCourses, useForumRequests, useMe, useMeta, useRequests, type User } from '../lib/api'
import { phase } from '../lib/phase'
import { useChosenClass } from '../lib/chosen'
import { makeBooks, type Book } from '../lib/books'
import { Cover } from '../components/Cover'
import { createShelf } from '../lib/shelf'
import '../room.css'

const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The first screen after signing in: everything the person can do, as books. */
export default function Room() {
  const { data: me } = useMe()
  const student = me?.role === 'student', forum = me?.role === 'forum'   // a forum has no requests or courses of its own
  const meta = useMeta(), requests = useRequests(!!me && !forum), courses = useCourses(!!me && !forum)
  const { one, id: only } = useChosenClass()
  const chosen = me?.role === 'faculty' ? one : undefined   // the books then speak of this class alone
  const asked = (useForumRequests(!!me && !student && !forum).data ?? []).filter(r => !chosen || r.student.class_id === only).length
  const mine = useMemo(() => (requests.data ?? []).filter(r => !chosen || r.class_id === chosen.id), [requests.data, chosen])
  const failed = [meta, requests, courses].find(q => q.isError)
  const books = useMemo(
    () => me && meta.data && (forum || (requests.data && courses.data)) ? makeBooks(me, meta.data, mine, courses.data ?? [], asked, chosen) : null,
    [me, forum, meta.data, requests.data, mine, courses.data, asked, chosen],
  )
  if (failed) return <Failed error={failed.error!} retry={() => { meta.refetch(); if (!forum) { requests.refetch(); courses.refetch() } }} />
  if (!me || !books) return <Loading />
  if (student && !me.forums_asked) return <Navigate to="/welcome" replace />   // a new student makes a profile first
  const waiting = asked + mine.filter(r => (student ? r.status === 'planned' : ['requested', 'submitted'].includes(r.status))).length
  // A different set of books starts the room afresh; new numbers on the same books do not.
  return <Shelves key={books.map(b => b.id).join()} me={me} books={books} waiting={waiting} chosen={chosen?.name} />
}

function Shelves({ me, books, waiting, chosen }: { me: User; books: Book[]; waiting: number; chosen?: string }) {
  const signOut = useSignOut()
  const stage = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null)
  const shut = useRef<HTMLButtonElement>(null)
  const head = useRef<HTMLDivElement>(null), rows = useRef<ReturnType<typeof createShelf>>(null)
  const [focus, setFocus] = useState(-1)
  const [cracked, setCracked] = useState(true)
  const [mini, setMini] = useState(0)

  const active = useMemo(() => books.map((_, i) => i), [books])
  const b = books[focus]
  const bookEl = (i: number) => stage.current!.querySelectorAll<HTMLElement>('.book')[i]
  const open = (i: number) => { setCracked(true); setFocus(i) }
  const close = () => { const was = focus; setFocus(-1); requestAnimationFrame(() => bookEl(was)?.focus({ preventScroll: true })) }
  const turn = (by: number) => open((focus + by + books.length) % books.length)

  // The animation loop and key handler outlive renders, so they always call the newest versions of these.
  const live = useRef({ open, close, turn, focus, books })
  live.current = { open, close, turn, focus, books }
  useEffect(() => {
    const o = createShelf(stage.current!, head.current!, {
      open: i => live.current.open(i),
      close: () => live.current.close(),
      flip: () => setCracked(c => !c),
      hover: (i, x, y) => {
        const t = tip.current
        if (!t) return
        t.style.opacity = i < 0 ? '0' : '1'
        if (i < 0) return
        const { title, by } = live.current.books[i]
        if (t.dataset.i !== String(i)) { t.dataset.i = String(i); t.replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), ` ${by}`) }
        t.style.transform = `translate(${Math.min(x + 16, innerWidth - t.offsetWidth - 8)}px,${y + 18}px)`
      },
    })
    rows.current = o
    const key = (e: KeyboardEvent) => {
      const now = live.current
      if (now.focus < 0 || document.querySelector('[data-radix-popper-content-wrapper]')) return
      if (e.key === 'Escape') now.close()
      if (e.key === 'ArrowRight') now.turn(1)
      if (e.key === 'ArrowLeft') now.turn(-1)
    }
    addEventListener('keydown', key)
    const flip = setInterval(() => { if (!calm()) setMini(m => m + 1) }, 2600)
    return () => { o.stop(); removeEventListener('keydown', key); clearInterval(flip) }
  }, [])
  useEffect(() => {
    rows.current?.set({ active, focus, cracked })
    if (tip.current) tip.current.style.opacity = '0'
  }, [active, focus, cracked])
  useEffect(() => { if (focus >= 0) shut.current?.focus({ preventScroll: true }) }, [focus])

  const small = books[mini % books.length]
  const words = me.role === 'student' ? ['Perform the Best.', 'Raise', 'the Bar.'] : me.role === 'forum' ? ['Build the Team.', 'Run', 'the Show.'] : ['Every Student,', 'One', 'Open Book.']

  return (
    <main className={`room ${b ? 'focus' : ''}`}>
      <div className="stage" ref={stage}>
        {books.map(x => <i key={x.id} className="shade" aria-hidden="true" />)}
        {books.map((x, i) => {
          const off = focus >= 0 || !active.includes(i)
          return (
            <div key={x.id} className="book" role="button" tabIndex={off ? -1 : 0} aria-hidden={off || undefined} aria-label={`${x.title}, ${x.by}`}
              onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(i) } }}>
              <div className="f back" style={{ background: x.look.spine }} />
              <div className="f edge right" /><div className="f edge top" /><div className="f edge bottom" />
              <div className="f spine" style={{ background: x.look.spine }} />
              <div className="f p1"><small>{x.by}</small><b>{x.title}</b><p>{x.note}</p></div>
              <div className="f front"><Cover b={x} /><i className="sheen" /><div className="inside" style={{ background: x.look.end }} /></div>
            </div>
          )
        })}
      </div>

      <div className="bar">
        <p className="left"><span>{waiting ? `${waiting} waiting for you` : 'Nothing is waiting for you'}</span></p>
        <div className="mid">
          <Link to="/" className="wordmark" aria-label="Study Room. Go to the home page">Study<br />Room</Link>
        </div>
        <div className="right">
          <Bellbox />
          <ThemeToggle />
          <Link className="pill max-md:hidden!" to="/account"><UserRound size={17} aria-hidden />{me.name}</Link>
          <button className="pill round max-md:hidden!" onClick={signOut} aria-label="Sign out"><LogOut size={17} /></button>
        </div>
      </div>

      <div className="copy" ref={head} inert={!!b}>
        {me.role === 'faculty' && <ClassSwitch add />}
        {me.role === 'forum' && <ForumEventTabs />}
        <small className="phase">{phase.name}: {phase.about.toLowerCase()}</small>
        <h1>
          <span className="line"><span>{words[0]}</span></span>
          <span className="line"><span>
            {words[1]} <i className="mini" aria-hidden><span key={mini} style={{ background: small.look.cover, color: small.look.ink }}>{small.art}</span></i> {words[2]}
          </span></span>
        </h1>
        <p>{chosen ? <>Every book now shows <b>{chosen}</b> only.</> : <>Hello, {me.name}. Open a book to start.</>}{!me.profile_done && !me.demo && <> <Link className="underline" to="/account">Finish your profile</Link></>}</p>
        <CalendarStrip />
      </div>

      {b && (
        <>
          <button ref={shut} className="shut" onClick={close} aria-label="Close this book"><X size={20} /></button>
          <section className="panel" key={b.id} aria-label={b.title}>
            <h2>{b.title}</h2>
            <p>{b.by}</p>
            {b.facts.length > 0 && <dl>{b.facts.map(([v, l]) => <div key={l}><dd>{v}</dd><dt>{l}</dt></div>)}</dl>}
            <p className="about">{b.note}</p>
            <div className="acts">
              <Link className="cta" to={b.to}>{b.action}</Link>
            </div>
          </section>
          <div className="turn"><button onClick={() => turn(-1)} aria-label="Previous book"><ArrowLeft size={18} /></button><button onClick={() => turn(1)} aria-label="Next book"><ArrowRight size={18} /></button></div>
        </>
      )}

      <GuideWelcome me={me} />
      <div className="tip" ref={tip} aria-hidden />
    </main>
  )
}
