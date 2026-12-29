// Run with BOARD_URL pointing to a Supabase-mode preview. All external requests are mocked.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { test } = require('node:test')
const url = new URL(process.env.BOARD_URL || 'http://localhost:5173/')
test('name-only teammates persist without account or sharing requests', async t => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const p = await browser.newPage({ serviceWorkers: 'block' })
  p.setDefaultTimeout(7000)
  const owner = crypto.randomUUID()
  let board = { members: [], tasks: [], labels: [], columns: [], comments: [], revision: null }
  const unexpected = []
  let previous = []
  await p.route('**/*', async route => {
    const req = route.request()
    const target = new URL(req.url())
    if (target.origin === url.origin) return route.continue()
    const body = req.postDataJSON()
    let json = {}
    switch (target.pathname.split('/').pop()) {
      case 'signup':
        json = { user: { id: owner }, access_token: 'test', refresh_token: 'test', expires_in: 3600, token_type: 'bearer' }
        break
      case 'playbook_access': json = {members: previous}; break
      case 'playbook_revoke': previous = previous.filter(row => row.memberId !== body.member_id); json = true; break
      case 'load_playbook': json = board; break
      case 'save_playbook': board = body.payload; json = board.revision; break
      default: unexpected.push(target.pathname); return route.abort()
    }
    await route.fulfill({ json })
  })
  await p.goto(url.href)
  const click = name => p.getByRole('button',{name,exact:true}).click()
  await click('Team')
  await p.getByLabel('New member name').fill('Coach June')
  await click('Add member')
  await p.getByRole('dialog').getByText('Coach June').waitFor()
  await click('Close')
  await click('New task')
  await p.getByLabel('Title',{exact:true}).fill('Test play')
  await click('Coach June')
  await click('New member')
  await p.getByLabel('New member name').fill('Alex QB')
  await click('Add member')
  await click('Create task')
  await p.locator('dialog').waitFor({state:'hidden'})
  await p.reload()
  await p.locator('.task').waitFor()
  assert.equal(await p.locator('.task .avatar').count(),2)
  assert.equal(board.members.length,2)
  await p.getByRole('button',{name:/Team/}).click()
  const dialog = p.getByRole('dialog')
  await dialog.getByText('Coach June').waitFor()
  await dialog.getByText('Alex QB').waitFor()
  assert.equal(await dialog.getByRole('textbox').count(), 1)
  assert.equal(await dialog.getByText(/invite|email|pending|resend/i).count(), 0)
  await click('Done')
  previous = [{ memberId: board.members[0].id, state: 'pending' }]
  await p.getByRole('button',{ name: /Team/ }).click()
  await click('Remove invite')
  await click('Cancel')
  assert.equal(previous.length, 1)
  await click('Remove invite')
  await p.getByRole('heading',{name:'Remove invite?'}).waitFor()
  await click('Remove invite')
  await p.getByText('Invite removed for Coach June.').waitFor()
  assert.equal(previous.length, 0)
  assert.equal(board.members.length, 2)
  assert.equal(board.tasks[0].members.length, 2)
  await click('Remove Coach June from team')
  await click('Remove member')
  await p.getByText('Coach June removed from the team.').waitFor()
  await click('Done')
  await p.reload()
  await p.locator('.task .avatar').waitFor()
  assert.equal(board.members.length, 1)
  assert.deepEqual(board.tasks[0].members, [board.members[0].id])
  assert.deepEqual(unexpected, [])
})
