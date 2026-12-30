import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Failed, Head, Loading, Stats } from '../components/common'
import { ClassSwitch } from '../components/TopTabs'
import { useAnalytics, useMe, type Point } from '../lib/api'
import { useChosenClass } from '../lib/chosen'
import { fmtDate, fmtMonth, fmtShort } from '../lib/utils'

const BLUE = 'var(--color-link)'   // changes with dark mode
const GRID = 'var(--color-line)'
const text = { fontSize: 12, fill: 'var(--color-muted)' }
const same = (s: string) => s

type ChartProps = { title: string; sub: string; data: Point[]; unit?: string; name?: (s: string) => string; kind?: 'rows' | 'columns' | 'line'; tick?: (s: string) => string }

/** One measure per chart, one colour, and the same numbers as a table underneath. */
export function Chart({ title, sub, data, unit = '', name = same, tick = name, kind = 'rows' }: ChartProps) {
  const tip = (
    <Tooltip
      cursor={kind === 'line' ? { stroke: '#8f8a7c' } : { fill: 'var(--color-paper)' }}
      labelFormatter={l => name(String(l))}
      formatter={v => [`${v}${unit}`, sub]}
      contentStyle={{ borderRadius: 12, border: `1px solid ${GRID}`, fontSize: 13, background: 'var(--color-surface)' }}
      itemStyle={{ color: 'var(--color-ink)' }}
    />
  )
  return (
    <figure className="card min-w-0">
      <figcaption><h3>{title}</h3><p className="text-sm text-muted">{sub}</p></figcaption>
      {data.length === 0 ? <p className="mt-6 text-sm">Nothing recorded yet.</p> : (
        <div className="mt-4" style={{ height: kind === 'rows' ? data.length * 42 + 10 : 250 }}>
          <ResponsiveContainer width="100%" height="100%">
            {kind === 'line' ? (
              <LineChart data={data} margin={{ top: 12, right: 24, left: -14, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tickFormatter={tick} tick={text} tickLine={false} axisLine={{ stroke: GRID }} minTickGap={18} />
                <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit={unit} tick={text} tickLine={false} axisLine={false} />
                {tip}
                <Line dataKey="value" stroke={BLUE} strokeWidth={2} type="linear" dot={{ r: 4, fill: BLUE, stroke: 'var(--color-surface)', strokeWidth: 2 }} activeDot={{ r: 6 }} isAnimationActive={false} />
              </LineChart>
            ) : kind === 'columns' ? (
              <BarChart data={data} margin={{ top: 22, right: 8, left: -14, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke={GRID} />
                <XAxis dataKey="label" tickFormatter={tick} tick={text} tickLine={false} axisLine={{ stroke: GRID }} />
                <YAxis domain={[0, (max: number) => max > 12 ? Math.ceil(max / 20) * 20 : Math.max(4, Math.ceil(max / 4) * 4)]} tick={text} tickLine={false} axisLine={false} allowDecimals={false} />
                {tip}
                <Bar dataKey="value" fill={BLUE} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false}><LabelList dataKey="value" position="top" style={text} /></Bar>
              </BarChart>
            ) : (
              <BarChart data={data} layout="vertical" margin={{ top: 0, right: 44, left: 0, bottom: 0 }}>
                <XAxis type="number" hide domain={unit === '%' ? [0, 100] : [0, 'dataMax']} />
                <YAxis type="category" dataKey="label" width={158} tick={text} tickLine={false} axisLine={{ stroke: GRID }} />
                {tip}
                <Bar dataKey="value" fill={BLUE} maxBarSize={20} radius={[0, 4, 4, 0]} isAnimationActive={false}><LabelList dataKey="value" position="right" style={text} formatter={v => `${v}${unit}`} /></Bar>
              </BarChart>
            )}
          </ResponsiveContainer>
        </div>
      )}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted">Show as table</summary>
        <table className="data"><tbody>{data.map(p => <tr key={p.label}><td>{name(p.label)}</td><td className="text-right! tabular-nums">{p.value === null ? 'Not recorded' : p.value + unit}</td></tr>)}</tbody></table>
      </details>
    </figure>
  )
}

export default function Insights() {
  const { data: me } = useMe()
  const { list, one } = useChosenClass()
  // A teacher sees one class at a time and never two added up. The academic office can also see the whole programme.
  const of = one ?? (me?.role === 'faculty' ? list?.[0] : undefined)
  const a = useAnalytics(of?.id, !!list)
  if (a.isError) return <Failed error={a.error} retry={a.refetch} />
  if (!a.data) return <Loading />
  const d = a.data
  return (
    <section className="pt-9 pb-16"><div className="wrap">
      <ClassSwitch each />
      <Head kicker={of ? 'One class' : 'Programme view'} title={of?.name ?? 'Insights'} sub={of ? 'Every number is about this class only, across all its courses.' : 'Every number is counted from the requests and Friday checks in the database, across all courses.'} />
      <Stats items={[['Students', d.students], ['Waiting on faculty', d.needs_action], ['Learning hours', Math.round(d.hours.reduce((s, p) => s + (p.value ?? 0), 0))], ['Letters issued', d.recognitions]]} />
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Chart title="Where requests stand" sub="Requests by status" data={d.status} />
        <Chart title="Why students are away" sub="Requests by track" data={d.tracks} />
        <Chart title="Are the checks being met?" sub="Share of all four pillars ticked, last 8 Fridays" data={d.compliance} unit="%" kind="line" name={fmtDate} tick={fmtShort} />
        <Chart title="Pillars on the latest Friday" sub={`Students ticked, ${fmtDate(d.latest_week)}`} data={d.pillars} unit="%" />
        <Chart title="Learning hours logged" sub="Hours by month" data={d.hours} unit=" h" kind="columns" name={fmtMonth} tick={m => fmtMonth(m).slice(0, 3)} />
        <Chart title="Outcomes students built" sub="Reports that map to each outcome" data={d.outcomes} />
      </div>
    </div></section>
  )
}
