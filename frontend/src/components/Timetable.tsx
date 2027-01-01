import { useQuery } from '@tanstack/react-query'
import { Download } from 'lucide-react'
import { api } from '../lib/api'
import { useUpload } from '../lib/calendar'
import { clock } from '../lib/campus'
import { plural } from '../lib/utils'
import { UploadButton, UploadErrors } from './Upload'

type Slot = { day: number; time_from: string; time_to: string; code: string; teacher: string; subject: string }
const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** The week of a class, or of the student who is signed in when no class is given. */
export function Timetable({ classId }: { classId?: string }) {
  const { data = [], isSuccess } = useQuery({ queryKey: ['timetable', classId ?? 'mine'], queryFn: () => api<Slot[]>(classId ? `/classes/${classId}/timetable` : '/timetable') })
  if (!isSuccess) return null
  if (!data.length) return <p className="note mt-4">No timetable yet.{classId ? ' Upload the Excel at least 3 weeks before the classes start.' : ' Your teacher uploads it.'}</p>
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {DAYS.map((name, day) => {
        const today = data.filter(s => s.day === day)
        return today.length > 0 && (
          <section key={name} className="rounded-2xl bg-paper p-4">
            <h4 className="text-sm font-bold">{name}</h4>
            <ul>{today.map((s, i) => <li key={i} className="border-b border-line py-2 text-sm last:border-0"><b>{s.subject}</b><span className="block text-[13px] text-muted">{clock(s.time_from)} to {clock(s.time_to)}{s.teacher && ` · ${s.teacher}`}</span></li>)}</ul>
          </section>
        )
      })}
    </div>
  )
}

export const Template = ({ kind }: { kind: 'timetable' | 'faculty-mapping' }) => <a className="btn sm ghost" href={`/api/department/${kind}.xlsx`} download><Download size={15} aria-hidden /> Excel format</a>

/** One Excel for one section or for all of them. Each section in the file replaces its old timetable. */
export function UploadTimetable() {
  const file = useUpload<{ added: number; sections: number; errors: string[] }>('/timetable/import', r => `${plural(r.added, 'class hour')} saved for ${plural(r.sections, 'section')}`)
  return (
    <div>
      <div className="flex flex-wrap gap-2.5"><UploadButton label="Upload the timetable" busy={file.busy} onFile={file.send} ask="The timetable of each section in this file will replace the one already here. Continue?" /><Template kind="timetable" /></div>
      <UploadErrors errors={file.errors} />
    </div>
  )
}
