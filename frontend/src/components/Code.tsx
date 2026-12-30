import { encode } from 'uqr'

/** A QR code drawn as one shape, with the white edge that phone cameras need. */
export function Code({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { ecc: 'M', border: 0 })
  const dots = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : []))).join('')
  return <svg viewBox={`-4 -4 ${size + 8} ${size + 8}`} className="w-full rounded-[22px] bg-[#fff]" shapeRendering="crispEdges" role="img" aria-label={label}><path d={dots} fill="#121212" /></svg>
}
