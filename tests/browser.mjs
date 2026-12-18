import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const url = process.argv[2] || 'http://127.0.0.1:4173/'
const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
})
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 640 } })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => {
    if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
  })
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text())
  })
  await page.goto(url, { waitUntil: 'load', timeout: 60000 })
  await page.waitForSelector('body[data-ready=true]', { state: 'attached', timeout: 60000 })
  await page.waitForSelector('#hud', { state: 'visible' })
  await page.waitForSelector('#loading', { state: 'hidden' })
  assert.equal(await page.textContent('#mission'), 'Reach the first relay')
  assert.equal(await page.textContent('#health'), '100')
  if (process.env.SCREENSHOT) await page.screenshot({ path: process.env.SCREENSHOT })
  await page.keyboard.down('w')
  await page.waitForFunction(() => parseInt(document.querySelector('#meters').textContent) < 27)
  await page.keyboard.up('w')
  await page.keyboard.press('m')
  await page.waitForSelector('#districtMap')
  await page.click('[data-action=route1]')
  await page.waitForSelector('#hud', { state: 'visible' })
  await page.keyboard.press('Escape')
  await page.waitForSelector('#modal.pause')
  await page.click('[data-action=close]')
  await page.waitForSelector('#hud', { state: 'visible' })
  await page.keyboard.press('v')
  await page.waitForSelector('#sample')
  await page.click('#clean')
  assert.equal(await page.inputValue('#water'), '0')
  assert.equal(await page.inputValue('#pigment'), '0')
  await page.click('#suit')
  await page.click('#fit button:last-child')
  assert.equal(await page.textContent('#fit [aria-pressed=true]'), 'Heavy-duty')
  await page.click('#current')
  assert.equal(await page.textContent('#fit [aria-pressed=true]'), 'Regular')
  await page.click('#cycle')
  await page.waitForFunction(() => Number(document.querySelector('#water').value) > 0)
  await page.keyboard.press('Escape')
  await page.waitForSelector('#hud', { state: 'visible' })
  assert.deepEqual(errors, [])
  console.log('Verified loading, movement, waypoint selection, pause and fabric lab on ' + url)
} finally {
  await browser.close()
}
