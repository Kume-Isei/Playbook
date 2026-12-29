import { useRef } from 'react'
import type { PointerEvent as ReactPointer } from 'react'
import { allColumns, displayDate, urgency } from './board.ts'
import type { Board, Column, Task } from './board.ts'
import { Artwork, Faces, Icon } from './Parts.tsx'

type Props = {
  board: Board
  tasks: Task[]
  busy: boolean
  open: (columnId: string, task?: Task) => void
  editColumn: (column: Column) => void
  move: (task: Task, columnId: string) => void
}

function TaskCard({ board, task, open, move, busy }: Omit<Props, 'tasks' | 'editColumn'> & { task: Task }) {
  const preventClick = useRef(false)
  const people = board.members.filter(m => task.members.includes(m.id))
  const labels = board.labels.filter(l => task.labels.includes(l.id))
  const comments = board.comments.filter(c => c.taskId === task.id).length
  const done = task.columnId === 'done'
  const due = urgency(task)

  function start(e: ReactPointer<HTMLButtonElement>) {
    if (!e.isPrimary || e.button !== 0 || busy) return
    const card = e.currentTarget
    const handle = (e.target as HTMLElement).closest('.handle')
    // On a phone the grip moves the card. Swiping the rest still scrolls the board.
    if (e.pointerType === 'touch' && !handle) return
    const row = card.closest<HTMLElement>('.lanes')
    if (!row) return
    const rect = card.getBoundingClientRect()
    const x = e.clientX, y = e.clientY, id = e.pointerId
    let pointer = e.nativeEvent
    let copy: HTMLElement | undefined
    let target: HTMLElement | null = null
    let frame = 0
    card.setPointerCapture(id)
    function aim() {
      if (!copy) return
      const dx = pointer.clientX - x, dy = pointer.clientY - y
      copy.style.transform = 'translate3d('+dx+'px,'+dy+'px,0) rotate(2deg)'
      const hit = document.elementFromPoint(pointer.clientX, pointer.clientY)?.closest<HTMLElement>('[data-lane]')
      const lane = hit && hit.dataset.lane !== task.columnId ? hit : null
      if (lane !== target) {
        target?.classList.remove('target')
        target = lane
        target?.classList.add('target')
      }
    }
    function scroll() {
      if (!row || !copy) return
      const bounds = row.getBoundingClientRect()
      if (pointer.clientX > bounds.right - 35) row.scrollLeft += 12
      else if (pointer.clientX < bounds.left + 35) row.scrollLeft -= 12
      if (pointer.clientY < 50) window.scrollBy(0, -10)
      else if (pointer.clientY > window.innerHeight - 50) window.scrollBy(0, 10)
      aim()
      frame = requestAnimationFrame(scroll)
    }
    function drag(event: PointerEvent) {
      if (event.pointerId !== id) return
      pointer = event
      if (!copy && Math.hypot(event.clientX-x,event.clientY-y) < 6) return
      if (!copy) {
        copy = card.cloneNode(true) as HTMLElement
        copy.inert = true
        copy.setAttribute('aria-hidden', 'true')
        copy.classList.add('ghost')
        Object.assign(copy.style, { width: rect.width+'px', top: rect.top+'px', left: rect.left+'px' })
        document.body.append(copy)
        card.classList.add('moving')
        scroll()
      }
      aim()
    }
    function end(event?: PointerEvent) {
      if (event && event.pointerId !== id) return
      if (event?.type === 'pointerup') { pointer = event; aim() }
      const destination = target?.dataset.lane
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', drag)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.removeEventListener('blur', cancel)
      window.removeEventListener('keydown', escape)
      card.removeEventListener('lostpointercapture', end)
      target?.classList.remove('target')
      if (card.hasPointerCapture(id)) card.releasePointerCapture(id)
      if (!copy) return
      preventClick.current = true
      window.setTimeout(() => { preventClick.current = false }, 150)
      copy.remove()
      card.classList.remove('moving')
      if (event?.type === 'pointerup' && destination) move(task, destination)
    }
    function cancel() { end() }
    function escape(ev: KeyboardEvent) { if (ev.key === 'Escape') cancel() }
    window.addEventListener('pointermove', drag)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    window.addEventListener('blur', cancel)
    window.addEventListener('keydown', escape)
    card.addEventListener('lostpointercapture', end)
  }

  return <button className={'task' + (done ? ' completed' : '')} onPointerDown={start} disabled={busy}
    onClick={e => { if (!preventClick.current || e.detail === 0) open(task.columnId, task) }}>
    {task.cover && <Artwork />}
    <span className="line tags">
      {labels.map(l => <span className={'tag '+l.color} key={l.id}>{l.name}</span>)}
      {!labels.length && <span className="subtle small">Task</span>}
      <span className="handle" title="Drag to another column"><Icon name="grip" /></span>
    </span>
    <strong className="task-title">{task.title}</strong>
    {!done && task.priority !== 'normal' &&
      <span className={'line priority '+task.priority}><Icon name={task.priority === 'high' ? 'flag' : 'down'} size={13}/>{task.priority === 'high' ? 'High' : 'Low'} priority</span>}
    <span className="line foot">
      <span className={'line date '+due}>
        <Icon name={done ? 'check' : due === 'overdue' ? 'alert' : 'calendar'} size={14}/>
        {done ? 'Complete' : (due === 'overdue' ? 'Overdue · ' : '')+displayDate(task.dueDate)}
      </span>
      {!!comments && <span className="line" aria-label={comments+' comments'}><Icon name="comment" size={14}/>{comments}</span>}
      <Faces people={people} limit={2}/>
    </span>
  </button>
}

export function BoardView(props: Props) {
  const { board, tasks, busy, open, editColumn } = props
  return <div className="lanes" aria-label="Board columns">
    {allColumns(board).map((column,i) => {
      const items = tasks.filter(t => t.columnId === column.id)
      const symbol = (['todo','progress','review','done'] as const)[i] || 'board'
      return <section key={column.id} data-lane={column.id} className="lane" aria-label={column.name}>
        <div className="line lane-head">
          <span className={'symbol '+symbol}><Icon name={symbol} size={17}/></span>
          <h2>{column.name}</h2><span className="count">{items.length}</span>
          <span className="spacer"/>
          {i >= 4 && <button className="icon" disabled={busy} aria-label={'Edit '+column.name} onClick={() => editColumn(column)}><Icon name="edit" size={15}/></button>}
          <button className="icon" disabled={busy} aria-label={'Add task to '+column.name} onClick={() => open(column.id)}><Icon name="plus" size={18}/></button>
        </div>
        {items.map(task => <TaskCard key={task.id} board={board} task={task} busy={busy} open={open} move={props.move} />)}
        {!items.length && <button className="drop-hint" disabled={busy} onClick={() => open(column.id)}>
          <Icon name="plus" size={15}/>Add a task or drop one here
        </button>}
      </section>
    })}
  </div>
}
