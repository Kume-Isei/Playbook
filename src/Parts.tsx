import { initials } from './board.ts'
import type { Tag } from './board.ts'

const ring = 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Z'
const paths = {
  sport: 'M3 21C0 11 11 0 21 3C24 13 13 24 3 21ZM5 12l7 7M12 5l7 7M9 15l6-6M10 12l2 2M12 10l2 2',
  plus: 'M5 12h14M12 5v14',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M3 21l1-5L17 3l4 4L8 20zM14 6l4 4',
  trash: 'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7',
  search: 'M17 10A7 7 0 1 1 3 10A7 7 0 1 1 17 10ZM15 15l6 6',
  calendar: 'M3 5h18v16H3zM7 3v4m10-4v4M3 10h18M7 14h1m4 0h1M7 17h1m4 0h1',
  comment: 'M3 4h18v13H9l-6 4z',
  flag: 'M5 21V4q4-3 8 0t7 0v10q-3 3-7 0t-8 0',
  team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM17 4a4 4 0 0 1 0 7M18 15q4 0 4 5',
  label: 'M3 3h9l10 10-9 9L3 12zM8 8h.1',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2',
  moon: 'M20.6 14A9 9 0 0 1 10 3.4 9 9 0 1 0 20.6 14Z',
  done: ring+'M8 12l3 3 5-6',
  alert: ring+'M12 7v6m0 4v.1',
  review: ring+'M12 6v6h5',
  progress: ring+'M10 8l6 4-6 4z',
  todo: ring,
  check: 'M4 12l5 5L20 6',
  grip: 'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
  down: 'M12 4v16m-6-6 6 6 6-6',
  refresh: 'M21 11a9 9 0 1 0-2 7M21 4v7h-7',
  board: 'M3 4h18v16H3zM9 4v16m6-16v16',
}
export function Icon({name, size = 17}: {name: keyof typeof paths; size?: number}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth={name === 'grip' ? 3 : 1.85} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={paths[name]} strokeDasharray={name === 'todo' ? '4 4' : undefined} />
  </svg>
}

export function Avatar({person}: {person: Tag}) {
  return <span className={'avatar ' + person.color} title={person.name} aria-label={person.name}>{initials(person.name)}</span>
}

export function Faces({people, limit = 3}: {people: Tag[]; limit?: number}) {
  if (!people.length) return null
  return <span className="faces">{people.slice(0, limit).map(p => <Avatar key={p.id} person={p} />)}
    {people.length > limit && <span className="avatar slate" title={people.slice(limit).map(p => p.name).join(', ')}>+{people.length-limit}</span>}
  </span>
}

export function Artwork() {
  return <span className="cover" aria-hidden="true"><span className="court" /><span className="ball"/></span>
}
