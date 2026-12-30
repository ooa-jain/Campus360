import { useQuery } from '@tanstack/react-query'
import { CalendarDays, CircleCheck, MapPin } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { Loading } from '../components/common'
import { FormInput } from '../components/FormInput'
import { Big } from '../components/Motion'
import { ThemeToggle } from '../components/ThemeToggle'
import { api } from '../lib/api'
import { tone } from '../lib/campus'
import type { Answers, OpenForm as Shared } from '../lib/forms'

const opened = (code: string) => { try { const k = `form:${code}`, was = sessionStorage.getItem(k); sessionStorage.setItem(k, '1'); return !was } catch { return true } }

/** What the link of a form opens: the form and nothing else. There is no menu and no way from here into the portal. */
export default function OpenForm() {
  const { code = '' } = useParams()
  const first = useRef<boolean | null>(null)
  if (first.current === null) first.current = opened(code)
  const form = useQuery({ queryKey: ['open-form', code], queryFn: () => { const f = first.current; first.current = false; return api<Shared>(`/public/forms/${code}${f ? '?first=true' : ''}`) }, retry: false, staleTime: Infinity, refetchOnWindowFocus: false })
  const [answers, setAnswers] = useState<Answers>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [thanks, setThanks] = useState<string | null>(null)
  const title = form.data?.title
  useEffect(() => {
    const was = document.title, tag = Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' })
    document.head.append(tag)
    if (title) document.title = title
    return () => { document.title = was; tag.remove() }
  }, [title])

  const page = (children: ReactNode) => (
    <main className="min-h-dvh px-4 py-5 sm:py-10">
      <div className="mx-auto max-w-2xl"><div className="mb-3 flex justify-end"><ThemeToggle /></div>{children}<p className="mt-6 text-center text-[13px] text-muted">Never type a password into a form.</p></div>
    </main>
  )
  if (form.isError) return page(<div className="card"><h3>This form cannot be opened</h3><p className="mt-2">{form.error.message}</p></div>)
  if (!form.data) return <Loading />
  const f = form.data
  const send = async () => {
    const empty = f.fields.find(x => x.kind === 'many' && x.required && !answers[x.id]?.length)
    if (empty) return setError(`${empty.label}: pick at least one.`)
    setBusy(true)
    setError('')
    try {
      setThanks((await api<{ thanks: string }>(`/public/forms/${code}`, 'POST', { answers })).thanks || 'Thank you. We have your answer.')
      window.scrollTo({ top: 0 })
    } catch (e) { setError((e as Error).message) }
    setBusy(false)
  }
  return page(
    <article className="card overflow-hidden p-0!">
      <header className="px-6 pt-8 pb-7 sm:px-9" style={tone(f.color)}>
        <p className="mb-3 text-sm font-semibold">{f.by}</p>
        <Big text={f.title} max="44px" />
        {f.event && <ul className="mt-4 grid gap-1.5 text-sm font-semibold"><li className="flex gap-2"><CalendarDays size={18} className="flex-none" aria-hidden />{f.event.title !== f.title && `${f.event.title} · `}{f.event.when}</li><li className="flex gap-2"><MapPin size={18} className="flex-none" aria-hidden />{f.event.venue}</li></ul>}
      </header>
      <div className="px-6 py-7 sm:px-9">
        {thanks !== null
          ? <div role="status" className="grid justify-items-center gap-3 py-8 text-center"><CircleCheck size={54} className="text-good" aria-hidden /><h3 className="text-2xl!">Sent</h3><p className="whitespace-pre-line">{thanks}</p></div>
          : f.shut ? <p className="note">{f.shut}</p> : (
            <form className="grid gap-6" onSubmit={e => { e.preventDefault(); send() }}>
              {f.about && <p className="break-words whitespace-pre-line">{f.about}</p>}
              {f.fields.map(x => <FormInput key={x.id} f={x} value={answers[x.id] ?? (x.kind === 'many' ? [] : '')} onChange={v => setAnswers({ ...answers, [x.id]: v })} />)}
              {error && <p className="note r" role="alert">{error}</p>}
              <button className="btn justify-self-start px-8!" disabled={busy}>{busy ? 'Sending…' : 'Send'}</button>
              <p className="text-[13px] text-muted">Your answers go to {f.by} and the academic office.{f.fields.some(x => x.required) && ' A star means it must be answered.'}</p>
            </form>
          )}
      </div>
    </article>,
  )
}
