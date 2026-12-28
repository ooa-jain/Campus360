import { useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api } from '../lib/api'

export type Found = { id: string; name: string; department: string; semester: string; section: string; member: boolean }
export const studyOf = (s: Pick<Found, 'department' | 'semester' | 'section'>) => [s.department, s.semester && `Semester ${s.semester}`, s.section && `Section ${s.section}`].filter(Boolean).join(' · ')

/** Finds students while you type. `taken` says why someone cannot be picked. */
export function FindStudent({ label, onPick, taken }: { label: string; onPick: (s: Found) => void; taken?: (s: Found) => string }) {
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => { const wait = setTimeout(() => setQ(text.trim()), 250); return () => clearTimeout(wait) }, [text])
  const found = useQuery({ queryKey: ['find', q], queryFn: () => api<Found[]>(`/forum/find?q=${encodeURIComponent(q)}`), enabled: q.length >= 3 })
  return (
    <div>
      <label className="field"><span>{label}</span>
        <span className="relative block"><Search size={17} className="absolute top-3.5 left-3.5 text-muted" aria-hidden /><input className="input pl-10!" value={text} onChange={e => setText(e.target.value)} placeholder="Name, email or register number" autoComplete="off" /></span>
      </label>
      <div aria-live="polite">
        {q.length >= 3 && found.data?.length === 0 && <p className="mt-2 text-sm text-muted">No student found for “{q}”.</p>}
        {q.length >= 3 && !!found.data?.length && (
          <ul className="mt-2 overflow-hidden rounded-[14px] border border-line">
            {found.data.map(s => {
              const why = taken?.(s)
              return (
                <li key={s.id} className="border-b border-line last:border-0">
                  <button type="button" disabled={!!why} onClick={() => { onPick(s); setText('') }} className="flex w-full items-baseline justify-between gap-3 px-4 py-2.5 text-left text-sm hover:bg-paper">
                    <span><b>{s.name}</b> <span className="text-muted">{studyOf(s)}</span></span>{why && <span className="text-[13px] font-semibold text-green">{why}</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
