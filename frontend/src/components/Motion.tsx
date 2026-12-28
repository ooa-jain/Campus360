import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Capitals that roll up into place, letter by letter. Screen readers get the plain words. */
export const Roll = ({ text, from = 0, gap = 0.028 }: { text: string; from?: number; gap?: number }) => {
  let n = 0
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {text.split(' ').map((word, i) => (
          <span key={i}>{i > 0 && ' '}<span className="roll">{[...word].map((c, k) => <i key={k} style={{ animationDelay: `${(from + n++ * gap).toFixed(3)}s` }}>{c}</i>)}</span></span>
        ))}
      </span>
    </>
  )
}

/** A name in wide capitals. It shrinks until its longest word fits on one line, so no word is ever cut in two. */
export function Big({ text, max, as: Tag = 'h1', className = '' }: { text: string; max: string; as?: 'h1' | 'h3' | 'span'; className?: string }) {
  const longest = Math.max(...text.split(/[\s-]+/).map(w => w.length))
  return <div className={`@container w-full min-w-0 ${className}`}><Tag className="big block text-balance break-words text-inherit!" style={{ fontSize: `min(${max}, ${(116 / longest).toFixed(1)}cqw)` }}>{text}</Tag></div>
}

/** Goes to the #section in the address once the page has its data. */
export function Arrive() {
  useEffect(() => { if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }) }, [])
  return null
}

/** Lifts its content in once, the first time it is scrolled into view. */
export function Reveal({ delay = 0, className = '', children }: { delay?: number; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); io.disconnect() } }, { rootMargin: '0px 0px -8% 0px' })
    io.observe(box.current!)
    return () => io.disconnect()
  }, [])
  return <div ref={box} className={`reveal ${seen ? 'seen' : ''} ${className}`} style={{ transitionDelay: `${delay}s` }}>{children}</div>
}

/** A panel whose colour floods in as a growing circle from a point along its top edge. */
export function Flood({ color, x, className = '', children }: { color: string; x: number; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [base, setBase] = useState(color)
  const circle = useRef<HTMLElement>(null)
  useEffect(() => {
    if (color === base) return
    const { width, height, left } = box.current!.getBoundingClientRect()
    const at = Math.max(0, Math.min(width, x - left))
    const reach = Math.hypot(Math.max(at, width - at), height)
    circle.current!.style.left = `${at}px`
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    const run = circle.current!.animate([{ transform: 'scale(0)' }, { transform: `scale(${reach / 50})` }], { duration: still ? 0 : 650, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' })
    run.onfinish = () => setBase(color)
    return () => run.cancel()
  }, [color, base, x])
  return (
    <div ref={box} className={`relative isolate overflow-hidden ${className}`} style={{ background: base }}>
      <i ref={circle} aria-hidden="true" className="absolute top-0 -z-10 -mt-[50px] -ml-[50px] size-[100px] rounded-full" style={{ background: color, transform: 'scale(0)' }} />
      {children}
    </div>
  )
}
