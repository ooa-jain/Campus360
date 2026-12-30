import { useLayoutEffect, useRef, useState } from 'react'
import { file } from '../lib/file'
import { useDark } from '../lib/theme'

// The same opening as the Office of Academics micro site: a line draws itself in the centre of the screen,
// the logo arrives piece by piece, then flies up to its place in the header.
const LOGO = file('/art/logo.png'), LIGHT = file('/art/logo-dark.png')   // the second has light letters, for the dark colours
const useLogo = () => (useDark() ? LIGHT : LOGO)
const NAME = 'JAIN (Deemed-to-be University)'
const EDGES = [0, 365, 560, 794, 890, 1103].map(x => (x / 1103) * 100)   // where the logo is cut into pieces, in %
const EASE = 'cubic-bezier(.22,1,.36,1)'
const LINE = { from: 300, drawn: 1200, gone: 2700 }, MOVE = { from: 3200, for: 1200 }, PAGE = 4100, END = 4600   // milliseconds

export const Logo = ({ height = 46 }: { height?: number }) => <img src={useLogo()} alt={NAME} width="1103" height="319" style={{ height, width: 'auto' }} />

// Plays once, when the site is opened on the home page. A refresh plays it again; moving between pages does not.
let due = location.pathname === '/' && !matchMedia('(prefers-reduced-motion: reduce)').matches

/** `shown` turns true when the rest of the page should appear, `over` when the logo has settled. */
export function useOpening() {
  const [shown, setShown] = useState(!due)
  const [over, setOver] = useState(!due)
  return { shown, over, show: () => setShown(true), end: () => { due = false; setShown(true); setOver(true) } }
}

export function FlyingLogo({ show, end }: { show: () => void; end: () => void }) {
  const box = useRef<HTMLSpanElement>(null), logo = useLogo()
  const calls = useRef({ show, end })
  calls.current = { show, end }

  useLayoutEffect(() => {
    const el = box.current!, img = el.querySelector('img')!
    const timers: number[] = [], runs: Animation[] = []
    let stopped = false
    const skip = () => calls.current.end()
    const play = () => {
      if (stopped) return
      const at = el.getBoundingClientRect(), size = innerWidth < 768 ? 2.2 : 2.8
      const x = innerWidth / 2 - at.left - at.width / 2, y = innerHeight / 2 - at.top - at.height / 2
      el.style.visibility = 'visible'
      runs.push(el.animate([{ transform: `translate(${x}px, ${y}px) scale(${size})` }, { transform: 'none' }], { delay: MOVE.from, duration: MOVE.for, easing: EASE, fill: 'both' }))
      const whole = LINE.gone - LINE.from
      runs.push(el.querySelector('path')!.animate([
        { strokeDashoffset: 1, opacity: 0, easing: 'ease-out' },
        { opacity: 1, offset: 0.04 },
        { strokeDashoffset: 0, offset: (LINE.drawn - LINE.from) / whole },
        { opacity: 1, offset: 0.95 },
        { strokeDashoffset: -1, opacity: 0 },
      ], { delay: LINE.from, duration: whole, fill: 'both' }))
      el.querySelectorAll('i').forEach((piece, i, all) => runs.push(piece.animate(
        [{ opacity: 0, transform: `translateY(4px) scale(${i ? 0.94 : 0.9})` }, { opacity: 1, transform: 'none' }],
        { delay: LINE.drawn + (0.2 + (0.72 * i) / (all.length - 1)) * (LINE.gone - LINE.drawn), duration: 500, easing: EASE, fill: 'both' },
      )))
      timers.push(window.setTimeout(() => calls.current.show(), PAGE), window.setTimeout(skip, END))
    }
    // Wait for the picture, but never keep anyone from the page because of it.
    img.decode().then(play, () => { if (!stopped) skip() })
    timers.push(window.setTimeout(() => { if (!runs.length) skip() }, 2500))
    const how = { passive: true }
    addEventListener('pointerdown', skip, how)
    addEventListener('wheel', skip, how)
    addEventListener('keydown', skip)
    return () => {
      stopped = true
      timers.forEach(clearTimeout)
      runs.forEach(r => r.cancel())
      removeEventListener('pointerdown', skip)
      removeEventListener('wheel', skip)
      removeEventListener('keydown', skip)
    }
  }, [])

  return (
    <span ref={box} className="relative z-30 block" style={{ visibility: 'hidden' }}>
      <span className="block opacity-0"><Logo /></span>
      <svg viewBox="0 0 600 137" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <path d="M-14 98C20 98 44 44 82 42 122 40 136 90 98 98 66 104 58 66 112 62 190 56 250 106 330 92 400 80 430 58 500 66 556 72 588 96 616 92"
          pathLength="1" strokeDasharray="1 1" fill="none" stroke="#1e4e8a" strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" opacity="0" />
      </svg>
      {EDGES.slice(1).map((edge, i) => (
        <i key={edge} aria-hidden="true" className="absolute inset-0 opacity-0" style={{ clipPath: `inset(-20% ${100 - edge}% -20% ${EDGES[i]}%)` }}><img src={logo} alt="" className="h-full w-auto" /></i>
      ))}
    </span>
  )
}
