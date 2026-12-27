import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'
import type { Req } from '../lib/api'
import { fmtMonth, fmtRange, shiftMonth } from '../lib/utils'
import { Badge } from './common'

const tones: Record<string, string> = { requested: 'bg-[#ffeeb8]', planned: 'bg-[#dcefff]', submitted: 'bg-[#ffe3dc]', approved: 'bg-[#dff0e3]' }

/** Month view of who is away and when. Phones get a list instead of the grid. */
export default function Calendar({ requests, today, showNames, onOpen }: { requests: Req[]; today: string; showNames?: boolean; onOpen: (r: Req) => void }) {
  const [month, setMonth] = useState(today.slice(0, 7))
  const [y, m] = month.split('-').map(Number)
  const days = new Date(y, m, 0).getDate()
  const lead = (new Date(y, m - 1, 1).getDay() + 6) % 7
  // One line for each event, though each subject has its own request.
  const live = requests.filter((r, i) => r.status in tones && requests.findIndex(x => x.trip === r.trip && x.status in tones) === i)
  const inMonth = live
    .filter(r => r.date_from.slice(0, 7) <= month && r.date_to.slice(0, 7) >= month)
    .sort((a, b) => a.date_from.localeCompare(b.date_from))
  const name = (r: Req) => (showNames ? `${r.student_name}: ${r.event}` : r.event)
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
          const list = inMonth.filter(r => r.date_from <= date && r.date_to >= date)
          return (
            <div key={date} style={i ? undefined : { gridColumnStart: lead + 1 }} className={`min-h-21 min-w-0 rounded-xl border p-1.5 ${date === today ? 'border-2 border-navy' : 'border-line'}`}>
              <div className="text-xs font-semibold">{i + 1}</div>
              {list.slice(0, 2).map(r => <button key={r.id} title={name(r)} onClick={() => onOpen(r)} className={`mt-1 block w-full truncate rounded-md px-1.5 py-0.5 text-left text-[11px] ${tones[r.status]}`}>{name(r)}</button>)}
              {list.length > 2 && <div className="mt-0.5 text-[11px] text-muted">and {list.length - 2} more</div>}
            </div>
          )
        })}
      </div>
      <ul className="md:hidden">
        {inMonth.map(r => (
          <li key={r.id}><button className="w-full border-b border-line py-3 text-left text-sm" onClick={() => onOpen(r)}><b>{name(r)}</b><span className="mt-1 flex flex-wrap items-center gap-2 text-muted">{fmtRange(r.date_from, r.date_to)} <Badge r={r} /></span></button></li>
        ))}
      </ul>
      {inMonth.length === 0 && <p className="mt-3 text-sm text-muted">Nobody is away this month.</p>}
    </div>
  )
}
