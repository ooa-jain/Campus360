import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, ArrowRight, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { Look } from '../lib/books'
import '../book.css'
import '../room.css'

export type Page = { id: string; content: ReactNode }
type Places = Record<string, number>

const COVER = -1
const SWING = 'cubic-bezier(.45, .05, .25, 1)'
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const wider = matchMedia('(min-width: 900px)')
const useWide = () => useSyncExternalStore(go => { wider.addEventListener('change', go); return () => wider.removeEventListener('change', go) }, () => wider.matches)

/** One side of a sheet. It remembers how far down it was read, for when it is turned back. */
function Paper({ page, no, side, places }: { page?: Page; no: number; side: 'l' | 'r'; places: Places }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (box.current && page) box.current.scrollTop = places[page.id] ?? 0 }, [page?.id, places])
  return (
    <div className={`paper ${side}`}>
      {page && <><div ref={box} className="text" onScroll={e => { places[page.id] = e.currentTarget.scrollTop }}>{page.content}</div><span className="no" aria-hidden>{no}</span></>}
    </div>
  )
}

/**
 * A book on top of the page. It comes off the shelf, its cover swings open and its pages turn, two at a time or one on a phone.
 * `pages` gets a function that turns to a page. `from` finds the closed book on the shelf.
 */
export function OpenBook({ title, look, cover, pages: make, start = 0, from, onClose }: {
  title: string; look: Look; cover: ReactNode; pages: (turnTo: (page: number) => void) => Page[]; start?: number; from?: () => HTMLElement | null; onClose: () => void
}) {
  const wide = useWide(), step = wide ? 2 : 1
  const [at, setAt] = useState(start)
  const [leaf, setLeaf] = useState<{ from: number; to: number } | null>(() => calm() ? null : { from: COVER, to: start })
  const [folio, setFolio] = useState<HTMLDivElement | null>(null)   // state, not a ref: the dialog puts it on the page a moment after this first renders
  const sheet = useRef<HTMLDivElement>(null), finger = useRef<{ x: number; y: number }>(null)
  const places = useRef<Places>({}).current

  const opening = (n: number) => n < 0 ? n : n - n % step   // the left page of the two that lie open together
  const turnTo = (n: number) => { if (!leaf && opening(n) !== here) calm() ? setAt(n) : setLeaf({ from: here, to: n }) }
  const pages = make(turnTo)
  const here = opening(Math.min(at, pages.length - 1))
  const close = () => leaf || calm() ? onClose() : setLeaf({ from: here, to: COVER })
  const back = here > 0, on = here + step < pages.length

  // Everything between the two openings hangs on one sheet: its front is the lower opening's right page, its back the higher one's left page.
  const a = leaf ? opening(leaf.from) : here, b = leaf ? opening(leaf.to) : here
  const low = Math.min(a, b), high = Math.max(a, b), moving = !!leaf, covers = low === COVER, right = wide ? 1 : 0
  const paper = (n: number, side: 'l' | 'r') => <Paper key={side + (pages[n]?.id ?? n)} page={pages[n]} no={n + 1} side={side} places={places} />

  const done = useRef(() => {})
  done.current = () => { if (!leaf) return; if (leaf.to === COVER) return onClose(); setAt(leaf.to); setLeaf(null) }
  useLayoutEffect(() => {
    const book = folio, sheetEl = sheet.current
    if (!leaf || !book || !sheetEl) return
    const forward = leaf.to > leaf.from, runs: Animation[] = []
    const swing = [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-180deg)' }], shade = [{ opacity: 0 }, { opacity: 0.16 }, { opacity: 0 }]
    const time = covers ? forward ? { delay: 360, duration: 820 } : { duration: 520 } : { duration: 680 }
    const how = { ...time, easing: SWING, fill: 'both' as const, direction: forward ? 'normal' as const : 'reverse' as const }
    runs.push(sheetEl.animate(swing, how))
    sheetEl.querySelectorAll('.dim').forEach(d => runs.push(d.animate(shade, how)))
    if (covers) {
      // A closed book is only its right half, so it moves to the middle of the screen. It starts from its place on the shelf when that can be seen.
      const closed = wide ? 'translate(-25%, 0px) scale(1)' : 'translate(0%, 0px) scale(1)'
      const spot = book.getBoundingClientRect(), shelf = from?.()?.getBoundingClientRect()
      const seen = shelf && shelf.bottom > 0 && shelf.top < innerHeight
      const scale = seen ? shelf.height / spot.height : 0.9
      const x = seen ? shelf.left + shelf.width / 2 - spot.left - spot.width * (wide ? 0.75 : 0.5) * scale : spot.width * ((1 - scale) / 2 - (wide ? 0.25 * scale : 0))
      const y = seen ? shelf.top + shelf.height / 2 - spot.top - (spot.height / 2) * scale : (spot.height * (1 - scale)) / 2
      const small = `translate(${x}px, ${y}px) scale(${scale})`
      book.style.transformOrigin = '0 0'
      runs.push(book.animate(forward
        ? [{ transform: small, opacity: seen ? 1 : 0, easing: 'cubic-bezier(.3, .7, .3, 1)' }, { transform: closed, opacity: 1, offset: 0.34, easing: SWING }, { transform: 'translate(0%, 0px) scale(1)', opacity: 1 }]
        : [{ transform: 'translate(0%, 0px) scale(1)', opacity: 1, easing: SWING }, { transform: closed, opacity: 1, offset: 0.66, easing: 'cubic-bezier(.5, 0, .8, .4)' }, { transform: small, opacity: 0 }],
      { duration: forward ? 1180 : 780, fill: 'both' }))
    }
    let stopped = false
    Promise.allSettled(runs.map(r => r.finished)).then(() => { if (!stopped) done.current() })
    return () => { stopped = true; runs.forEach(r => r.cancel()) }
  }, [leaf, folio])

  // The keys work wherever the focus is, except in a form that lies on top of the book.
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const at = e.target as Element
      if (!folio || document.querySelector('.modal') || (at !== document.body && !folio.parentElement!.contains(at)) || at.closest('input, textarea, select')) return
      if (e.key === 'Escape') close()
      if (e.key === 'ArrowRight' && on) turnTo(here + step)
      if (e.key === 'ArrowLeft' && back) turnTo(here - step)
    }
    document.addEventListener('keydown', press)
    return () => document.removeEventListener('keydown', press)
  })

  const inside = (e: { currentTarget: Element; target: EventTarget }) => e.currentTarget.contains(e.target as Node)
  return (
    <Dialog.Root open onOpenChange={o => !o && close()}>
      <Dialog.Portal>
        <Dialog.Content className="desk" style={{ '--cover': look.cover } as React.CSSProperties} aria-describedby={undefined}
          onEscapeKeyDown={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}
          onCloseAutoFocus={e => { e.preventDefault(); from?.()?.focus({ preventScroll: true }) }}>
          <Dialog.Title className="sr-only">{title}</Dialog.Title>
          <button className="shut" onClick={close} aria-label="Close this book"><X size={20} /></button>
          <div ref={setFolio} className="folio"
            onTouchStart={e => { const t = e.touches[0]; finger.current = inside(e) && e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null }}
            onTouchEnd={e => {
              const was = finger.current, t = e.changedTouches[0]
              if (!was || Math.abs(t.clientX - was.x) < 60 || Math.abs(t.clientX - was.x) < 2 * Math.abs(t.clientY - was.y)) return
              if (t.clientX < was.x ? on : back) turnTo(here + (t.clientX < was.x ? step : -step))
            }}>
            {!covers && <div className="board l" />}<div className="board r" />
            <div className="contents" inert={moving}>
              {wide && !covers && paper(low, 'l')}
              {paper(high + right, 'r')}
            </div>
            {leaf && (
              <div ref={sheet} className={`leaf ${covers ? 'cover' : ''}`} aria-hidden inert>
                <div className="face front">{covers ? <div className="room">{cover}</div> : paper(low + right, 'r')}<i className="dim" /></div>
                <div className="face back">{wide ? paper(high, 'l') : <div className="paper l" />}<i className="dim" /></div>
              </div>
            )}
          </div>
          <div className="turn">
            {pages.length > step && <button onClick={() => turnTo(here - step)} disabled={!back} aria-label="Previous page"><ArrowLeft size={18} /></button>}
            <span aria-live="polite">{wide && here + 2 <= pages.length ? `Pages ${here + 1} and ${here + 2}` : `Page ${here + 1}`} of {pages.length}</span>
            {pages.length > step && <button onClick={() => turnTo(here + step)} disabled={!on} aria-label="Next page"><ArrowRight size={18} /></button>}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
