import type { ForumBrief } from '../lib/api'
import { tone } from '../lib/campus'
import { pictureOf } from './Avatar'

/** A forum's logo, or its first letters on its own colour. */
export function ForumMark({ f, size = 40 }: { f: Pick<ForumBrief, 'id' | 'name' | 'color' | 'photo'>; size?: number }) {
  const src = pictureOf(f, 'photo'), box = { width: size, height: size }
  return src
    ? <img src={src} alt="" style={box} className="flex-none rounded-xl object-cover" />
    : <span aria-hidden style={{ ...box, ...tone(f.color), fontSize: size * 0.36 }} className="grid flex-none place-items-center rounded-xl font-bold">{f.name.split(/[\s&-]+/).filter(w => /\w/.test(w)).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
}
