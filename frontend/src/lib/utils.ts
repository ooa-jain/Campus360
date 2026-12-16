export const fmtDate = (d: string) =>
  new Date(d.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

export const fmtShort = (d: string) =>
  new Date(d.slice(0, 10) + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })

export const fmtRange = (a: string, b: string) => (a === b ? fmtDate(a) : `${fmtShort(a)} – ${fmtDate(b)}`)

export const fmtMonth = (m: string) =>
  new Date(m + '-01T00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })

export const shiftMonth = (m: string, by: number) => {
  const [y, mm] = m.split('-').map(Number)
  const d = new Date(y, mm - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
