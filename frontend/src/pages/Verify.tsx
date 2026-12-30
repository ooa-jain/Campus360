import { useQuery } from '@tanstack/react-query'
import { BadgeCheck, FlaskConical } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Field, Head, Loading } from '../components/common'
import { LetterBody } from '../components/Letter'
import { api, type LetterData } from '../lib/api'

export default function Verify() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const [value, setValue] = useState(code)
  const found = useQuery({ queryKey: ['verify', code], queryFn: () => api<LetterData>(`/verify/${encodeURIComponent(code)}`), enabled: !!code })
  return (
    <section className="pt-9 pb-16"><div className="wrap max-w-[860px]!">
      <Head kicker="For employers and institutions" title="Verify a letter" sub="Type the code printed at the bottom of a letter or an event certificate." />
      <form className="mt-6 flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (value.trim()) navigate(`/verify/${encodeURIComponent(value.trim())}`) }}>
        <div className="min-w-60 flex-1"><Field label="Letter code"><input className="input bg-surface! uppercase" required value={value} onChange={e => setValue(e.target.value)} /></Field></div>
        <button className="btn">Check</button>
      </form>
      <div className="mt-7" aria-live="polite">
        {code && found.isPending && <Loading />}
        {found.isError && <p className="note r">{found.error.message}</p>}
        {found.data && (
          <>
            <p className={`note mb-4 flex items-center gap-2 font-semibold ${found.data.sample ? '' : 'g'}`}>
              {found.data.sample ? <><FlaskConical size={19} /> This code matches a sample {found.data.event ? 'certificate' : 'letter'} made in demo mode. It is not a real award.</> : <><BadgeCheck size={19} /> This {found.data.event ? 'certificate' : 'letter'} is genuine.</>}
            </p>
            <div className="rounded-2xl bg-surface"><LetterBody letter={found.data} /></div>
          </>
        )}
      </div>
    </div></section>
  )
}
