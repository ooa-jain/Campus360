import { Star } from 'lucide-react'
import type { FormField } from '../lib/forms'

const types: Partial<Record<FormField['kind'], object>> = {
  email: { type: 'email', autoComplete: 'email', maxLength: 160 }, phone: { type: 'tel', autoComplete: 'tel', maxLength: 20 }, number: { inputMode: 'decimal', maxLength: 20 }, date: { type: 'date' }, short: { maxLength: 300 },
}

/** One field of a form, the way whoever fills it in sees it. Without `onChange` it is only a picture of itself, for the builder. */
export function FormInput({ f, value, onChange }: { f: FormField; value: string | string[]; onChange?: (v: string | string[]) => void }) {
  const set = onChange ?? (() => {}), still = !onChange, group = ['choice', 'many', 'rating'].includes(f.kind)
  const name = <><span className="font-semibold break-words">{f.label || 'No label yet'}{f.required && <span className="text-late" aria-hidden> *</span>}</span>{f.help && <span className="mt-0.5 block text-[13px] font-normal text-muted">{f.help}</span>}</>
  if (group) {
    const picked = Array.isArray(value) ? value : [value]
    const options = f.kind === 'rating' ? ['1', '2', '3', '4', '5'] : f.options
    const type = f.kind === 'many' ? 'checkbox' : 'radio'
    return (
      <fieldset disabled={still} className="min-w-0">
        <legend className="mb-2 text-[15px]">{name}</legend>
        <div className={f.kind === 'rating' ? 'flex gap-1.5' : 'grid gap-2'}>
          {options.map((o, i) => {
            const input = <input type={type} name={f.id} className={f.kind === 'rating' ? 'peer sr-only' : ''} checked={picked.includes(o)} required={f.required && type === 'radio' && !still} onChange={e => set(type === 'radio' ? o : e.target.checked ? [...picked.filter(Boolean), o] : picked.filter(p => p !== o))} />
            return f.kind === 'rating'
              ? <label key={o} className="cursor-pointer rounded-lg p-0.5 focus-within:outline-3 focus-within:outline-link">{input}<Star size={34} aria-hidden className={Number(picked[0] || 0) >= Number(o) ? 'fill-[#f5bd1f] text-[#d49f0c]' : 'text-muted'} /><span className="sr-only">{o} of 5</span></label>
              : <label key={i} className="opt py-2.5! items-center!">{input}<span className="mt-0! break-words">{o}</span></label>
          })}
        </div>
      </fieldset>
    )
  }
  const shared = { className: 'input', required: f.required && !still, placeholder: f.placeholder, value: value as string, readOnly: still, tabIndex: still ? -1 : undefined, onChange: (e: { target: { value: string } }) => set(e.target.value) }
  return (
    <label className="block text-[15px]"><span className="mb-2 block">{name}</span>
      {f.kind === 'long' ? <textarea {...shared} rows={4} maxLength={4000} /> : <input {...shared} {...types[f.kind]} />}
    </label>
  )
}
