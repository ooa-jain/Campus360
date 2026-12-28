import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, Maximize } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { encode } from 'uqr'
import { Failed, Loading } from '../components/common'
import { Big } from '../components/Motion'
import { api, useEvent } from '../lib/api'

/** A QR code drawn as one shape, with the white edge that phone cameras need. */
function Code({ text }: { text: string }) {
  const { data, size } = encode(text, { ecc: 'M', border: 0 })
  const dots = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
  return <svg viewBox={`-4 -4 ${size + 8} ${size + 8}`} className="w-full rounded-[22px] bg-white" shapeRendering="crispEdges" role="img" aria-label="QR code for checking in"><path d={dots} fill="#121212" /></svg>
}

/** The screen at the door, for a laptop or projector. The code changes every 30 seconds, so a photo of it is no use at home. */
export default function Door() {
  const { id = '' } = useParams()
  const event = useEvent(id)
  // Asking every 5 seconds is enough: the code before the current one still works.
  const door = useQuery({ queryKey: ['door', id], queryFn: () => api<{ code: string; left: number; came: number }>(`/events/${id}/door`), refetchInterval: 5000, refetchIntervalInBackground: true, staleTime: 0 })
  useEffect(() => {
    // Keeps the laptop awake while the door is open.
    let lock: WakeLockSentinel | undefined, gone = false
    const hold = () => { if (!document.hidden) navigator.wakeLock?.request('screen').then(l => { if (gone) l.release(); else lock = l }).catch(() => {}) }
    hold()
    document.addEventListener('visibilitychange', hold)
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); lock?.release().catch(() => {}) }
  }, [])
  const failed = event.error ?? (door.data ? null : door.error)
  if (failed) return <main className="pt-10"><Failed error={failed} retry={() => { event.refetch(); door.refetch() }} /><div className="wrap"><Link className="btn ghost sm" to={`/events/${id}`}>Back to the event</Link></div></main>
  if (!event.data || !door.data) return <Loading />
  const { code, left, came } = door.data
  return (
    <main className="flex min-h-dvh flex-col bg-navy p-5 text-white sm:p-8">
      <div className="flex items-center justify-between gap-4">
        <Link className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold" to={`/events/${id}`}><ArrowLeft size={17} aria-hidden /> Close the door screen</Link>
        {document.fullscreenEnabled && <button className="flex items-center gap-2 rounded-full bg-white/10 px-4 py-2 text-sm font-semibold" onClick={() => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()}><Maximize size={17} aria-hidden /> Full screen</button>}
      </div>
      <div className="mx-auto grid w-full max-w-[1180px] flex-1 items-center gap-8 py-8 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] md:gap-14">
        <div className="mx-auto w-full max-w-[min(100%,72dvh)]"><Code text={`${location.origin}/events/${id}?code=${code}`} /></div>
        <div className="min-w-0 max-md:text-center">
          <p className="text-sm font-bold tracking-[.16em] text-sun uppercase">Scan to check in</p>
          <Big text={event.data.title} max="clamp(30px, 4.6vw, 64px)" className="mt-3" />
          <p className="mt-4 text-[#c3cbe2]">Open your camera and point it at the code. Or open this event on Campus360 and type:</p>
          <p className="num-display mt-3 text-[clamp(52px,8vw,112px)] leading-none! tracking-[.08em] text-sun!">{code}</p>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15 max-md:mx-auto md:max-w-md" aria-hidden="true"><div className="h-full rounded-full bg-sun transition-[width] duration-[5000ms] ease-linear" style={{ width: `${Math.max(0, left - 5) / 30 * 100}%` }} /></div>
          <p className="mt-2 text-sm text-[#c3cbe2]">A new code every 30 seconds.</p>
          <p className="mt-8 text-2xl" aria-live="polite"><b className="num-display text-5xl text-white!">{came}</b> checked in</p>
          {door.isError && <p className="note r mt-4 text-ink">No connection to the server. The code may have run out.</p>}
        </div>
      </div>
    </main>
  )
}
