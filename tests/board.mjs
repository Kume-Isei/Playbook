import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addComment, day, defaultColumns, deleteColumn, deleteTask, displayDate,
  emptyBoard, emptyFilters, isBoard, matches, moveTask, saveColumn, saveTask, urgency,
} from '../src/board.ts'

const createdAt = '2026-12-31T23:45:00.000Z'
const task = {
  id: 'first', title: 'Set the score', description: '', columnId: 'todo',
  priority: 'high', members: ['sam'], labels: ['bug'], dueDate: '', cover: false, createdAt,
}
const note = { id: 'note', body: 'Score updated', taskId: task.id, createdAt }
const board = {
  ...emptyBoard(),
  members: [{ id: 'sam', name: 'Sam', color: 'blue' }],
  labels: [{ id: 'bug', name: 'Bug', color: 'gold' }],
  tasks: [task, { ...task, id: 'second', columnId: 'in_review' }],
  comments: [note],
}

test('column names ignore case and extra spaces, and default columns stay protected', () => {
  for (const name of [' ', ' to   DO ', 'IN Review', 'x'.repeat(41)]) {
    assert.throws(() => saveColumn(board, { name, id: 'x' }))
  }
  for (const column of defaultColumns) {
    assert.throws(() => deleteColumn(board, column.id))
    assert.throws(() => saveColumn(board, { ...column, name: 'Other' }))
  }
  const added = saveColumn(board, { id: 'x', name: ' On  hold ' })
  assert.equal(added.columns[0].name, 'On hold')
  assert.throws(() => saveColumn(added, { id: 'y', name: 'on HOLD' }))
  const renamed = saveColumn(added, { id: 'x', name: 'Next' })
  assert.deepEqual(renamed.columns, [{ id: 'x', name: 'Next' }])
})

test('deleting a custom column restores its cards to To Do and keeps every comment', () => {
  const extra = saveColumn(board, { name: 'Later', id: 'x' })
  const moved = moveTask(extra, task.id, 'x')
  assert.equal(moved.tasks[0].columnId, 'x')
  assert.ok(isBoard(moved))
  assert.deepEqual(deleteColumn(moved, 'x'), board)
  assert.equal(extra.tasks[0].columnId, 'todo')
})

test('edits preserve task IDs, reject blank titles and require a real destination', () => {
  const edited = saveTask(board, { ...task, title: ' New title ' })
  assert.equal(edited.tasks.length, board.tasks.length)
  assert.equal(edited.tasks[0].title, 'New title')
  assert.equal(edited.tasks[0].id, task.id)
  assert.equal(moveTask(board, task.id, task.columnId), board)
  assert.throws(() => moveTask(board, task.id, 'missing'))
  assert.throws(() => saveTask(board, { ...task, title: '  ' }))
  assert.throws(() => saveTask(board, { ...task, description: 'x'.repeat(3001) }))
})

test('comments stay attached to their own task after another task is deleted', () => {
  const next = addComment(board, { ...note, id: 'new', taskId: 'second', body: ' hello ' })
  const remaining = deleteTask(next, task.id)
  assert.deepEqual(remaining.comments, [{ ...note, id: 'new', taskId: 'second', body: 'hello' }])
  assert.ok(isBoard(remaining))
  assert.throws(() => addComment(remaining, note))
  assert.throws(() => addComment(board, { ...note, body: ' ' }))
  assert.throws(() => addComment(board, { ...note, body: 'x'.repeat(1501) }))
})

test('a title fragment and all selected filters must match together', () => {
  const filters = { search: ' THE SCO ', priority: 'high', member: 'sam', label: 'bug' }
  assert.ok(matches(task, emptyFilters))
  assert.ok(matches(task, filters))
  for (const key of Object.keys(filters)) {
    assert.ok(!matches(task, { ...filters, [key]: 'absent' }))
  }
})

test('due dates follow the local calendar across year boundaries and ignore completed tasks', () => {
  const now = new Date(2026, 11, 31, 23, 59)
  assert.equal(day(1, now), '2027-01-01')
  assert.equal(day(0, now), '2026-12-31')
  assert.equal(urgency(task, now), '')
  for (const [offset, status] of [[-1, 'overdue'], [0, 'soon'], [1, 'soon'], [2, '']]) {
    const dated = { ...task, dueDate: day(offset, now) }
    assert.equal(urgency(dated, now), status)
    assert.equal(urgency({ ...dated, columnId: 'done' }, now), '')
  }
  assert.equal(displayDate(''), 'No date')
  assert.equal(displayDate('2400-02-29'), 'Feb 29, 2400')
})

test('dates use four-digit years and reject impossible calendar days', () => {
  assert.equal(day(0, new Date('0001-01-02T12:00:00')), '0001-01-02')
  assert.equal(day(1, new Date(2024, 1, 28)), '2024-02-29')
  for (const dueDate of ['', '0001-01-01', '2024-02-29', '9999-12-31']) {
    assert.ok(isBoard(saveTask(board, { ...task, dueDate })))
  }
  for (const dueDate of ['0000-01-01', '2023-02-29', '2026-04-31', '2026-13-01', '2026-1-1']) {
    assert.throws(() => saveTask(board, { ...task, dueDate }))
    assert.equal(isBoard({ ...board, tasks: [{ ...task, dueDate }] }), false)
  }
})

test('saved boards accept local and database timestamps', () => {
  assert.ok(isBoard(emptyBoard()))
  assert.ok(isBoard(JSON.parse(JSON.stringify(board))))
  const timestamp = '2026-12-31T23:45:00.123456+00:00'
  assert.ok(isBoard({ ...board, tasks: [{ ...task, createdAt: timestamp }] }))
})

test('malformed data and duplicate or broken references are rejected without throwing', () => {
  for (const value of [null, 12, {}, [], 'board']) assert.equal(isBoard(value), false)
  for (const field of ['columns', 'tasks', 'labels', 'members', 'comments']) {
    for (const bad of [null, {}, [null], [false], [{ id: 'x' }]]) {
      assert.equal(isBoard({ ...board, [field]: bad }), false, field)
    }
  }
  for (const patch of [
    { revision: '' },
    { columns: [{ id: 'done', name: 'Other' }] },
    { columns: [{ id: 'other', name: ' In  Review ' }] },
    { labels: [{ ...board.labels[0], color: 'unknown' }] },
    { tasks: [task, task] },
    { comments: [note, note] },
    { comments: [{ ...note, taskId: 'missing' }] },
    { comments: [{ ...note, createdAt: 'yesterday' }] },
  ]) assert.equal(isBoard({ ...board, ...patch }), false, JSON.stringify(patch))
  for (const patch of [
    { columnId: 'missing' }, { cover: 'false' }, { priority: 'urgent' }, { title: ' ' },
    { createdAt: '2026-02-30T15:45:00Z' }, { members: ['sam', 'sam'] },
    { labels: ['missing'] }, { members: [null] }, { dueDate: 0 },
  ]) assert.equal(isBoard({ ...board, tasks: [{ ...task, ...patch }] }), false, JSON.stringify(patch))
})
