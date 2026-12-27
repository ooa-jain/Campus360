import type { ReactNode } from 'react'
import type { Look } from '../lib/books'

/** Small enough for the longest word to fit on one line of the cover. */
const titleSize = (t: string) => Math.min(t.length > 24 ? 10.5 : 13.5, 125 / Math.max(...t.split(/[\s-]/).map(w => w.length)))
/** The front of a book. Its lettering scales with its width. */
export const Cover = ({ b }: { b: { title: string; by: string; look: Look; art: ReactNode } }) => (
  <div className="cv" style={{ background: b.look.cover, color: b.look.ink }}><b style={{ fontSize: `${titleSize(b.title)}cqw` }}>{b.title}</b><small>{b.by}</small><span className="pic">{b.art}</span></div>
)
