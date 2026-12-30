import { CircleAlert, CircleCheck, CircleHelp } from 'lucide-react'
import type { Req } from '../lib/api'

/** Is this student really on a festing team? Said at a glance, from the lists of the academic office. */
export function TeamMark({ r }: { r: Req }) {
  const t = r.who?.team, fest = r.track === 'College fests'
  if (!t || (!fest && t.state !== 'on')) return null
  const teams = t.teams.map(x => `${x.team}${x.role && x.role !== 'Member' ? ` (${x.role})` : ''}`).join(', ')
  const [tone, Icon, text] = ({
    on: ['approved', CircleCheck, `On the festing team: ${teams}`],
    name: ['requested', CircleHelp, `This name is on ${teams}, without a register number. Please check`],
    other: ['submitted', CircleAlert, `This register number belongs to ${t.listed_as} on the team list`],
    off: ['submitted', CircleAlert, 'Not on any festing team'],
    none: ['', CircleHelp, 'No festing team list yet'],
  } as const)[t.state]
  return <span className={`badge ${tone} w-fit whitespace-normal!`}><Icon size={13} className="flex-none" aria-hidden />{text}</span>
}

/** Team, part in the event and forums of the student, for the teacher who decides. */
export function Who({ r }: { r: Req }) {
  if (!r.who) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      <TeamMark r={r} />
      {r.who.part && <span className="badge planned">{r.who.part}</span>}
      {r.who.forums.map(f => <span key={f.name} className="badge whitespace-normal!">{f.name}: {f.role}</span>)}
    </div>
  )
}
