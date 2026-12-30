import { Link2, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'
import type { CampusEvent } from '../lib/api'
import { whenOf } from '../lib/campus'

/** The link of an event, to send to a class group. It opens the poster and the form at once. */
export function Share({ e }: { e: CampusEvent }) {
  const url = `${location.origin}/events/${e.id}`
  const text = `${e.title}\n${whenOf(e)}, ${e.venue}\nBy ${e.organiser}. Apply here: ${url}`
  return (
    <div className="flex flex-wrap gap-2">
      <button type="button" className="btn sm" onClick={() => navigator.clipboard.writeText(url).then(() => toast.success('Link copied'), () => toast.error(`Copy this link: ${url}`))}><Link2 size={15} aria-hidden /> Copy the link</button>
      <a className="btn sm green" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden /> Share on WhatsApp</a>
    </div>
  )
}
