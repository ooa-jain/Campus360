import { Upload as Icon } from 'lucide-react'
import { useRef } from 'react'

export function UploadButton({ label, busy, ask, onFile }: { label: string; busy: boolean; ask?: string; onFile: (f: File) => void }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input ref={input} type="file" hidden aria-label={label} accept=".xlsx,.csv" onChange={e => {
        const file = e.target.files?.[0]
        e.target.value = ''   // so the same file can be picked again after a fix
        if (file && (!ask || confirm(ask))) onFile(file)
      }} />
      <button type="button" className="btn sm" disabled={busy} onClick={() => input.current?.click()}><Icon size={15} /> {busy ? 'Reading…' : label}</button>
    </>
  )
}

export const UploadErrors = ({ errors }: { errors: string[] }) => errors.length === 0 ? null : (
  <div className="note r mt-3 max-h-48 overflow-y-auto" role="alert">{errors.map((e, i) => <div key={i}>{e}</div>)}</div>
)
