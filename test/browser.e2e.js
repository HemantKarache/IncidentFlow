import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import express from 'express'
import { chromium } from 'playwright'
import { localMongo } from '../server/local.js'
import { connect } from '../server/store.js'
import { createApp } from '../server/app.js'
import { seedDemoAccounts } from '../server/accounts.js'
import { seedIfEmpty } from '../server/sample.js'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const click = (page, name) => button(page, name).click()

test(
  'sign-in, incident lifecycle, stale drafts, handoff, mobile navigation and read-only access',
  { timeout: 90000 },
  async t => {
    const mongo = await localMongo()
    t.after(() => mongo.stop())
    const { db, close } = await connect(mongo.getUri(), 'browser_test')
    t.after(close)
    await seedIfEmpty(db)
    await seedDemoAccounts(db)
    const app = createApp(db, { demo: true })
    app.use(express.static('dist'))
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    t.after(() => server.close())
    const url = 'http://127.0.0.1:' + server.address().port
    const browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined,
    })
    t.after(() => browser.close())
    const context = await browser.newContext()
    const errors = []
    async function openPage(first = false) {
      const page = await context.newPage()
      page.setDefaultTimeout(7000)
      page.on('pageerror', err => errors.push(err.message))
      await page.goto(url)
      if (first) {
        await click(page, 'Engineer')
        await click(page, 'Show password')
        assert.equal(await page.locator('#password').getAttribute('type'), 'text')
        await click(page, 'Hide password')
        await page.locator('#password').fill('wrong')
        await click(page, 'Sign in')
        await page.getByRole('alert').filter({ hasText: 'Incorrect email or password.' }).waitFor()
        assert.equal(await page.locator('.row-title').count(), 0)
        await click(page, 'Engineer')
        await click(page, 'Sign in')
      }
      await page.locator('.row-title').first().waitFor()
      return page
    }
    const page = await openPage(true)
    const title = 'Checkout blocked on mobile'
    await click(page, 'New incident')
    await page.getByLabel('Incident title').fill(title)
    await page.getByRole('combobox', { name: 'Service' }).selectOption('Payments')
    await page.getByRole('combobox', { name: 'Priority' }).selectOption('P1')
    await click(page, 'Create incident')
    await page.locator('.timeline').getByText('Ari Singh', { exact: false }).waitFor()
    await click(page, 'Edit')
    await page.getByLabel('Owner', { exact: true }).fill('Ada')
    await click(page, 'Save changes')
    await page.locator('dialog').getByText('Ada', { exact: true }).waitFor()
    const second = await openPage()
    await click(second, title)
    await second.getByLabel('Update', { exact: true }).fill('Draft from tab two')
    await page.getByLabel('Update', { exact: true }).fill('Update from tab one')
    await click(page, 'Post update')
    await page.locator('.timeline').getByText('Update from tab one').waitFor()
    await click(second, 'Post update')
    await click(second, 'Load latest version')
    await second.locator('.timeline').getByText('Update from tab one').waitFor()
    assert.equal(
      await second.getByLabel('Update', { exact: true }).inputValue(),
      'Draft from tab two',
    )
    await second.close()

    async function change(action, expected) {
      await click(page, action)
      if (expected === 'Resolved') await page.getByLabel('Root cause').fill('Timeout too short')
      await page.locator('dialog textarea[name=text]').fill('Tested ' + expected)
      await click(page, action)
      await page.locator('.detail-top .status').filter({ hasText: expected }).waitFor()
    }
    await change('Start investigation', 'Investigating')
    await change('Start monitoring', 'Monitoring')
    await change('Resolve incident', 'Resolved')
    await click(page, 'Close')
    await page.reload()
    await click(page, title)
    await page.locator('.resolution').getByText('Timeout too short').waitFor()
    await change('Reopen incident', 'Investigating')
    await click(page, 'Close')
    await page.getByLabel('Search incidents').fill('not a match')
    await page.getByText('No matching incidents').waitFor()
    await click(page, 'Shift handoff')
    const summary = await page.getByLabel('Shift handoff summary').inputValue()
    assert.ok(summary.includes(title))
    assert.ok(!summary.includes('Dashboard assets failing to load'))
    await click(page, 'Close')
    await click(page, 'Reset search and filters')
    await page.setViewportSize({ width: 375, height: 800 })
    await click(page, 'Filters')
    await page.getByLabel('Service filter').selectOption('Payments')
    await page.getByLabel('Owner filter').selectOption('user:Ada')
    assert.equal(await page.locator('.row-title').count(), 1)
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      true,
    )
    await click(page, title)
    await click(page, 'Close')
    await click(page, 'Insights')
    await page.locator('.service-row').filter({ hasText: 'Payments' }).click()
    await button(page, title).waitFor()
    const other = await openPage()
    await click(page, 'Account')
    await click(page, 'Sign out')
    await button(other, 'Sign in').waitFor()
    await other.close()
    await page.reload()
    await click(page, 'Viewer')
    await click(page, 'Sign in')
    await button(page, title).waitFor()
    await page.getByText('Read only').waitFor()
    assert.equal(await button(page, 'New incident').count(), 0)
    await click(page, title)
    await page.locator('.timeline').getByText('Update from tab one').waitFor()
    for (const action of ['Edit', 'Post update', 'Start monitoring']) {
      assert.equal(await button(page, action).count(), 0)
    }
    await click(page, 'Close')
    await click(page, 'Shift handoff')
    assert.ok((await page.getByLabel('Shift handoff summary').inputValue()).includes(title))
    await click(page, 'Close')
    await click(page, 'Account')
    await click(page, 'Sign out')
    await click(page, 'Admin')
    await click(page, 'Sign in')
    await button(page, 'New incident').waitFor()
    assert.deepEqual(errors, [])
  },
)
