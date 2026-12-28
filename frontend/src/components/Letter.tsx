import { Printer } from 'lucide-react'
import type { LetterData } from '../lib/api'
import { fmtDate, fmtMonth, fmtRange } from '../lib/utils'
import { Modal } from './common'
import { Logo } from './Opening'

const lines: Record<string, string> = {
  appreciation: 'In appreciation of representing the university in',
  recommendation: 'Recommended to employers for the learning and work shown in',
  honours: 'Honoured for outstanding learning and conduct in',
}

/** What a certificate says about one campus event. */
const eventLine = ({ title, date_from, date_to, venue, job, hours }: NonNullable<LetterData['event']>) =>
  `${job ? `Volunteered (${job}) at` : 'Took part in'} ${title}, ${fmtRange(date_from, date_to)}, ${venue}.${hours ? ` Volunteer hours: ${hours}.` : ''} Attendance was recorded at the event.`

export function LetterBody({ letter: l }: { letter: LetterData }) {
  return (
    <div className="letter relative overflow-hidden rounded-2xl border-3 border-sun p-7">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <Logo height={50} />
        {l.sample && <span className="badge requested">Sample, not an issued {l.event ? 'certificate' : 'letter'}</span>}
      </div>
      <div className="kicker">Center for Management Studies · {fmtMonth(l.month)}</div>
      <h2 className="text-3xl!">{l.label}</h2>
      <p className="num-display mt-5 text-2xl">{l.name}</p>
      <p className="mt-2">
        {l.event ? eventLine(l.event) : <>{lines[l.type]} {l.events.join(', ')}. All four Assurance of Learning checks were complete every Friday of {fmtMonth(l.month)}.</>}
      </p>
      <div className="mt-7 flex flex-wrap justify-between gap-4 border-t border-line pt-4 text-sm">
        <div><b>{l.issued_by}</b><br />{fmtDate(l.issued_at)}</div>
        <div className="sm:text-right">Check this {l.event ? 'certificate' : 'letter'} at<br /><b className="break-all">{location.origin}/verify/{l.code}</b></div>
      </div>
    </div>
  )
}

export const LetterModal = ({ letter, onClose }: { letter: LetterData; onClose: () => void }) => (
  <Modal title={letter.label} onClose={onClose} wide>
    <LetterBody letter={letter} />
    <button className="btn no-print mt-5" onClick={() => window.print()}><Printer size={17} /> Print or save as PDF</button>
  </Modal>
)
