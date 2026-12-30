import { CircleCheck } from 'lucide-react'
import { useState } from 'react'
import { useAct, useForums, type User } from '../lib/api'
import { Field, Loading, Modal } from './common'
import { ForumPicker, joinBody } from './ForumPicker'

/** "Which forums are you in?" The student ticks them and the class teacher confirms. */
export function AskForums({ me, onClose }: { me: User; onClose: () => void }) {
  const forums = useForums()
  const act = useAct<{ asked: string[]; teacher: string }>()
  const [picked, setPicked] = useState<Record<string, string>>({})
  const [note, setNote] = useState('')
  const teacher = me.class_teacher_name || 'the academic office'
  const mine = forums.data?.filter(f => f.mine?.status === 'active') ?? []
  const rest = forums.data?.filter(f => f.login && f.mine?.status !== 'active') ?? []   // a forum without a login has nobody to answer
  return (
    <Modal title="Which forums are you in?" onClose={onClose}>
      {!forums.data ? <Loading /> : (
        <form className="grid gap-4" onSubmit={e => {
          e.preventDefault()
          act.mutate({ path: '/forums/join', body: joinBody(picked, note), done: `Sent to ${teacher} to confirm` }, { onSuccess: onClose })
        }}>
          {mine.length > 0 && (
            <div className="note g grid gap-1.5">
              {mine.map(f => <p key={f.id} className="flex items-start gap-2"><CircleCheck size={18} className="mt-0.5 flex-none text-green" aria-hidden /><span>You are in <b>{f.name}</b> as {f.mine!.role}.</span></p>)}
            </div>
          )}
          {rest.length > 0 && <p className="text-sm">{mine.length ? 'In any other forum? Tick it' : 'Tick the BBA forums you belong to'}, and {teacher} will confirm it.</p>}
          <ForumPicker forums={rest} picked={picked} onChange={setPicked} teacher={teacher} />
          {!rest.length && !mine.length && <p className="note">No forums have been added yet. You can come back to this under Forums.</p>}
          {Object.keys(picked).length > 0 && <Field label="Anything your teacher should know (optional)"><input className="input" maxLength={400} value={note} onChange={e => setNote(e.target.value)} placeholder="e.g. I joined in August" /></Field>}
          <div className="flex flex-wrap gap-2.5">
            {rest.length > 0 && <button className="btn" disabled={!Object.keys(picked).length || act.isPending}>Send to {teacher}</button>}
          </div>
        </form>
      )}
    </Modal>
  )
}
