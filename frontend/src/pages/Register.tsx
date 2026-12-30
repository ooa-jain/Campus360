import confetti from 'canvas-confetti'
import { Award, Check, ChevronLeft, ChevronRight, Download } from 'lucide-react'
import { useState } from 'react'
import { Failed, Head, Loading, Modal } from '../components/common'
import { LetterModal } from '../components/Letter'
import { ClassSwitch } from '../components/TopTabs'
import { useAct, useLetters, useMe, useMeta, useRegister, type LetterData, type RegisterRow } from '../lib/api'
import { useChosenClass } from '../lib/chosen'
import { fmtDate, fmtMonth, fmtShort, shiftMonth } from '../lib/utils'

export default function RegisterPage() {
  const { data: me } = useMe()
  const { data: meta } = useMeta()
  const [month, setMonth] = useState('')
  const [pickedWeek, setWeek] = useState('')
  const [award, setAward] = useState<RegisterRow | null>(null)
  const [letter, setLetter] = useState<LetterData | null>(null)
  const reg = useRegister(month), chosen = useChosenClass()
  const letters = useLetters()
  const act = useAct()
  const issue = useAct<LetterData>()
  if (reg.isError) return <Failed error={reg.error} retry={reg.refetch} />
  if (!me || !meta || !reg.data) return <Loading />

  const d = reg.data
  const staff = me.role !== 'student', rows = chosen.only(d.rows)
  const week = d.weeks.includes(pickedWeek) ? pickedWeek : d.weeks[d.weeks.length - 1]
  const openLetter = (code: string) => setLetter(letters.data?.find(l => l.code === code) ?? null)

  return (
    <section className="pt-9 pb-16"><div className="wrap">
      {staff && <ClassSwitch />}
      <Head kicker={staff && chosen.one?.name || 'Assurance of learning'} title={staff ? 'Assurance of Learning register' : 'My AoL record'} sub={staff
        ? 'Tick the four pillars every Friday. After the last Friday, a student with every tick and a completed activity can be recognised.'
        : 'Faculty tick four pillars every Friday. Every tick in the month, plus a completed activity, makes you eligible for recognition at month end.'} />
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="flex items-center rounded-full bg-surface">
          <button className="rounded-full p-2.5" aria-label="Previous month" onClick={() => setMonth(shiftMonth(d.month, -1))}><ChevronLeft size={19} /></button>
          <b className="min-w-34 text-center text-sm" aria-live="polite">{fmtMonth(d.month)}</b>
          <button className="rounded-full p-2.5" aria-label="Next month" disabled={d.month >= d.latest_month} onClick={() => setMonth(shiftMonth(d.month, 1))}><ChevronRight size={19} /></button>
        </div>
        {d.weeks.map(w => <button key={w} aria-pressed={w === week} className={`chip ${w === week ? 'on' : ''}`} onClick={() => setWeek(w)}>Fri {fmtShort(w)}</button>)}
        {staff && <a className="btn sm ghost ml-auto" href={`/api/register/export.csv?month=${d.month}${chosen.id && `&class_id=${chosen.id}`}`}><Download size={15} /> Export to Excel</a>}
      </div>

      {!week ? <p className="note mt-6 max-w-xl">No Friday has come round in this month yet.</p> : (
        <div className="card mt-5 p-4!"><div className="table-wrap">
          <table className="data mid min-w-[780px]">
            <caption className="sr-only">Checks for {fmtDate(week)}</caption>
            <thead><tr><th>Student</th>{Object.values(d.pillars).map(p => <th key={p}>{p}</th>)}<th>Month score</th><th>Recognition</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.student_id}>
                  <td><b>{r.name}</b><br /><small>{r.usn}{r.section && ` · Section ${r.section}`}</small></td>
                  {Object.entries(d.pillars).map(([k, label]) => {
                    const on = !!r.weeks[week]?.[k]
                    return (
                      <td key={k}>
                        {staff
                          ? <button className={`tick ${on ? 'on' : ''}`} aria-pressed={on} aria-label={`${label}, ${r.name}`} disabled={act.isPending} onClick={() => act.mutate({ path: '/register', method: 'PUT', body: { student_id: r.student_id, week, pillar: k, value: !on } })}>{on && <Check size={19} />}</button>
                          : <span className={`tick ${on ? 'on' : ''}`} role="img" aria-label={on ? 'Done' : 'Not yet'}>{on && <Check size={19} />}</span>}
                      </td>
                    )
                  })}
                  <td><div className="ring" style={{ '--p': r.score } as React.CSSProperties}><span>{r.score}%</span></div></td>
                  <td>
                    <div className="flex flex-col items-center gap-1.5">
                      {r.recognitions.map(a => <button key={a.code} className="text-[13px] font-semibold text-link underline" onClick={() => openLetter(a.code)}>{a.label}</button>)}
                      {staff && r.eligible && r.recognitions.length < Object.keys(meta.recognitions).length && <button className="btn sm green" onClick={() => setAward(r)}><Award size={15} /> Recognise</button>}
                      {!r.eligible && !r.recognitions.length && <span className="text-[13px] text-muted">{r.on_track ? 'On track, opens at month end' : r.score === 100 ? 'Needs a completed activity' : 'In weekly review'}</span>}
                      {!staff && r.eligible && !r.recognitions.length && <span className="text-[13px] font-semibold">Eligible</span>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {rows.length === 0 && <p className="p-4 text-sm">No students yet. The academic office can add them in Admin.</p>}
        </div></div>
      )}
      <p className="mt-5 text-sm"><b>Outcomes mapped:</b> {Object.entries(meta.outcomes).map(([k, v]) => `${k} ${v}`).join(' · ')}</p>

      {award && (
        <Modal title={`Recognise ${award.name}`} onClose={() => setAward(null)}>
          <p className="mb-4">Issue one of these for {fmtMonth(d.month)}. The student is notified straight away.</p>
          <div className="grid gap-2.5">
            {Object.entries(meta.recognitions).filter(([k]) => !award.recognitions.some(a => a.type === k)).map(([k, label]) => (
              <button key={k} className="btn" disabled={issue.isPending} onClick={() => issue.mutate({ path: '/recognitions', body: { student_id: award.student_id, month: d.month, type: k }, done: `${label} issued` }, {
                onSuccess: l => {
                  setAward(null)
                  setLetter(l)
                  confetti({ particleCount: 110, spread: 75, origin: { y: 0.7 }, zIndex: 60, disableForReducedMotion: true, colors: ['#f5bd1f', '#f58f76', '#2f6b45', '#1e4e8a'] })
                },
              })}>{label}</button>
            ))}
          </div>
        </Modal>
      )}
      {letter && <LetterModal letter={letter} onClose={() => setLetter(null)} />}
    </div></section>
  )
}
