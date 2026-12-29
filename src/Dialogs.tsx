import { previousInvites, removeInvite } from './supabase'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode, FormEvent } from 'react'
import type { Board, Column, Note, Tag, Task } from './board.ts'
import { addComment, allColumns, clean, colors, deleteColumn, deleteTask, hasName, priorities, removeMember, saveColumn, saveTask, uid } from './board.ts'
import type { Commit } from './useBoard.ts'
import { Avatar, Icon } from './Parts.tsx'

export type Panel =
  | { type: 'task'; columnId: string; task?: Task }
  | { type: 'column'; column?: Column }
  | { type: 'members' | 'labels' }

type Shared = {
  board: Board
  commit: Commit
  close: () => void
  busy: boolean
  error: string
}

function Modal({ title, close, busy, error, children }: Pick<Shared,'close'|'busy'|'error'> & { title: string; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const node = dialog.current!
    node.showModal()
    return () => node.close()
  }, [])
  return <dialog ref={dialog} aria-labelledby="dialog-title" onCancel={event => {
      event.preventDefault()
      if (!busy) close()
    }}>
    <div className="line modal-head">
      <h2 id="dialog-title">{title}</h2>
      <button className="icon" type="button" aria-label="Close" disabled={busy} onClick={close}><Icon name="close" size={20}/></button>
    </div>
    {error && <div role="alert" className="problem">{error}</div>}
    {children}
  </dialog>
}

export function ColumnDialog({ column, ...p }: Shared & { column?: Column }) {
  const [name, setName] = useState(column?.name ?? '')
  const [issue, setIssue] = useState('')
  const [deleting, setDeleting] = useState(false)
  const number = p.board.tasks.filter(t => t.columnId === column?.id).length

  async function submit(e: FormEvent) {
    e.preventDefault()
    try {
      const remove = deleting && column
      const next = remove ? deleteColumn(p.board, column.id) : saveColumn(p.board, { id: column?.id ?? uid(), name })
      const ok = await p.commit(next, remove ? (number ? 'Column deleted. Tasks moved to To Do.' : 'Column deleted.') : column ? 'Column renamed.' : 'Column added.')
      if (ok) p.close()
    } catch (err) {
      setIssue(err instanceof Error ? err.message : 'Check the name.')
    }
  }
  return <Modal {...p} title={deleting ? 'Delete column?' : column ? 'Edit column' : 'Add column'}>
    <form onSubmit={submit}>
      {deleting ? <p>Delete “{column?.name}”? {number ? 'All '+number+' '+(number === 1 ? 'task' : 'tasks')+' will move to To Do with their comments.' : 'This column is empty.'}</p> :
        <label>Column name<input autoFocus required maxLength={40} value={name} placeholder="Backlog" onChange={e => {setName(e.target.value);setIssue('')}}/></label>}
      {issue && !deleting && <p role="alert" className="problem">{issue}</p>}
      <div className="line actions">
        {column && !deleting && <button type="button" className="danger link" disabled={p.busy} onClick={() => setDeleting(true)}>Delete column</button>}
        <span className="spacer"/>
        <button type="button" disabled={p.busy} onClick={() => deleting ? setDeleting(false) : p.close()}>Cancel</button>
        <button className={deleting ? 'destructive' : 'primary'} disabled={p.busy}>{deleting ? 'Delete column' : column ? 'Save changes' : 'Add column'}</button>
      </div>
    </form>
  </Modal>
}

function NewTag({ kind, items, onAdd, busy }: {
  kind: 'members' | 'labels'; items: Tag[]; onAdd: (tag: Tag) => Promise<boolean>; busy: boolean
}) {
  const [name, setName] = useState('')
  const [warning, setWarning] = useState('')
  const word = kind === 'members' ? 'member' : 'label'
  async function add() {
    const value = clean(name)
    if (!value) return setWarning('Enter a '+word+' name.')
    if (hasName(items, value)) return setWarning('That '+word+' already exists.')
    const tag = { id: uid(), name: value, color: colors[items.length % colors.length] }
    if (await onAdd(tag)) { setName(''); setWarning('') }
  }
  return <div className="new-tag">
    <div className="line">
      <input aria-label={'New '+word+' name'} value={name} maxLength={kind === 'members' ? 32 : 24}
        placeholder={kind === 'members' ? 'Teammate name' : 'New label'} disabled={busy}
        onChange={e => {setName(e.target.value);setWarning('')}}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add() } }}/>
      <button type="button" onClick={add} disabled={busy}>Add {word}</button>
    </div>
    {warning && <p className="problem" role="alert">{warning}</p>}
  </div>
}

export function Directory({ kind, onRemoved, ...p }: Shared & { kind: 'members' | 'labels'; onRemoved: (id: string) => void }) {
  const items = p.board[kind]
  const [invites, setInvites] = useState<string[]>()
  const [target, setTarget] = useState<{ person: Tag; member: boolean }>()
  const [working, setWorking] = useState(false)
  const [issue, setIssue] = useState('')
  const [notice, setNotice] = useState('')
  const busy = working || p.busy

  useEffect(() => {
    if (kind !== 'members') return
    let active = true
    previousInvites().then(ids => { if (active) setInvites(ids) })
      .catch(() => { if (active) setIssue('Could not check previous invites. Reopen Team to retry.') })
    return () => { active = false }
  }, [kind])

  async function confirmRemoval() {
    if (!target || busy) return
    const { person, member } = target
    setWorking(true)
    setIssue('')
    setNotice('')
    try {
      if (invites?.includes(person.id)) {
        await removeInvite(person.id)
        setInvites(ids => ids?.filter(id => id !== person.id))
        setNotice('Invite removed for ' + person.name + '.')
      }
      if (member) {
        if (!await p.commit(removeMember(p.board, person.id), 'Member removed.')) return
        onRemoved(person.id)
        setNotice(person.name + ' removed from the team.')
      }
      setTarget(undefined)
    } catch (err) {
      setIssue(err instanceof Error ? err.message : 'Removal failed. Try again.')
    } finally {
      setWorking(false)
    }
  }

  if (target) return <Modal {...p} busy={busy} error={issue || p.error}
    title={target.member ? 'Remove member?' : 'Remove invite?'}>
    <p>{target.member
      ? 'Remove ' + target.person.name + ' from the team and unassign them from all tasks? Tasks and comments will stay on the board.'
      : 'Remove the old invite for ' + target.person.name + '? Their name and assignments will stay on the board.'}</p>
    {target.member && invites?.includes(target.person.id) && <p>Their old invite will also be removed.</p>}
    <div className="line actions">
      <button disabled={busy} onClick={() => {setTarget(undefined);setIssue('')}}>Cancel</button>
      <button disabled={busy} className="destructive" onClick={confirmRemoval}>{target.member ? 'Remove member' : 'Remove invite'}</button>
    </div>
  </Modal>
  return <Modal {...p} title={kind === 'members' ? 'Team members' : 'Labels'}>
    <p className="subtle">{kind === 'members' ? 'Add a teammate by name, then assign them to tasks.' : 'Create labels to group tasks and filter the board.'}</p>
    <NewTag items={items} busy={p.busy} kind={kind} onAdd={tag =>
      p.commit({ ...p.board, [kind]: [...items, tag] }, tag.name+' added.')}/>
    {issue && <p role="alert" className="problem">{issue}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="roster">
      {items.map(t => <div className="line" key={t.id}>
        {kind === 'members' ? <><Avatar person={t}/><span>{t.name}</span></> : <span className={'tag '+t.color}>{t.name}</span>}
        <span className="spacer"/><span className="subtle small">{p.board.tasks.filter(task => task[kind].includes(t.id)).length} assigned</span>
        {kind === 'members' && <>
          {invites?.includes(t.id) && <button disabled={busy} onClick={() => setTarget({person:t,member:false})}>Remove invite</button>}
          <button className="icon danger" disabled={busy || !invites} aria-label={'Remove ' + t.name + ' from team'}
            title="Remove member" onClick={() => setTarget({person:t,member:true})}><Icon name="trash"/></button>
        </>}
      </div>)}
    </div>
    <div className="line actions"><span className="spacer"/><button className="primary" disabled={p.busy} onClick={p.close}>Done</button></div>
  </Modal>
}

function Conversation({ task, board, busy, commit }: Pick<Shared,'board'|'busy'|'commit'> & {task: Task}) {
  const [text, setText] = useState('')
  const list = useRef<HTMLDivElement>(null)
  const comments = board.comments.filter(c => c.taskId === task.id)
    .sort((a,b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
  useEffect(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight }, [comments.length])
  async function post(e: FormEvent) {
    e.preventDefault()
    if (!text.trim() || busy) return
    const note: Note = { id: uid(), taskId: task.id, body: text, createdAt: new Date().toISOString() }
    if (await commit(addComment(board, note), 'Comment posted.')) setText('')
  }
  return <form onSubmit={post}>
    <div ref={list} aria-live="polite" className="thread">
      {!comments.length && <p className="subtle">No comments yet. What should someone know about this task?</p>}
      {comments.map(c => <article key={c.id}>
        <div className="line"><strong>{c.author || 'You'}</strong><time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString(undefined,{dateStyle:'medium',timeStyle:'short'})}</time></div>
        <p>{c.body}</p>
      </article>)}
    </div>
    <label>Comment<textarea rows={3} value={text} maxLength={1500} required placeholder="Write an update…" onChange={e => setText(e.target.value)}/></label>
    <button className="primary" disabled={busy || !text.trim()}>Post comment</button>
  </form>
}

export function TaskDialog({ task, columnId, ...p }: Shared & { task?: Task; columnId: string }) {
  const [draft, setDraft] = useState<Task>(() => task ?? {
    id: uid(), columnId, title: '', description: '', dueDate: '', priority: 'normal',
    members: [], labels: [], cover: false, createdAt: new Date().toISOString(),
  })
  const [tab, setTab] = useState<'details'|'comments'|'delete'>('details')
  const [adding, setAdding] = useState<'labels'|'members'|null>(null)
  const [tags, setTags] = useState({ members: p.board.members, labels: p.board.labels })
  const [issue, setIssue] = useState('')
  function change(patch: Partial<Task>) {
    setIssue('')
    setDraft(before => ({ ...before, ...patch }))
  }
  async function submit(e: FormEvent) {
    e.preventDefault()
    if (tab !== 'details') return
    if (!draft.title.trim()) return setIssue('Enter a task title.')
    // Save new labels and teammates with the task so Cancel really cancels the edit.
    const next = saveTask({ ...p.board, ...tags }, draft)
    if (await p.commit(next, task ? 'Task saved.' : 'Task created.')) p.close()
  }
  async function remove() {
    if (task && await p.commit(deleteTask(p.board, task.id), 'Task deleted.')) p.close()
  }
  const commentCount = p.board.comments.filter(c => c.taskId === task?.id).length
  return <Modal {...p} title={tab === 'delete' ? 'Delete task?' : tab === 'comments' && task ? task.title : task ? 'Edit task' : 'New task'}>
    {tab === 'delete' ? <>
      <p>Delete “{task?.title}” and its comments? This can’t be undone.</p>
      <div className="actions line">
        <button disabled={p.busy} onClick={() => setTab('details')}>Cancel</button>
        <button disabled={p.busy} className="destructive" onClick={remove}>Delete task</button>
      </div>
    </> : <>
      {task && <div className="switcher">
        <button disabled={p.busy} aria-pressed={tab === 'details'} onClick={() => setTab('details')}>Details</button>
        <button disabled={p.busy} aria-pressed={tab === 'comments'} onClick={() => setTab('comments')}>Comments ({commentCount})</button>
      </div>}
      {task && <div hidden={tab !== 'comments'}><Conversation board={p.board} busy={p.busy} commit={p.commit} task={task}/></div>}
      <form hidden={tab !== 'details'} onSubmit={submit}>
        <label>Title<input autoFocus required maxLength={120} placeholder="What needs to get done?"
          value={draft.title} onChange={e => change({title:e.target.value})}/></label>
        {issue && <div className="problem" role="alert">{issue}</div>}
        <label>Description<textarea rows={2} maxLength={3000} value={draft.description}
          placeholder="Details, notes or links" onChange={e => change({description:e.target.value})}/></label>
        <div className="fields">
          <label>Column<select value={draft.columnId} onChange={e => change({columnId:e.target.value})}>
            {allColumns(p.board).map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
          </select></label>
          <label>Priority<select value={draft.priority} onChange={e => change({priority:e.target.value as Task['priority']})}>
            {priorities.map(v => <option key={v} value={v}>{v[0].toUpperCase()+v.slice(1)}</option>)}
          </select></label>
        </div>
        <div className="fields">
          <label>Due date<input type="date" min="0001-01-01" max="9999-12-31" value={draft.dueDate} onChange={e => change({dueDate:e.target.value})}/></label>
          <label className="checkbox"><input type="checkbox" checked={draft.cover} onChange={e => change({cover:e.target.checked})}/>Sports cover</label>
        </div>
        {(['members','labels'] as const).map(kind => <fieldset key={kind}>
          <legend>{kind === 'members' ? 'Assigned to' : 'Labels'}</legend>
          <div className="line chips">
            {tags[kind].map(tag => {
              const selected = draft[kind].includes(tag.id)
              return <button type="button" key={tag.id} className={'chip '+tag.color} aria-pressed={selected}
                onClick={() => change({[kind]:selected ? draft[kind].filter(id => id !== tag.id) : [...draft[kind],tag.id]})}>
                {selected && <Icon name="check" size={14}/>}{tag.name}
              </button>
            })}
            <button type="button" className="chip" onClick={() => setAdding(adding === kind ? null : kind)}>
              <Icon name={adding === kind ? 'close' : 'plus'} size={14}/>{adding === kind ? 'Cancel' : kind === 'members' ? 'New member' : 'New label'}
            </button>
          </div>
          {adding === kind && <NewTag busy={p.busy} kind={kind} items={tags[kind]} onAdd={async tag => {
            setTags({ ...tags, [kind]: [...tags[kind],tag] })
            change({ [kind]: [...draft[kind],tag.id] })
            setAdding(null)
            return true
          }}/>}
        </fieldset>)}
        <div className="line actions">
          {task && <button type="button" className="danger icon" aria-label="Delete task" disabled={p.busy} onClick={() => setTab('delete')}><Icon name="trash"/></button>}
          <span className="spacer"/>
          <button type="button" disabled={p.busy} onClick={p.close}>Cancel</button>
          <button className="primary" disabled={p.busy}>{task ? 'Save changes' : 'Create task'}</button>
        </div>
      </form>
    </>}
  </Modal>
}
