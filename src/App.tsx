import { useLayoutEffect, useState } from 'react'
import { emptyFilters, matches, moveTask, priorities, urgency } from './board'
import { BoardView } from './BoardView'
import { ColumnDialog, Directory, TaskDialog, type Panel } from './Dialogs'
import { Faces, Icon } from './Parts'
import { useBoard } from './useBoard'
import { cloud } from './supabase'
import { sampleBoard } from './sample'
import './App.css'

export default function App() {
  const { board, busy, message, error, commit, retry, reload, clearError } = useBoard()
  const [panel, show] = useState<Panel | null>(null)
  const [filters, filter] = useState(emptyFilters)
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem('playbook.theme.v2')
      if (saved === 'dark' || saved === 'light') return saved
    } catch { /* Use the default theme when storage is blocked. */ }
    return 'sport'
  })
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem('playbook.theme.v2', theme) }
    catch { /* The theme still works for this visit. */ }
  }, [theme])

  const problem = error && <div className="line problem" role="alert">{error}
    <button onClick={retry}>Retry</button>
    {board && <button onClick={reload}>Reload board</button>}
  </div>
  if (!board) return <main>{problem || <p role="status">Loading Playbook…</p>}</main>

  // Keep the totals tied to the entire board when a search hides cards.
  const total = board.tasks.length
  const completed = board.tasks.filter(t => t.columnId === 'done').length
  const overdue = board.tasks.filter(t => urgency(t) === 'overdue').length
  const visible = board.tasks.filter(t => matches(t, filters))
  const shared = { board, busy, error, commit, close: () => { show(null); clearError() } }
  const pristine = !total && !board.members.length && !board.labels.length && !board.columns.length

  return <main>
    <header className="line">
      <img width="34" src="/playbook.svg" alt=""/><strong>Playbook</strong>
      <span className="subtle small">{cloud ? 'Guest board' : 'Local preview'}</span>
      <span className="spacer"/>
      <div className="themes" role="group" aria-label="Theme">
        {(['sport', 'light', 'dark'] as const).map(mode =>
          <button key={mode} aria-pressed={theme === mode} onClick={() => setTheme(mode)}>
            <Icon name={mode === 'light' ? 'sun' : mode === 'dark' ? 'moon' : 'sport'} size={15}/>
            {mode === 'light' ? 'Light' : mode === 'dark' ? 'Dark' : 'Sport'}
          </button>)}
      </div>
    </header>
    <div className="sheet">
      <div className="line hero">
        <div className="sprint"><h1>Game day sprint</h1>
          <div className="line stats"><progress max={total || 1} value={completed} aria-label="Completion"/>
            <span>{completed} of {total} complete</span> {overdue > 0 && <span className="overdue"><Icon name="alert" size={14}/>{overdue} overdue</span>}
          </div>
        </div>
        <span className="spacer"/>
        <button disabled={busy} onClick={() => show({type:'members'})}><Faces people={board.members}/><Icon name="team"/>Team</button>
        <button disabled={busy} onClick={() => show({type:'labels'})}><Icon name="label"/>Labels</button>
        <button disabled={busy} className="primary" onClick={() => show({type:'task', columnId:'todo'})}><Icon name="plus"/>New task</button>
      </div>
      <div className="line tools">
        <label className="line search"><Icon name="search"/><input type="search" aria-label="Search titles" placeholder="Search tasks…" value={filters.search} onChange={e => filter({...filters,search:e.target.value})}/></label>
        <select aria-label="Filter priority" value={filters.priority} onChange={e => filter({...filters,priority:e.target.value})}>
          <option value="">All priorities</option>{priorities.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        {(['member','label'] as const).map(k => <select key={k} aria-label={'Filter '+k} value={filters[k]} onChange={e => filter({...filters,[k]:e.target.value})}>
          <option value="">{k === 'member' ? 'All assignees' : 'All labels'}</option>
          {board[k === 'member' ? 'members' : 'labels'].map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>)}
        {Object.values(filters).some(Boolean) && <button onClick={() => filter(emptyFilters)}>Clear filters</button>}
        <span className="spacer"/>
        <button disabled={busy} onClick={() => show({type:'column'})}><Icon name="plus"/>Add column</button>
      </div>
      {!panel && problem}
      {!!total && !visible.length && <p>No matching tasks. Try clearing the filters.</p>}
      <BoardView board={board} tasks={visible} busy={busy}
        open={(columnId, task) => show({type:'task', columnId, task})}
        editColumn={column => show({type:'column', column})}
        move={(task, id) => void commit(moveTask(board, task.id, id), 'Task moved.')}/>
      <footer className="line subtle">
        {cloud && <button disabled={busy} onClick={reload}><Icon name="refresh"/>Refresh board</button>}
        {pristine ? <>Start with a new task or <button disabled={busy} onClick={() => commit(sampleBoard(board), 'Sample loaded.')}>Try sample tasks</button></> :
          'Drag cards between columns or open a task to change its column.'}
        <span className="spacer"/><span role="status">{busy ? 'Saving…' : message || (cloud ? 'Supabase' : 'Saved in this browser')}</span>
      </footer>
    </div>
    {panel?.type === 'task' && <TaskDialog {...shared} {...panel}/>}
    {panel?.type === 'column' && <ColumnDialog {...shared} column={panel.column}/>}
    {(panel?.type === 'members' || panel?.type === 'labels') && <Directory {...shared} kind={panel.type} onRemoved={id => { if (filters.member === id) filter({ ...filters, member: '' }) }}/>}
  </main>
}

