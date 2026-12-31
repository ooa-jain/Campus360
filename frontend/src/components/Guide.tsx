import { Play } from 'lucide-react'
import { useRef, useState } from 'react'
import { useAct, type User } from '../lib/api'
import { file } from '../lib/file'
import video from '../lib/video.json'
import { Modal } from './common'

export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// One chapter per change of label, so a step with two sentences appears once.
const chapters = video.lines.filter((l, i) => l.label !== video.lines[i - 1]?.label)

/** The walkthrough video, with its chapters beside it. */
export function Walkthrough({ list = true }: { list?: boolean }) {
  const player = useRef<HTMLVideoElement>(null)
  const [now, setNow] = useState(0)
  const current = chapters.filter(c => c.at <= now + 0.2).at(-1)
  const jump = (at: number) => {
    const v = player.current
    if (!v) return
    v.currentTime = at + 0.05
    v.play().catch(() => {})
    v.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }
  return (
    <div className={list ? 'grid items-start gap-5 lg:grid-cols-[1fr_300px]' : ''}>
      <video ref={player} className="aspect-video w-full rounded-[22px] bg-navy" controls muted playsInline preload="metadata" poster={file('/media/how-it-works.jpg')} onTimeUpdate={e => setNow(e.currentTarget.currentTime)}>
        <source src={file('/media/how-it-works-1080p.mp4')} type="video/mp4" />
      </video>
      {list && (
        <nav className="card p-3!" aria-label="Video chapters">
          <ol className="max-h-[400px] overflow-y-auto">
            {chapters.map(c => (
              <li key={c.at}>
                <button onClick={() => jump(c.at)} aria-current={c === current || undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${c === current ? 'bg-paper font-bold' : 'hover:bg-paper'}`}>
                  <Play size={14} className="flex-none text-link" aria-hidden /><span className="flex-1">{c.label}</span><span className="text-muted tabular-nums">{clock(c.at)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      )}
    </div>
  )
}

/** Opens by itself the first time a student or a teacher enters, then never again. The same video stays under How it works. */
export function GuideWelcome({ me }: { me: User }) {
  const act = useAct()
  const [open, setOpen] = useState(!me.guide_seen && me.role !== 'forum')   // there is no video for forums yet
  if (!open) return null
  const close = () => { setOpen(false); act.mutate({ path: '/profile/guide-seen', method: 'PUT' }) }
  return (
    <Modal wide title="How the portal works" onClose={close}>
      <p className="mb-4 text-sm">A short video, about {Math.round(video.seconds / 60)} minutes. It has subtitles and no sound. You can watch it again any time under How it works.</p>
      <Walkthrough list={false} />
      <button className="btn mt-5" onClick={close}>Start using the portal</button>
    </Modal>
  )
}
