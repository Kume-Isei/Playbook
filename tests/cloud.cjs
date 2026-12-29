// Run against a Supabase-backed Playbook. Each run creates two anonymous users.
// Their task rows are removed afterward. Board metadata and guest accounts remain.
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const url = process.env.BOARD_URL
const prefix = 'QA ' + Date.now() + ' '
const button = (page, name) => page.getByRole('button', { name, exact: true })
const cards = page => page.locator('.task')
const card = (page, title) => cards(page).filter({ has: page.getByText(title, { exact: true }) })
const assignees = ['Test Player', 'Test Coach']
const labels = ['Match', 'Travel']
const notes = ['Start warmup at noon.', 'Move court setup to 11.']

async function ready(page) {
  await page.locator('[data-lane="todo"], [role="alert"]').first().waitFor()
  if (await page.getByRole('alert').count()) {
    const message = await page.getByRole('alert').first().innerText()
    throw new Error('Board failed to open: ' + message.split('\n')[0])
  }
  assert.equal(await page.getByText('Guest board', { exact: true }).count(), 1, 'Use Supabase mode')
  await button(page, 'New task').waitFor()
}

async function newGuest(browser) {
  // A new browser context has its own storage and never reuses the developer's session.
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(15000)
  page.on('requestfailed', request => {
    if (request.failure()?.errorText !== 'net::ERR_ABORTED') {
      console.warn('Browser network failure:', request.failure()?.errorText)
    }
  })
  await page.goto(url)
  await ready(page)
  assert.equal(await cards(page).count(), 0, 'New guest must start with an empty board')
  return page
}

async function reload(page) {
  await page.reload()
  await ready(page)
}

async function save(page, action) {
  // The UI renders optimistically. Wait for the real write before refreshing.
  const [result] = await Promise.all([
    page.waitForResponse(r => r.request().method() === 'POST' &&
      new URL(r.url()).pathname.endsWith('/rpc/save_playbook')),
    action(),
  ])
  assert.ok(result.ok(), 'Save returned HTTP ' + result.status())
  await page.locator('.task:disabled, dialog button[aria-label="Close"]:disabled').first()
    .waitFor({ state: 'hidden' })
}

async function addTask(page, title, offset, withTags = false) {
  await button(page, 'New task').click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Title', { exact: true }).fill(title)
  const date = await page.evaluate(days => {
    const value = new Date()
    value.setDate(value.getDate() + days)
    return [value.getFullYear(), value.getMonth() + 1, value.getDate()]
      .map(n => String(n).padStart(2, '0')).join('-')
  }, offset)
  await dialog.getByLabel('Due date').fill(date)
  if (withTags) {
    await dialog.getByRole('combobox', { name: 'Priority' }).selectOption('high')
    for (const [kind, names] of [['member', assignees], ['label', labels]]) {
      for (const name of names) {
        await button(dialog, 'New ' + kind).click()
        await dialog.getByLabel('New ' + kind + ' name').fill(name)
        await button(dialog, 'Add ' + kind).click()
      }
    }
  }
  await save(page, () => button(dialog, 'Create task').click())
  await dialog.waitFor({ state: 'hidden' })
}

async function comments(page, title, post = false) {
  await card(page, title).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: /^Comments/ }).click()
  if (post) {
    for (const note of notes) {
      await dialog.getByLabel('Comment', { exact: true }).fill(note)
      await save(page, () => button(dialog, 'Post comment').click())
    }
  }
  assert.deepEqual(await dialog.locator('article p').allTextContents(), notes)
  const times = await dialog.locator('article time').evaluateAll(nodes =>
    nodes.map(t => t.textContent.trim() && Date.parse(t.dateTime)))
  assert.ok(times.length === 2 && times[0] > 0 && times[1] > times[0], 'Chronological timestamps')
  await button(dialog, 'Close').click()
}

async function filters(page, title) {
  const select = (kind, label) => page.getByLabel('Filter ' + kind).selectOption({ label })
  const search = page.getByRole('searchbox')
  const titles = () => page.locator('.task-title').allTextContents()
  await search.fill('WARMUP')
  assert.deepEqual(await titles(), [title])
  await search.fill('')
  for (const [kind, label] of [['priority', 'high'], ['member', assignees[1]], ['label', labels[1]]]) {
    await select(kind, label)
    assert.deepEqual(await titles(), [title])
    await button(page, 'Clear filters').click()
  }
  await select('member', assignees[0])
  await select('label', labels[0])
  await select('priority', 'high')
  await search.fill('setup')
  assert.deepEqual(await titles(), [])
  await search.fill('warmup')
  assert.deepEqual(await titles(), [title])
  await totals(page)
  await button(page, 'Clear filters').click()
  assert.equal(await cards(page).count(), 3)
}

async function totals(page) {
  const stats = await page.locator('.stats').innerText()
  for (const count of ['3 total', '1 completed', '1 overdue']) assert.ok(stats.includes(count), count)
}

async function cleanup(page) {
  await reload(page)
  const ours = cards(page).filter({ hasText: prefix })
  while (await ours.count()) {
    await ours.first().click()
    const dialog = page.getByRole('dialog')
    await button(dialog, 'Delete task').click()
    await dialog.getByRole('heading', { name: 'Delete task?' }).waitFor()
    await save(page, () => button(dialog, 'Delete task').click())
    await dialog.waitFor({ state: 'hidden' })
  }
  await reload(page)
  assert.equal(await cards(page).count(), 0)
}

async function check() {
  assert.ok(url, 'Set BOARD_URL to the test Playbook URL before running this live check')
  const browser = await chromium.launch({ channel: 'chrome' })
  const guests = []
  try {
    const a = await newGuest(browser)
    guests.push(a)
    const late = prefix + 'Warmup'
    const soon = prefix + 'Setup'
    const done = prefix + 'Review'
    await addTask(a, late, -1, true)
    await addTask(a, soon, 1)
    await addTask(a, done, -1)
    await comments(a, late, true)
    await save(a, () => card(a, done).dragTo(a.locator('[data-lane="done"]')))
    await reload(a)
    const task = card(a, late)
    assert.deepEqual(await task.locator('.avatar').evaluateAll(nodes => nodes.map(n => n.title)), assignees)
    assert.deepEqual(await task.locator('.tag').allTextContents(), labels)
    await comments(a, late)
    console.log('Passed: multiple assignees, labels, chronological comments after reload')
    assert.match(await task.locator('.date.overdue').innerText(), /Overdue/)
    assert.match(await card(a, soon).locator('.date.soon').innerText(), /Tomorrow/)
    assert.equal(await a.locator('[data-lane="done"] .task-title').innerText(), done)
    await totals(a)
    await filters(a, late)
    console.log('Passed: drop persistence, due dates, totals, search and combined filters')
    const b = await newGuest(browser)
    guests.push(b)
    const other = prefix + 'Second guest'
    await addTask(b, other, 0)
    await Promise.all([reload(a), reload(b)])
    assert.equal(await cards(a).count(), 3)
    assert.equal(await card(a, other).count(), 0)
    assert.deepEqual(await b.locator('.task-title').allTextContents(), [other])
    assert.equal(await b.locator('.avatar, .tag').count(), 0)
    for (const kind of ['member', 'label']) {
      assert.equal(await b.getByLabel('Filter ' + kind).locator('option').count(), 1,
        'No ' + kind + ' options from the first guest')
    }
    console.log('Passed: two independent guest boards after reload')
  } finally {
    try {
      const results = await Promise.allSettled(guests.map(cleanup))
      assert.ok(results.every(result => result.status === 'fulfilled'), 'Test row cleanup failed')
      if (guests.length) console.log('Verified test task cleanup')
    } finally {
      await browser.close()
    }
  }
}

check().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
