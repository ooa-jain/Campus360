import { useEffect, useState } from 'react'

/** A number that counts up to its value. Screen readers get the final number at once. */
export function NumberTicker({ value, startValue = 0, className = '' }: { value: number; startValue?: number; className?: string }) {
  const [n, setN] = useState(startValue)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return setN(value)
    let frame = 0
    const began = performance.now(), time = 1400
    const step = (now: number) => {
      const t = Math.min(1, (now - began) / time)
      setN(Math.round(startValue + (value - startValue) * (1 - (1 - t) ** 4)))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value, startValue])
  return <span className={`tabular-nums ${className}`}><span className="sr-only">{value}</span><span aria-hidden="true">{n}</span></span>
}
