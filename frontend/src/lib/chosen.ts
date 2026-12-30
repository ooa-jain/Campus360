import { useSyncExternalStore } from 'react'
import { useClasses, useMe } from './api'

/** The class a teacher looks at. It is chosen once, and every page then shows that class only. "" is all of them. */
const heard = new Set<() => void>()
const watch = (f: () => void) => { heard.add(f); return () => { heard.delete(f) } }

export function useChosenClass() {
  const { data: me } = useMe()
  const staff = me?.role === 'faculty' || me?.role === 'admin', key = `class:${me?.id}`
  const saved = useSyncExternalStore(watch, () => sessionStorage.getItem(key) ?? '')
  const list = useClasses(staff).data?.classes.filter(c => c.mine)
  const one = list?.find(c => c.id === saved)   // it may have been deleted, or handed to someone else
  return {
    list, one, id: one?.id ?? '',
    choose: (id: string) => { sessionStorage.setItem(key, id); heard.forEach(f => f()) },
    /** Only what belongs to the chosen class. */
    only: <T extends { class_id?: string }>(rows: T[]) => one ? rows.filter(r => r.class_id === one.id) : rows,
  }
}
