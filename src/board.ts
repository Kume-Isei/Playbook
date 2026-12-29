export type Column = { id: string; name: string }
export type Tag = { id: string; name: string; color: string }
export type Priority = 'low' | 'normal' | 'high'
export type Task = {
  id: string
  title: string
  description: string
  columnId: string
  priority: Priority
  dueDate: string
  members: string[]
  labels: string[]
  createdAt: string
  cover: boolean
}
export type Note = { author?: string; id: string; taskId: string; body: string; createdAt: string }
export type Board = {
  revision: string | null
  columns: Column[]
  members: Tag[]
  labels: Tag[]
  tasks: Task[]
  comments: Note[]
}

export const defaultColumns: Column[] = [
  { id: 'todo', name: 'To Do' },
  { id: 'in_progress', name: 'In Progress' },
  { id: 'in_review', name: 'In Review' },
  { id: 'done', name: 'Done' },
]
export const colors = ['violet', 'blue', 'teal', 'gold', 'pink', 'slate']
export const priorities: Priority[] = ['high', 'normal', 'low']
export const emptyFilters = { search: '', priority: '', member: '', label: '' }
export type Filters = typeof emptyFilters
export const uid = () => crypto.randomUUID()
export const emptyBoard = (): Board => ({
  revision: null, columns: [], tasks: [], members: [], labels: [], comments: [],
})

// Only custom columns belong to the editable board data.
export const allColumns = (board: Board) => [...defaultColumns, ...board.columns]
export const clean = (name: string) => name.trim().replace(/\s+/g, ' ')
const nameKey = (name: string) => clean(name).toLowerCase()
export const hasName = (items: Column[], name: string, except?: string) =>
  items.some(item => item.id !== except && nameKey(item.name) === nameKey(name))

export function saveColumn(board: Board, column: Column): Board {
  const name = clean(column.name)
  if (!name || name.length > 40) throw Error('Enter a column name with 1 to 40 characters.')
  if (defaultColumns.some(c => c.id === column.id)) throw Error('This is a default column.')
  if (hasName(allColumns(board), name, column.id)) throw Error('A column with that name already exists.')
  const item = { id: column.id, name }
  const columns = board.columns.some(c => c.id === item.id)
    ? board.columns.map(c => c.id === item.id ? item : c)
    : [...board.columns, item]
  return { ...board, columns }
}

export function deleteColumn(board: Board, id: string): Board {
  if (!board.columns.some(c => c.id === id)) throw Error('Only custom columns can be deleted.')
  // Keep the task IDs so the comments still belong to the same cards.
  return {
    ...board,
    columns: board.columns.filter(c => c.id !== id),
    tasks: board.tasks.map(t => t.columnId === id ? { ...t, columnId: 'todo' } : t),
  }
}

export function saveTask(board: Board, task: Task): Board {
  const title = task.title.trim()
  if (!title || title.length > 120) throw Error('Enter a task title with 1 to 120 characters.')
  if (task.description.trim().length > 3000) throw Error('Keep the description within 3,000 characters.')
  if (task.dueDate !== '' && !validDate(task.dueDate)) throw Error('Choose a valid due date.')
  if (!allColumns(board).some(c => c.id === task.columnId)) throw Error('Choose a column on this board.')
  const next = { ...task, title, description: task.description.trim() }
  const tasks = board.tasks.some(t => t.id === next.id)
    ? board.tasks.map(t => t.id === next.id ? next : t)
    : [next, ...board.tasks]
  return { ...board, tasks }
}

export function moveTask(board: Board, id: string, columnId: string): Board {
  const task = board.tasks.find(t => t.id === id)
  if (!task || task.columnId === columnId) return board
  return saveTask(board, { ...task, columnId })
}

export function removeMember(board: Board, id: string): Board {
  return {
    ...board,
    members: board.members.filter(member => member.id !== id),
    tasks: board.tasks.map(task => task.members.includes(id)
      ? { ...task, members: task.members.filter(memberId => memberId !== id) }
      : task),
  }
}

export function deleteTask(board: Board, id: string): Board {
  return {
    ...board,
    tasks: board.tasks.filter(t => t.id !== id),
    comments: board.comments.filter(c => c.taskId !== id),
  }
}

export function addComment(board: Board, note: Note): Board {
  if (!board.tasks.some(t => t.id === note.taskId)) throw Error('This task no longer exists.')
  const body = note.body.trim()
  if (!body || body.length > 1500) throw Error('Write a comment with 1 to 1,500 characters.')
  return { ...board, comments: [...board.comments, { ...note, body }] }
}

export function matches(task: Task, filters: Filters) {
  return task.title.toLowerCase().includes(filters.search.trim().toLowerCase()) &&
    (!filters.priority || task.priority === filters.priority) &&
    (!filters.member || task.members.includes(filters.member)) &&
    (!filters.label || task.labels.includes(filters.label))
}

// A day on the local calendar can be 23 or 25 hours at a daylight saving change.
export function day(offset = 0, from = new Date()) {
  const d = new Date(from)
  d.setDate(d.getDate() + offset)
  return [
    String(d.getFullYear()).padStart(4, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
}

function validDate(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  // Date parsing can silently roll February 30 into March.
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function urgency(t: Task, now = new Date()) {
  if (t.columnId === 'done' || !t.dueDate) return ''
  if (t.dueDate < day(0, now)) return 'overdue'
  if (t.dueDate <= day(1, now)) return 'soon'
  return ''
}

export function displayDate(date: string) {
  if (!date) return 'No date'
  const now = new Date()
  if (date === day(0, now)) return 'Today'
  if (date === day(1, now)) return 'Tomorrow'
  if (date === day(-1, now)) return 'Yesterday'
  return new Date(date).toLocaleDateString('en-US', {
    timeZone: 'UTC', month: 'short', day: 'numeric',
    year: Number(date.slice(0, 4)) === now.getFullYear() ? undefined : 'numeric',
  })
}

export function initials(name: string) {
  return name.split(/\s+/).slice(0, 2).map(s => s[0]).join('').toUpperCase()
}

function nonblank(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

function validTimestamp(value: string) {
  return typeof value === 'string' && value[10] === 'T' &&
    validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value))
}

function uniqueIds(items: { id: string }[]) {
  return Array.isArray(items) && items.every(item => nonblank(item?.id)) &&
    new Set(items.map(item => item.id)).size === items.length
}

function validNames(items: Column[], limit: number) {
  return uniqueIds(items) && items.every(item => nonblank(item.name) && item.name.length <= limit) &&
    new Set(items.map(item => nameKey(item.name))).size === items.length
}

function validReferences(ids: string[], known: Set<string>) {
  return Array.isArray(ids) && ids.every(id => known.has(id)) && new Set(ids).size === ids.length
}

// Reject a damaged snapshot before rendering or writing a partial board over it.
export function isBoard(value: unknown): value is Board {
  if (!value || typeof value !== 'object') return false
  const b = value as Board
  if (b.revision !== null && !nonblank(b.revision)) return false
  if (!Array.isArray(b.columns) || !validNames(allColumns(b), 40)) return false
  if (!validNames(b.members, 32) || !validNames(b.labels, 24)) return false
  if (![...b.members, ...b.labels].every(tag => colors.includes(tag.color))) return false
  if (!uniqueIds(b.tasks) || !uniqueIds(b.comments)) return false

  const columns = new Set(allColumns(b).map(c => c.id))
  const members = new Set(b.members.map(m => m.id))
  const labels = new Set(b.labels.map(l => l.id))
  const tasks = new Set(b.tasks.map(t => t.id))

  return b.tasks.every(t =>
    nonblank(t.title) && t.title.length <= 120 &&
    typeof t.description === 'string' && t.description.length <= 3000 &&
    typeof t.cover === 'boolean' && priorities.includes(t.priority) &&
    columns.has(t.columnId) && validTimestamp(t.createdAt) &&
    (t.dueDate === '' || validDate(t.dueDate)) &&
    validReferences(t.members, members) && validReferences(t.labels, labels)
  ) && b.comments.every(c =>
    tasks.has(c.taskId) && nonblank(c.body) && c.body.length <= 1500 && validTimestamp(c.createdAt)
  )
}
