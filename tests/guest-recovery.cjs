// Run against the Supabase-mode dev server with node tests/guest-recovery.cjs.
// All requests outside the local app are intercepted. No actual guest or email is created.
const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { test } = require('node:test')

const url = process.env.BOARD_URL || 'http://localhost:5173'
const origin = new URL(url).origin
test('only replace an anonymous session when its user has disappeared', async t => {
  const browser = await chromium.launch({ channel: 'chrome' })
  t.after(() => browser.close())
  const page = await browser.newPage({ serviceWorkers: 'block' })
  page.setDefaultTimeout(6000)
  const users = []
  const writes = []
  let missing = false
  let board = { revision: null, members: [], labels: [], columns: [], tasks: [], comments: [] }
  await page.route('**/*', async route => {
    const request = route.request()
    const target = new URL(request.url())
    if (target.origin === origin) return route.continue()
    switch (target.pathname.split('/').pop()) {
      case 'signup': {
        const user = { id: randomUUID(), is_anonymous: true }
        users.push(user)
        return route.fulfill({ json: { user, access_token: 'test', refresh_token: 'test', expires_in: 3600, token_type: 'bearer' } })
      }
      case 'user':
        if (missing) return route.fulfill({ status: 403, json: { error_code: 'user_not_found', message: 'Missing user' } })
        return route.fulfill({ status: 429, json: { error_code: 'over_request_rate_limit', message: 'Try later' } })
      case 'load_playbook':
        return route.fulfill({ json: board })
      case 'save_playbook': {
        const body = request.postDataJSON()
        writes.push(body)
        board = body.payload
        return route.fulfill({ json: board.revision })
      }
      default: return route.abort()
    }
  })
  const ready = () => page.getByText('Guest board', { exact: true }).waitFor()
  await page.goto(url)
  await ready()
  await page.reload()
  await ready()
  assert.equal(users.length, 1)
  assert.equal(writes.length, 0)
  missing = true
  await page.reload()
  await ready()
  assert.equal(users.length, 2)
  assert.equal(writes.length, 1)
  assert.equal(writes[0].expected_owner, users[1].id)
  assert.equal(writes[0].previous_revision, null)
  assert.deepEqual(board.tasks, [])
  await page.getByText('Try sample tasks').click()
  await page.getByText('Sample loaded.').waitFor()
  assert.equal(writes[1].expected_owner, users[1].id)
  assert.equal(writes[1].previous_revision, writes[0].payload.revision)
})
