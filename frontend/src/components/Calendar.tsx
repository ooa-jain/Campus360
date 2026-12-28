import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import type { Req } from '../lib/api'
import { fmtMonth, fmtRange, shiftMonth } from '../lib/utils'
import { Badge } from './common'

const tones: Record<string, string> = { requested: 'bg-[#ffeeb8]', planned: 'bg-[#dcefff]', submitted: 'bg-[#ffe3dc]', approved: 'bg-[#dff0e3]' }

/** Who is away, and when. */
export default function Calendar({ requests, today, showNames, onOpen }: { requests: Req[]; today: string; showNames?: boolean; onOpen: (r: Req) => void }) {
  // One line for each event, though each subject has its own request.
  const live = requests.filter((r, i) => r.status in tones && requests.findIndex(x => x.trip === r.trip && x.status in tones) === i)
  const items = live.map(r => ({
    id: r.id, from: r.date_from, to: r.date_to, label: showNames ? `${r.student_name}: ${r.event}` : r.event, tone: tones[r.status], badge: <Badge r={r} />,
  }))
  return <MonthView items={items} today={today} empty="Nobody is away this month." onOpen={id => onOpen(requests.find(r => r.id === id)!)} />
}

export type Entry = { id: string; from: string; to: string; label: string; tone: string; badge?: ReactNode }

/** One month with everything that falls in it. Phones get a list instead of the grid. */
export function MonthView({ items, today, empty, onOpen }: { items: Entry[]; today: string; empty: string; onOpen: (id: string) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
  const inMonth = items
    .filter(r => r.from.slice(0, 7) <= month && r.to.slice(0, 7) >= month)
    .sort((a, b) => a.from.localeCompare(b.from))
  return (
    <div className="card">
      <div className="mb-4 flex items-center justify-between">
        <button className="rounded-full p-2 hover:bg-paper" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft /></button>
        <h3 aria-live="polite">{fmtMonth(month)}</h3>
        <button className="rounded-full p-2 hover:bg-paper" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight /></button>
      </div>
      <div className="hidden grid-cols-7 gap-1 md:grid">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => <div key={d} className="pb-1 text-center text-xs font-bold text-muted">{d}</div>)}
        {Array.from({ length: days }, (_, i) => {
          const date = `${month}-${String(i + 1).padStart(2, '0')}`
          const list = inMonth.filter(r => r.from <= date && r.to >= date)
          return (
            <div key={date} style={i ? undefined : { gridColumnStart: lead + 1 }} className={`min-h-21 min-w-0 rounded-xl border p-1.5 ${date === today ? 'border-2 border-navy' : 'border-line'}`}>
              <div className="text-xs font-semibold">{i + 1}</div>
              {list.slice(0, 2).map(r => <button key={r.id} title={r.label} onClick={() => onOpen(r.id)} className={`mt-1 block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] ${r.tone}`}>{r.label}</button>)}
              {list.length > 2 && <div className="mt-0.5 text-[11px] text-muted">and {list.length - 2} more</div>}
            </div>
          )
        })}
      </div>
      <ul className="md:hidden">
        {inMonth.map(r => (
          <li key={r.id}><button className="w-full border-b border-line py-3 text-left text-sm" onClick={() => onOpen(r.id)}><b>{r.label}</b><span className="mt-1 flex flex-wrap items-center gap-2 text-muted">{fmtRange(r.from, r.to)} {r.badge}</span></button></li>
        ))}
      </ul>
      {inMonth.length === 0 && <p className="mt-3 text-sm text-muted">{empty}</p>}
    </div>
  )
}
