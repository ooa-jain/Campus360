export const fmtDate = (d: string) =>
  new Date(d.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const fmtShort = (d: string) =>
  new Date(d.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export const fmtDay = (d: string) =>
  new Date(d.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })

export const fmtRange = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtShort(a)} – ${fmtDate(b)}`)

export const fmtMonth = (m: string) =>
  new Date(m + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

export const shiftMonth = (m: string, by: number) => {
  const [y, mm] = m.split('-').map(Number)
  const d = new Date(y, mm - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** Last, this and next academic year. The year starts in July. */
export const academicYears = (today: string) => {
  const start = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < 7 ? 1 : 0)
  return [start - 1, start, start + 1].map(y => `${y}-${String((y + 1) % 100).padStart(2, '0')}`)
}
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

// The same rules as backend/app/reference.py: ask a week before, submit two days before.
export const ASK_DAYS = 7, SUBMIT_DAYS = 2

/** Every day of the event except Sundays, unless Sundays are all there is. */
export const eventDays = (from: string, to: string) => {
  const days: string[] = []
  for (let t = Date.parse(from + 'T00:00Z'); from && to && t <= Date.parse(to + 'T00:00Z') && days.length <= 121; t += 86_400_000) days.push(new Date(t).toISOString().slice(0, 10))
  const work = days.filter(d => new Date(d + 'T00:00Z').getUTCDay() !== 0)
  return work.length ? work : days
}
