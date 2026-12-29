import { day, emptyBoard, uid } from './board.ts'
import type { Board, Task } from './board.ts'

// The sample only loads when someone asks to try it.
export function sampleBoard(board: Board): Board {
  if (board.tasks.length || board.members.length || board.labels.length || board.columns.length) return board
  const people = ['Kume I.', 'Maya R.', 'Alex C.', 'Sam J.']
  const members = people.map((name, i) => ({ id: uid(), name, color: ['blue','violet','teal','gold'][i] }))
  const labels = ['Design', 'Engineering', 'Content', 'Testing'].map((name, i) =>
    ({ id: uid(), name, color: ['violet','blue','gold','teal'][i] }))
  const data: [string, string, number[], number[], number, Task['priority'], string][] = [
    ['Fix the countdown timer', 'todo', [1,3], [0], -1, 'high', 'Keep time accurate when a player switches tabs.'],
    ['Write the rules for new players', 'todo', [2], [3], 3, 'low', 'Explain how to join a match and win a point.'],
    ['Design the match lobby', 'in_progress', [0], [1], 0, 'normal', 'Show both players and invite a friend before kick-off.'],
    ['Sync live scores', 'in_progress', [1], [0,2], 1, 'normal', 'Keep both players on the same score after a reconnect.'],
    ['Test guest sign-in', 'in_review', [3], [2], 1, 'high', 'Try a fresh browser and a returning guest.'],
    ['Map the player flow', 'done', [0], [1], -2, 'normal', 'Trace the steps from joining a match to the final score.'],
    ['Add score badges', 'done', [1], [0], -1, 'normal', 'Show a badge for the first win.'],
  ]
  const now = Date.now()
  const tasks = data.map(([title, columnId, tags, team, offset, priority, description], i) => ({
    id: uid(), title, description, columnId, priority, dueDate: day(offset), cover: i === 2,
    labels: tags.map(n => labels[n].id), members: team.map(n => members[n].id),
    createdAt: new Date(now - (24 + i) * 3600000).toISOString(),
  }))
  return { ...emptyBoard(), revision: board.revision, members, labels, tasks, comments: [
    { id: uid(), taskId: tasks[0].id, body: 'The timer freezes when I leave the tab. Check what happens when I come back.', createdAt: new Date(now - 3600000).toISOString() },
  ] }
}
