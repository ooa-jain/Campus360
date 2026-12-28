type Pictured = { id: string; name: string; photo?: string | null; id_card?: string | null }

/** Address of a picture. The time it was saved is part of it, so a new picture shows at once. */
export const pictureOf = (u: Pictured, kind: 'photo' | 'id_card') => { const at = u[kind]; return at ? `/api/people/${u.id}/${kind}?at=${encodeURIComponent(at)}` : null }

export function Avatar({ user, size = 28 }: { user: Pictured; size?: number }) {
  const src = pictureOf(user, 'photo')
  const box = { width: size, height: size, fontSize: size * 0.4 }
  return src
    ? <img src={src} alt="" style={box} className="flex-none rounded-full object-cover" />
    : <span aria-hidden style={box} className="grid flex-none place-items-center rounded-full bg-navy font-bold text-white">{user.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
}
