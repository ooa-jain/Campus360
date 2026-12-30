import { Download, Trash2 } from 'lucide-react'
import { Stats } from '../components/common'
import { useAct } from '../lib/api'
import type { FormDetail } from '../lib/forms'
import { fmtDate, fmtShort } from '../lib/utils'
import { Chart } from './Insights'

const said = (v?: string | string[]) => (Array.isArray(v) ? v.join(', ') : v ?? '')
const at = (iso: string) => `${fmtShort(iso)}, ${iso.slice(11, 16)}`

/** The analysis of one form: how many opened and answered it, what they said, and every answer. */
export default function FormAnswers({ f }: { f: FormDetail }) {
  const act = useAct()
  const rate = f.views ? Math.min(100, Math.round((f.answers / f.views) * 100)) : 0
  const today = f.days.at(-1)
  if (!f.answers) return <><Stats items={[['Opened the form', f.views], ['Answers', 0]]} /><p className="note mt-6 max-w-xl">{f.status === 'draft' ? 'Share the form first. The answers and the charts appear here by themselves.' : 'No answers yet. They appear here by themselves, so you can leave this page open.'}</p></>
  return (
    <>
      <Stats items={[['Opened the form', f.views], ['Answers', f.answers], ['Finished it', rate, '%'], [`On ${fmtShort(today!.label)}`, today!.value ?? 0]]} />
      <div className="mt-6 grid items-start gap-4 lg:grid-cols-2">
        <Chart title="Answers by day" sub="Answers sent" data={f.days} kind="columns" name={fmtDate} tick={fmtShort} />
        {f.summary.map(s => s.counts.length > 0
          ? <Chart key={s.id} title={s.label} sub={`${s.answered} of ${f.answers} answered${s.average !== null ? `, ${s.average} on average` : ''}`} data={s.counts} name={s.kind === 'rating' ? l => `${l} ${l === '1' ? 'star' : 'stars'}` : undefined} />
          : (
            <figure key={s.id} className="card min-w-0">
              <figcaption><h3 className="break-words">{s.label}</h3><p className="text-sm text-muted">{s.answered} of {f.answers} answered{s.average !== null && `, ${s.average} on average`}</p></figcaption>
              <ul className="mt-3">{s.texts.map((t, i) => <li key={i} className="line-clamp-3 border-t border-line py-2 text-sm break-words">{t}</li>)}</ul>
              {s.answered > s.texts.length && <p className="mt-1 text-[13px] text-muted">The latest {s.texts.length}. All of them are below.</p>}
            </figure>
          ))}
      </div>
      <div className="card mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h3>Every answer · {f.answers}</h3><a className="btn sm" href={`/api/forms/${f.id}/answers.xlsx`} download><Download size={15} aria-hidden /> Download Excel</a></div>
        <p className="mt-1 text-[13px] text-muted">These are personal details. Keep the file to yourself and delete it when you no longer need it.</p>
        <div className="table-wrap mt-3 max-h-[560px] overflow-y-auto"><table className="data" style={{ minWidth: 200 + f.fields.length * 150 }}>
          <thead><tr><th>Sent</th>{f.fields.map(x => <th key={x.id}>{x.label}</th>)}<th><span className="sr-only">Remove</span></th></tr></thead>
          <tbody>{f.people.map(p => (
            <tr key={p.id}>
              <td className="whitespace-nowrap text-muted">{at(p.at)}</td>{f.fields.map(x => <td key={x.id} className="max-w-72 align-top break-words whitespace-pre-line">{said(p.answers[x.id])}</td>)}
              <td><button className="rounded-full p-2 hover:bg-paper" aria-label={`Remove the answer of ${at(p.at)}`} title="Remove" disabled={act.isPending} onClick={() => confirm('Remove this answer? It cannot be undone.') && act.mutate({ path: `/forms/${f.id}/answers/${p.id}`, method: 'DELETE', done: 'Answer removed' })}><Trash2 size={16} /></button></td>
            </tr>
          ))}</tbody>
        </table></div>
      </div>
    </>
  )
}
