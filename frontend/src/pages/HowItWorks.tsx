import { Download, FileText, Play } from 'lucide-react'
import { useRef, useState } from 'react'
import { Head } from '../components/common'
import video from '../lib/video.json'
import { file } from '../lib/file'

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

// One chapter per change of label, so "Student · Step 3" appears once even if it has two sentences.
const chapters = video.lines.filter((l, i) => l.label !== video.lines[i - 1]?.label)

const films = [
  { id: 'away-game', title: 'Away Game', kicker: 'Short film · 1:01 · with narration', text: 'A pop-up storybook about Number Seven, who has a match and three classes on the same Friday.', label: 'Away Game, a one-minute narrated film with subtitles', captions: false },
  { id: 'keep-the-marks', title: 'Keep the marks', kicker: 'Short film · 0:29 · with commentary', text: 'A student leaves class for a match, and the three classes they miss come flying after them.', label: 'Keep the marks, a 29-second animated film with a commentator', captions: true },
]

const downloads = [
  { file: 'away-game.mp4', title: 'Away Game', sub: 'MP4, 1080p, 15 MB, 1 minute. Best for orientation and class groups.', icon: Download },
  { file: 'keep-the-marks.mp4', title: 'Keep the marks', sub: 'MP4, 1080p, 12 MB, 29 seconds. Best for events and social media.', icon: Download },
  { file: 'how-it-works-1080p.mp4', title: 'Walkthrough, Full HD', sub: `MP4, 1080p, ${mb(video.full)}. Best for a projector.`, icon: Download },
  { file: 'how-it-works-720p.mp4', title: 'Walkthrough, small', sub: `MP4, 720p, ${mb(video.small)}. Best for phones and messages.`, icon: Download },
  { file: 'how-it-works-transcript.txt', title: 'Walkthrough transcript', sub: 'Text file with the time of each step.', icon: FileText },
]

export default function HowItWorks() {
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
    <section className="pt-9 pb-16"><div className="wrap">
      <Head kicker={`Video · ${clock(video.seconds)}`} title="How it works" sub="Follow one request from the first form to the final letter. The people and events in the video are examples." />
      <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_300px]">
        <video ref={player} className="aspect-video w-full rounded-[22px] bg-navy" controls playsInline preload="metadata" poster={file('/media/how-it-works.jpg')} onTimeUpdate={e => setNow(e.currentTarget.currentTime)}>
          <source src={file('/media/how-it-works-1080p.mp4')} type="video/mp4" />
        </video>
        <nav className="card p-3!" aria-label="Video chapters">
          <ol className="max-h-[400px] overflow-y-auto">
            {chapters.map(c => (
              <li key={c.at}>
                <button onClick={() => jump(c.at)} aria-current={c === current || undefined} className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${c === current ? 'bg-paper font-bold' : 'hover:bg-paper'}`}>
                  <Play size={14} className="flex-none text-blue" aria-hidden /><span className="flex-1">{c.label}</span><span className="text-muted tabular-nums">{clock(c.at)}</span>
                </button>
              </li>
            ))}
          </ol>
        </nav>
      </div>

      <h3 className="mt-10 text-2xl">Two short films</h3>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        {films.map(f => (
          <article key={f.id} className="rounded-[22px] bg-navy p-5 text-white md:p-6">
            <video className="aspect-video w-full rounded-2xl" controls playsInline preload="metadata" poster={file(`/media/${f.id}.jpg`)} aria-label={f.label}>
              <source src={file(`/media/${f.id}.mp4`)} type="video/mp4" />
              {f.captions && <track kind="captions" src={file(`/media/${f.id}.vtt`)} srcLang="en" label="English" />}
            </video>
            <div className="kicker mt-5 text-sun!">{f.kicker}</div>
            <h3 className="text-2xl text-white">{f.title}</h3>
            <p className="mt-2 text-[#c3cbe2]">{f.text}</p>
          </article>
        ))}
      </div>

      <h3 className="mt-10 text-2xl">Download</h3>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {downloads.map(d => (
          <a key={d.file} href={file(`/media/${d.file}`)} download className="flex items-start gap-4 rounded-[22px] bg-sun p-5 transition-transform hover:-translate-y-1">
            <span className="num size-10!"><d.icon size={18} aria-hidden /></span>
            <span><b className="font-display text-lg font-extrabold text-navy">{d.title}</b><span className="block text-sm">{d.sub}</span></span>
          </a>
        ))}
      </div>

      <details className="card mt-5">
        <summary className="cursor-pointer font-semibold">Read the transcript</summary>
        <ol className="mt-3 text-sm">{video.lines.map(l => <li key={l.at} className="flex gap-4 border-b border-line py-2"><span className="text-muted tabular-nums">{clock(l.at)}</span><span><b>{l.label}.</b> {l.text}</span></li>)}</ol>
      </details>
    </div></section>
  )
}
