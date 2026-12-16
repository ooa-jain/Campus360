import * as Popover from '@radix-ui/react-popover'
import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, LogOut, Search, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { Failed, Loading } from '../components/common'
import { Bellbox, useSignOut } from '../components/Layout'
import { SideMenu } from '../components/SideMenu'
import { api, useCourses, useMe, useMeta, useRegister, useRequests, useShelf, type Req, type User } from '../lib/api'
import { makeBooks, matches, plain, type Book, type Kind } from '../lib/books'
import { createShelf } from '../lib/shelf'
import { plural } from '../lib/utils'
import '../room.css'

/** Small enough for the longest word to fit on one line of the cover. */
const titleSize = (t: string) => Math.min(t.length > 24 ? 10.5 : 13.5, 125 / Math.max(...t.split(/[\s-]/).map(w => w.length)))
const Cover = ({ b }: { b: Book }) => (
  <div className="cv" style={{ background: b.look.cover, color: b.look.ink }}><b style={{ fontSize: `${titleSize(b.title)}cqw` }}>{b.title}</b><small>{b.by}</small><span className="pic">{b.art}</span></div>
)
const Mark = ({ text, q }: { text: string; q: string }) => {
  const want = plain(q.trim()), at = plain(text).indexOf(want)
  if (!want || at < 0 || plain(text).length !== text.length) return <>{text}</>
  return <>{text.slice(0, at)}<mark>{text.slice(at, at + want.length)}</mark>{text.slice(at + want.length)}</>
}
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** The first screen after signing in: everything the person can do, as books. */
export default function Room() {
  const { data: me } = useMe()
  const meta = useMeta(), requests = useRequests(), courses = useCourses(), register = useRegister()
  const failed = [meta, requests, courses].find(q => q.isError)
  const score = me?.role === 'student' ? register.data?.rows[0]?.score ?? null : null
  const books = useMemo(
    () => me && meta.data && requests.data && courses.data ? makeBooks(me, meta.data, requests.data, courses.data, score) : null,
    [me, meta.data, requests.data, courses.data, score],
  )
  if (failed) return <Failed error={failed.error!} retry={() => { meta.refetch(); requests.refetch(); courses.refetch() }} />
  if (!me || !books) return <Loading />
  // A different set of books starts the room afresh; new numbers on the same books do not.
  return <Shelves key={books.map(b => b.id).join()} me={me} books={books} requests={requests.data!} />
}

function Shelves({ me, books, requests }: { me: User; books: Book[]; requests: Req[] }) {
  const qc = useQueryClient()
  const signOut = useSignOut()
  const shelf = useShelf().data ?? []
  const stage = useRef<HTMLDivElement>(null), tip = useRef<HTMLDivElement>(null), pill = useRef<HTMLButtonElement>(null)
  const find = useRef<HTMLInputElement>(null), shut = useRef<HTMLButtonElement>(null)
  const head = useRef<HTMLDivElement>(null), rows = useRef<ReturnType<typeof createShelf>>(null)
  const [focus, setFocus] = useState(-1)
  const [cracked, setCracked] = useState(true)
  const [kind, setKind] = useState<Kind | ''>('')
  const [q, setQ] = useState('')
  const [pick, setPick] = useState(0)
  const [typing, setTyping] = useState(false)
  const [mini, setMini] = useState(0)

  const active = useMemo(() => books.flatMap((b, i) => (!kind || b.kind === kind) && (!q.trim() || matches(b, q)) ? [i] : []), [books, kind, q])
  const kinds = (['Tools', 'Requests', 'Courses', 'Tracks'] as Kind[]).map(k => [k, books.filter(b => b.kind === k).length] as const).filter(k => k[1])
  const b = books[focus]
  const bookEl = (i: number) => stage.current!.querySelectorAll<HTMLElement>('.book')[i]
  const open = (i: number) => { setCracked(true); setFocus(i); setTyping(false); find.current?.blur() }
  const close = () => { const was = focus; setFocus(-1); requestAnimationFrame(() => bookEl(was)?.focus({ preventScroll: true })) }
  const turn = (by: number) => {
    const ring = active.includes(focus) ? active : books.map((_, i) => i)
    open(ring[(ring.indexOf(focus) + by + ring.length) % ring.length])
  }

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
      const now = live.current, typing = (e.target as HTMLElement).matches('input')
      if (e.key === '/' && now.focus < 0 && !typing) { e.preventDefault(); find.current?.focus() }
      if (typing || now.focus < 0 || document.querySelector('[data-radix-popper-content-wrapper]')) return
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

  /** A copy of the cover flies up to the My Shelf button. */
  const fly = () => {
    const from = bookEl(focus).querySelector('.p1')!.getBoundingClientRect(), to = pill.current!.getBoundingClientRect()
    const copy = document.createElement('div')
    copy.className = 'room fly'
    copy.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px`
    copy.append(bookEl(focus).querySelector('.cv')!.cloneNode(true))
    document.body.append(copy)
    const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2
    copy.animate([
      { transform: 'none' },
      { transform: `translate(${dx * 0.45}px,${dy * 0.25 - 90}px) rotate(-10deg) scale(.6)`, offset: 0.5 },
      { transform: `translate(${dx}px,${dy}px) rotate(16deg) scale(.08)`, opacity: 0.6 },
    ], { duration: 900, easing: 'cubic-bezier(.5,0,.3,1)' }).onfinish = () => {
      copy.remove()
      pill.current?.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.14)' }, { transform: 'scale(1)' }], 350)
    }
  }
  const keep = async () => {
    const had = shelf.includes(b.id), next = had ? shelf.filter(x => x !== b.id) : [...shelf, b.id].slice(-40)
    qc.setQueryData(['shelf'], next)
    if (!had && !calm()) fly()
    try {
      await api('/auth/shelf', 'PUT', { books: next })
    } catch (e) {
      toast.error((e as Error).message)
      qc.invalidateQueries({ queryKey: ['shelf'] })
    }
  }

  const waiting = requests.filter(r => (me.role === 'student' ? r.status === 'planned' : ['requested', 'submitted'].includes(r.status))).length
  const saved = shelf.flatMap(id => { const i = books.findIndex(x => x.id === id); return i < 0 ? [] : [i] })
  const found = q.trim() ? active.slice(0, 6) : []
  const small = books[mini % books.length]
  const onShelf = !!b && shelf.includes(b.id)
  const words = me.role === 'student' ? ['Play the Match.', 'Keep', 'the Marks.'] : ['Every Student,', 'One', 'Open Book.']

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
              <div className="f p1"><small>{x.tag}</small><b>{x.title}</b><p>{x.note}</p><em>{x.by}</em></div>
              <div className="f front"><Cover b={x} /><i className="sheen" /><div className="inside" style={{ background: x.look.end }} /></div>
            </div>
          )
        })}
      </div>

      <div className="bar">
        <p className="left"><span>{plural(books.length, 'book')} · {waiting ? `${waiting} waiting for you` : 'nothing waiting for you'}</span></p>
        <div className="mid">
          <Link to="/" className="wordmark" aria-label="Study Room. Go to the home page">Study<br />Room</Link>
          <div className="find">
            <Search size={16} aria-hidden />
            <input ref={find} value={q} placeholder="Search your books" aria-label="Search your books" role="combobox" aria-expanded={typing && !!q.trim()} aria-controls="found" aria-activedescendant={found[pick] === undefined ? undefined : `found-${pick}`}
              onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={e => { setQ(e.target.value); setPick(0); setTyping(true) }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') { e.preventDefault(); setPick(p => Math.max(0, Math.min(p + 1, found.length - 1))) }
                if (e.key === 'ArrowUp') { e.preventDefault(); setPick(p => Math.max(p - 1, 0)) }
                // Without preventDefault the same key press would land on the close button, which takes focus next.
                if (e.key === 'Enter') { e.preventDefault(); if (found[pick] !== undefined) open(found[pick]) }
                if (e.key === 'Escape') { setQ(''); e.currentTarget.blur() }
              }} />
            <kbd aria-hidden>/</kbd>
            {typing && q.trim() && (
              <div className="drop" id="found" role="listbox" aria-label="Books found">
                {found.map((i, k) => (
                  <div key={books[i].id} id={`found-${k}`} role="option" aria-selected={k === pick} onPointerDown={e => { e.preventDefault(); open(i) }}>
                    <span className="thumb"><Cover b={books[i]} /></span><span><b><Mark text={books[i].title} q={q} /></b><small><Mark text={books[i].by} q={q} /></small></span>
                  </div>
                ))}
                {!found.length && <p>No books match “{q.trim()}”.</p>}
              </div>
            )}
          </div>
        </div>
        <div className="right">
          <Bellbox />
          <Popover.Root>
            <Popover.Trigger ref={pill} className="pill">My Shelf <i>{saved.length}</i></Popover.Trigger>
            <Popover.Portal>
              <Popover.Content align="end" sideOffset={8} className="room shelf">
                {saved.length
                  ? saved.map(i => <Popover.Close key={books[i].id} onClick={() => open(i)} aria-label={`Open ${books[i].title}`}><span className="thumb"><Cover b={books[i]} /></span><small>{books[i].title}</small></Popover.Close>)
                  : <p>Your shelf is empty. Open a book and choose “Add to shelf”.</p>}
              </Popover.Content>
            </Popover.Portal>
          </Popover.Root>
          <button className="pill round max-md:hidden!" onClick={signOut} aria-label="Sign out"><LogOut size={17} /></button>
          <SideMenu />
        </div>
      </div>

      <div className="copy" ref={head} inert={!!b}>
        <h1>
          <span className="line"><span>{words[0]}</span></span>
          <span className="line"><span>
            {words[1]} <i className="mini" aria-hidden><span key={mini} style={{ background: small.look.cover, color: small.look.ink }}>{small.art}</span></i> {words[2]}
          </span></span>
        </h1>
        <p>Hello, {me.name}. Open a book to start.</p>
        <div className="chips">{kinds.map(([k, c]) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(kind === k ? '' : k)}>{k} <small>{c}</small></button>)}</div>
      </div>

      {b && (
        <>
          <button ref={shut} className="shut" onClick={close} aria-label="Close this book"><X size={20} /></button>
          <section className="panel" key={b.id} aria-label={b.title}>
            <small className="tag">{b.tag}</small>
            <h2>{b.title}</h2>
            <p>{b.by}</p>
            {b.facts.length > 0 && <dl>{b.facts.map(([v, l]) => <div key={l}><dd>{v}</dd><dt>{l}</dt></div>)}</dl>}
            <p className="about">{b.note}</p>
            <div className="acts">
              <Link className="cta" to={b.to}>{b.action}</Link>
              <button className={`keep ${onShelf ? 'on' : ''}`} aria-pressed={onShelf} onClick={keep}>{onShelf ? 'On your shelf ✓' : 'Add to shelf'}</button>
            </div>
          </section>
          <div className="turn"><button onClick={() => turn(-1)} aria-label="Previous book"><ArrowLeft size={18} /></button><button onClick={() => turn(1)} aria-label="Next book"><ArrowRight size={18} /></button></div>
        </>
      )}

      <div className="tip" ref={tip} aria-hidden />
    </main>
  )
}
