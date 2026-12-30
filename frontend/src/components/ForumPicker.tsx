import { useMeta, type Forum } from '../lib/api'
import { ForumMark } from './ForumMark'

/** Ticks forums, and asks for the role in each one that is ticked. */
export function ForumPicker({ forums, picked, onChange, teacher }: { forums: Forum[]; picked: Record<string, string>; onChange: (v: Record<string, string>) => void; teacher: string }) {
  const { data: meta } = useMeta()
  return (
    <fieldset className="grid gap-2.5">
      <legend className="sr-only">Forums</legend>
      <datalist id="forum-roles">{meta?.forum_roles.map(r => <option key={r} value={r} />)}</datalist>
      {forums.map(f => {
        const waiting = f.mine?.status === 'requested', on = f.id in picked
        return (
          <div key={f.id} className={`opt flex-wrap items-center! ${waiting ? 'opacity-70' : ''}`}>
            <label className="flex w-full cursor-pointer items-center gap-3">
              <input type="checkbox" className="mt-0!" disabled={waiting} checked={waiting || on} onChange={e => onChange(e.target.checked ? { ...picked, [f.id]: '' } : Object.fromEntries(Object.entries(picked).filter(([k]) => k !== f.id)))} />
              <ForumMark f={f} size={38} />
              <span className="min-w-0"><b>{f.name}</b><br />{waiting ? `Waiting for ${teacher}` : f.tagline || `${f.members} on the team`}</span>
            </label>
            {on && <label className="field w-full pl-7.5"><span>Your role in {f.name}</span><input className="input h-auto! w-full!" list="forum-roles" required maxLength={60} value={picked[f.id]} onChange={e => onChange({ ...picked, [f.id]: e.target.value })} placeholder="e.g. Member, Event Head, President" /></label>}
          </div>
        )
      })}
    </fieldset>
  )
}
export const joinBody = (picked: Record<string, string>, note = '') => ({ forums: Object.entries(picked).map(([forum_id, role]) => ({ forum_id, role: role.trim() || 'Member' })), note })
