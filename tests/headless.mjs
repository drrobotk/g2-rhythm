// Headless Chromium with a stand-in Even bridge: slow, failing and hanging host calls, motion input,
// reload, next day, the phone page, and the release bundle. Run with: npm run test:headless && npm run build
// Browser: set CHROME=/path/to/chrome, or run "npx playwright-core install chromium" once.
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
let chromium
try { ({ chromium } = await import('playwright-core')) } catch { console.log('SKIP headless: playwright-core is not installed'); process.exit(0) }
const findChrome = () => {
  if (process.env.CHROME) return process.env.CHROME
  try { const p = chromium.executablePath(); if (fs.existsSync(p)) return p } catch {}
  const cache = path.join(os.homedir(), '.cache/ms-playwright')
  for (const d of fs.existsSync(cache) ? fs.readdirSync(cache).filter((x) => /^chromium-\d+$/.test(x)).sort().reverse() : [])
    for (const sub of fs.readdirSync(path.join(cache, d))) { const p = path.join(cache, d, sub, 'chrome'); if (fs.existsSync(p)) return p }
}
const chrome = findChrome()
if (!chrome) { console.log('SKIP headless: no Chromium found (set CHROME=)'); process.exit(0) }
for (const d of ['dist-test', 'dist']) if (!fs.existsSync(path.join(ROOT, d))) { console.log(`FAIL headless: ${d} is missing, build it first`); process.exit(1) }
const TYPES = { js: 'text/javascript', json: 'application/json', html: 'text/html' }
const serve = (dir) => new Promise((ok) => { const s = http.createServer((q, r) => { const p = q.url.split('?')[0], f = path.join(ROOT, dir, p === '/' ? 'index.html' : p); if (!fs.existsSync(f)) { r.writeHead(404); return r.end() } r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] ?? 'text/plain' }); r.end(fs.readFileSync(f)) }).listen(0, '127.0.0.1', () => ok({ s, url: `http://127.0.0.1:${s.address().port}/` })) })
const test = await serve('dist-test'), release = await serve('dist')
const b = await chromium.launch({ executablePath: chrome })

const bridge = () => {
  window.__text = {}; window.__calls = []; window.__sent = { images: 0, mic: false, imu: false }
  const opt = () => JSON.parse(localStorage.getItem('__mock') || '{}')
  const truthy = (d) => /true|"isOpen":1|^1$/.test(JSON.stringify(d))
  window.flutter_inappwebview = { callHandler: async (_n, raw) => {
    const x = typeof raw === 'string' ? JSON.parse(raw) : raw, d = x.data ?? {}, o = opt(), name = x.method
    window.__calls.push([name, JSON.stringify(d).slice(0, 120)])
    if (o.hang?.includes(name)) return new Promise(() => {})
    if (o.delay?.[name]) await new Promise((r) => setTimeout(r, o.delay[name]))
    if (name === 'getLocalStorage') { if (o.readFail?.includes(d.key)) throw new Error('read failed'); return localStorage.getItem(d.key) || '' }
    if (name === 'setLocalStorage') { if (o.saveFail) return false; localStorage.setItem(d.key, d.value); return true }
    if (name === 'createStartUpPageContainer') { if (o.refuseCreate) return 1; window.__page = d; return 0 }
    if (name === 'rebuildPageContainer') { window.__page = d; for (const t of d.textObject || []) window.__text[t.containerName] = t.content; if (!(d.textObject || []).some((t) => t.containerName === 'clock')) delete window.__text.clock; return true }
    if (name === 'textContainerUpgrade') { window.__text[d.containerName] = d.content; return true }
    if (name === 'updateImageRawData') { window.__sent.images++; return 'success' }
    if (name === 'getUserInfo') return { uid: 1, name: 'Ada Lovelace', avatar: '', country: 'GB' }
    if (name === 'getAppLocation') return o.fix ?? null
    if (name === 'audioControl') { window.__sent.mic = truthy(d); return true }
    if (name === 'imuControl') { window.__sent.imu = truthy(d); return true }
    if (/device|glasses.?info/i.test(name) && /get/i.test(name)) return null
    return true
  } }
}

let pass = 0, fail = 0, pg, ctx, errs = [], requests = []
const check = (name, ok, info = '') => { ok ? pass++ : fail++; console.log(ok ? 'ok  ' : 'FAIL', name, ok ? '' : info) }
const wait = (ms) => pg.waitForTimeout(ms)
const flat = (s) => String(s ?? '').replace(/\n/g, ' | ')
async function fresh(store = {}, { intro = true, mock = {} } = {}) {
  await ctx?.close()
  ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); await ctx.addInitScript(bridge)
  pg = await ctx.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('request', (r) => requests.push(r.url()))
  await pg.goto(test.url + 'index.html'); await pg.evaluate(([s, i, m]) => { localStorage.clear(); if (i) localStorage.setItem('rhythm.intro.v1', '1'); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); localStorage.setItem('__mock', JSON.stringify(m)) }, [store, intro, mock])
}
const open = async (now, ms = 1300, base = test.url) => { await pg.goto('about:blank'); await pg.goto(`${base}#now=${now}`); await wait(ms) }
const mock = (m) => pg.evaluate((m) => localStorage.setItem('__mock', JSON.stringify(m)), m)
const event = async (type, extra = {}, ms = 250) => { await pg.evaluate(([t, x]) => window.EvenAppBridge.handleEvenHubEventChanged({ type: 'sysEvent', jsonData: { eventType: t, ...x } }), [type, extra]); if (ms) await wait(ms) }
const TAP = 0, UP = 1, DOWN = 2, DBL = 3, ENTER = 4, EXIT = 5, IMU = 8, LONG = 9
const caps = () => pg.evaluate(() => window.__text)
const get = (k) => pg.evaluate((k) => JSON.parse(localStorage.getItem(k) || 'null'), k)
const raw = (k) => pg.evaluate((k) => localStorage.getItem(k), k)
const sent = () => pg.evaluate(() => window.__sent)
const labels = () => pg.evaluate(() => (window.__page?.menuObject?.menuItems || []).map((i) => i.itemName))
const menu = async (re) => { const l = await labels(), i = l.findIndex((x) => re.test(x)); check(`menu offers ${re}`, i >= 0, l.join(', ')); await pg.evaluate((id) => window.EvenAppBridge.handleEvenHubEventChanged({ type: 'menuItemClickEvent', jsonData: { itemID: id } }), i + 1); await wait(500) }
const chip = async (name) => { // the Day chip keeps its place, so step until the hint names it
  const label = name[0].toUpperCase() + name.slice(1)
  for (let k = 0; k < 7 && !(await caps()).hint?.includes(`${label}: tap`); k++) await event(DOWN, {}, 500)
  await event(TAP, {}, 500)
}
const TODAY = '2026-12-27', T = (t) => Date.parse(`${TODAY}T${t}:00`)
const dayWith = (habits) => ({ skipped: [], done: [], missed: [], habits, n: 5, ok: habits.length >= 3, focus: 0, sessions: 0, breaks: 0, closed: false })
const three = { '2026-12-24': dayWith(['h0', 'h1', 'h2']), '2026-12-25': dayWith(['h0', 'h1', 'h2']), '2026-12-26': dayWith(['h0', 'h1', 'h2']) }
const run = (endAt, totalMs = 25 * 60000) => ({ mode: 'focus', preset: 0, state: 'run', startedAt: endAt - totalMs, endAt, leftMs: totalMs, totalMs })

// 1. first run
await fresh({}, { intro: false }); await open(`${TODAY}T10:10:00`)
check('first launch shows the intro', (await caps()).left.startsWith('Welcome'), flat((await caps()).left))
await event(TAP); await event(TAP); await event(TAP, {}, 600)
check('three taps reach Day', (await caps()).left.startsWith('Next:'), flat((await caps()).left))
await open(`${TODAY}T10:11:00`); check('intro is shown once', (await caps()).left.startsWith('Next:'))
check('opening the app records no day', JSON.stringify(await get('rhythm.history.v1')) === '{}', await raw('rhythm.history.v1'))

// 2. habits, focus, reload, next day
await fresh(); await open(`${TODAY}T10:10:00`)
await chip('habits'); await event(TAP); await event(DOWN); await event(TAP)
check('habits ticked and snapshot stored', (await get('rhythm.history.v1'))[TODAY]?.habits.length === 2 && (await get('rhythm.history.v1'))[TODAY]?.n === 5)
await event(DBL); await event(UP); await event(UP); await event(TAP, {}, 500); await event(TAP, {}, 600)
check('focus started', (await get('rhythm.timer.v1')).state === 'run')
await open(`${TODAY}T10:20:00`); await chip('focus')
check('timer right after reload 10 min later', /^1(4:5\d|5:0\d)$/.test((await caps()).clock), (await caps()).clock)
await open(`${TODAY}T11:00:00`)
check('finished while closed: credited, not hijacking', (await get('rhythm.history.v1'))[TODAY].focus === 25 && (await caps()).left.startsWith('Next:'), flat((await caps()).left))
await open('2026-12-28T07:00:00'); const h2 = await get('rhythm.history.v1')
check('next day starts fresh and yesterday is kept', !h2['2026-12-28'] && h2[TODAY].habits.length === 2)

// 3. timer ending on another screen; stale timer
await fresh({ 'rhythm.timer.v1': run(T('10:00') + 6000) }); await open(`${TODAY}T10:00:00`, 1000)
await chip('habits'); await wait(5500)
check('timer end does not take over the screen', (await caps()).hint.includes('Focus done') && (await caps()).left.startsWith('Not yet'), JSON.stringify(await caps()))
await menu(/View timer/); check('View timer opens the finished session', (await caps()).left.startsWith('Session done'), flat((await caps()).left))
await fresh({ 'rhythm.timer.v1': run(Date.parse('2026-12-24T10:25:00')) }); await open(`${TODAY}T10:00:00`)
const stale = await get('rhythm.history.v1')
check('stale timer is credited to its own day', stale['2026-12-24']?.focus === 25 && !stale[TODAY], JSON.stringify(stale))
check('stale timer says nothing', !(await caps()).hint.includes('done') && (await get('rhythm.timer.v1')).state === 'idle', (await caps()).hint)

// 4. stretch: motion, guided, skipping
await fresh(); await open(`${TODAY}T10:10:00`); await chip('break'); await event(TAP)
const still = async (n) => { for (let i = 0; i < n; i++) await event(IMU, { imuData: { x: 0, y: 0, z: 1 } }, 80) }
await still(6)
check('motion mode calibrates', (await caps()).left.startsWith('Tilt left'), flat((await caps()).left))
for (const [x, y] of [[-0.5, 0], [0.5, 0], [0, -0.5], [0, 0.5]]) for (let i = 0; i < 22; i++) await event(IMU, { imuData: { x, y, z: 1 } }, 250)
await wait(500)
check('four 5 s holds count as four', (await caps()).left === '4 of 4 held' && (await get('rhythm.history.v1'))[TODAY].breaks === 1, flat((await caps()).left))
check('sensor off afterwards', !(await sent()).imu)
await event(TAP); for (let i = 0; i < 6; i++) await event(IMU, { imuData: { x: 0, y: 0, z: 0 } }, 80); await wait(400)
check('an all-zero sensor falls back to guided', (await caps()).left.startsWith('No motion data'), flat((await caps()).left))
await wait(5600); check('guided stretch advances by itself', (await caps()).right.startsWith('2 of 4'), flat((await caps()).right))
await event(EXIT, {}, 4000); await event(ENTER); await event(TAP, {}, 1500)
check('pause and resume is not cut short', (await caps()).right.startsWith('2 of 4'), flat((await caps()).right))
for (let i = 0; i < 3; i++) await event(TAP); await wait(400)
check('skipping the rest counts only the held one', (await caps()).left === '1 of 4 held', flat((await caps()).left))
await event(TAP); await still(1); await wait(3500); for (let i = 0; i < 4; i++) await event(TAP); await wait(400)
check('tapping through logs nothing', (await caps()).left === '0 of 4 held' && (await get('rhythm.history.v1'))[TODAY].breaks === 2, flat((await caps()).left) + ' ' + (await get('rhythm.history.v1'))[TODAY].breaks)

// 5. microphone race
await fresh(); await open(`${TODAY}T10:10:00`); await chip('break'); await event(DOWN); await event(DOWN)
check('on breathing', (await labels()).some((x) => /Breathe \(on\)/.test(x)), (await labels()).join(', '))
await mock({ delay: { audioControl: 900 } })
await event(DOWN, {}, 30); await event(DOWN, {}, 30); await wait(2500)
check('two quick swipes leave the mic off', !(await sent()).mic)
await event(DOWN, {}, 30); await event(DBL, {}, 30); await wait(2500)
check('leaving while the mic is starting leaves it off', !(await sent()).mic)
await mock({}); await chip('break'); await event(DOWN, {}, 600)
check('mic turns on when asked', (await sent()).mic && (await caps()).left.startsWith('Listening'), flat((await caps()).left))
await event(TAP, {}, 300)
const pcm = (amp) => Array.from({ length: 3200 }, (_, i) => i % 2 ? (amp > 500 ? (i % 4 === 1 ? 20 : 236) : 0) : 0)
const hear = async (levels) => { for (const a of levels) await pg.evaluate((p) => window.EvenAppBridge.handleEvenHubEventChanged({ type: 'audioEvent', jsonData: { audioPcm: p } }), pcm(a)) }
await hear([...Array(8).fill(0), ...Array(6).fill(5000)]); await wait(300)
check('a loud in-breath is not counted', (await caps()).right.includes('heard: 0'), flat((await caps()).right))
await wait(8500); await hear([...Array(8).fill(0), ...Array(6).fill(5000)]); await wait(400)
check('a loud out-breath is counted', (await caps()).right.includes('heard: 1'), flat((await caps()).right))
await event(ENTER); await event(EXIT, {}, 500)
check('closing the menu does not pause or stop the mic', (await sent()).mic && !(await caps()).hint.startsWith('Tap: start'), (await caps()).hint)
await event(EXIT, {}, 700)
check('going to the background pauses and switches the mic off', !(await sent()).mic && (await caps()).hint.startsWith('Tap: start'), (await caps()).hint)

// 6. storage that fails
await fresh({ 'rhythm.history.v1': three }, { mock: { readFail: ['rhythm.history.v1'] } }); const before = await raw('rhythm.history.v1')
await open(`${TODAY}T10:10:00`); await chip('habits'); await event(TAP, {}, 600)
check('unreadable history is never overwritten', (await raw('rhythm.history.v1')) === before)
check('the phone page says so', (await pg.textContent('#problem')).includes('rhythm.history.v1'), await pg.textContent('#problem'))
await fresh({ 'rhythm.history.v1': '{"2026-12-26":{"hab' }); await open(`${TODAY}T10:10:00`)
check('damaged history is copied aside', (await raw('rhythm.history.v1.bak')) === '{"2026-12-26":{"hab', await raw('rhythm.history.v1.bak'))
await fresh({}, { mock: { saveFail: true } }); await open(`${TODAY}T10:10:00`); await chip('habits'); await event(TAP, {}, 400)
check('a failed save is reported', (await pg.textContent('#problem')).includes('Saving failed'))
await mock({}); await event(DOWN); await event(TAP, {}, 700)
check('and retried', (await get('rhythm.history.v1'))?.[TODAY]?.habits.length === 2, await raw('rhythm.history.v1'))

// 7. bad data and a difficult host
await fresh({ 'rhythm.settings.v1': { presets: [], habits: null, blocks: 'x', steps: [null] }, 'rhythm.history.v1': { [TODAY]: {}, x: 4 }, 'rhythm.demo.v1': '[]', 'rhythm.timer.v1': { state: 'run' }, 'rhythm.sun.v1': 7, 'rhythm.walk.v1': { at: 1 } })
await open(`${TODAY}T10:10:00`)
for (const c of ['morning', 'focus', 'break', 'habits', 'evening', 'insights']) { await chip(c); await event(TAP, {}, 60); await event(DBL, {}, 150); for (let k = 0; k < 6; k++) await event(UP, {}, 20) }
check('bad stored data boots to sane defaults', (await caps()).left.startsWith('Next:') && !errs.length, errs.join('; ') + flat((await caps()).left))
await fresh({}, { mock: { hang: ['getDeviceInfo', 'getUserInfo'] } }); await open(`${TODAY}T10:10:00`, 1800)
check('a hanging device call does not blank the app', (await sent()).images >= 2 && (await caps()).left.startsWith('Next:'))
await fresh({}, { mock: { refuseCreate: true } }); await open(`${TODAY}T10:10:00`, 2000)
check('a refused page is rebuilt and filled', (await sent()).images >= 2 && (await caps()).left.startsWith('Next:'), flat((await caps()).left))

// 8. walk and sunrise
const fix = (lat, accuracy = 8) => ({ latitude: lat, longitude: -0.1, accuracy })
await fresh(); await open(`${TODAY}T10:10:00`); await chip('habits')
await mock({ fix: fix(51.5, 400) }); await menu(/Walk: start/)
check('a weak fix is refused and said on the glasses', (await caps()).left.includes('Weak GPS'), flat((await caps()).left))
await mock({ fix: fix(51.5) }); await menu(/Walk: start/)
await open(`${TODAY}T10:20:00`); await chip('habits')
check('a walk survives reload', (await labels()).includes('Walk: finish'), (await labels()).join(', '))
await mock({ fix: fix(51.506) }); await menu(/Walk: finish/)
const walked = (await get('rhythm.history.v1'))[TODAY]
check('walk distance saved, habit ticked, points dropped', walked.walkM > 600 && walked.habits.includes('h1') && !(await raw('rhythm.walk.v1')), JSON.stringify(walked))
await fresh(); await open(`${TODAY}T10:10:00`); await pg.check('#sun'); await wait(600)
check('sunrise choice is saved without a fix', (await get('rhythm.settings.v1')).sun === true)

// 9. demo, saving, menus, reset
await fresh(); await open(`${TODAY}T10:10:00`); await pg.check('#demo'); await wait(600)
check('demo labelled on glasses and phone', (await caps()).hint.startsWith('DEMO') && await pg.isVisible('#banner') && (await pg.textContent('#previewname')).includes('DEMO'), (await caps()).hint)
await chip('habits'); await event(DOWN); await event(DOWN); await event(TAP, {}, 500)
const ticks = (await get('rhythm.demo.v1'))[TODAY].habits.join()
await pg.click('#save'); await wait(600)
check('saving settings keeps demo ticks', (await get('rhythm.demo.v1'))[TODAY].habits.join() === ticks, ticks)
await pg.uncheck('#demo'); await wait(400)
await fresh({ 'rhythm.history.v1': three }); await open(`${TODAY}T10:10:00`)
await event(LONG, {}, 500); await menu(/Undo skip/); check('a skipped block comes back', (await get('rhythm.history.v1'))[TODAY] === undefined || !(await get('rhythm.history.v1'))[TODAY].skipped.length)
await chip('evening'); await event(TAP, {}, 500); await menu(/Reopen day/); check('a closed day reopens', !(await get('rhythm.history.v1'))[TODAY]?.closed)
await event(DBL); await chip('habits'); await event(TAP, {}, 500); await menu(/^Reset today/)
check('Reset today asks first', (await get('rhythm.history.v1'))[TODAY].habits.length === 1)
await menu(/Confirm reset today/); check('and then resets', !(await get('rhythm.history.v1'))[TODAY]?.habits.length)
await mock({ fix: fix(51.5) }); await pg.check('#sun'); await wait(500); await menu(/Walk: start/)
await pg.click('#reset'); check('phone reset asks twice', !!(await get('rhythm.history.v1'))['2026-12-26'])
await pg.click('#reset'); await wait(900)
const left = await pg.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('rhythm.'))))
check('reset erases every key', !left['rhythm.walk.v1'] && !left['rhythm.sun.v1'] && !left['rhythm.demo.v1'] && left['rhythm.history.v1'] === '{}' && JSON.parse(left['rhythm.settings.v1']).sun === false && JSON.parse(left['rhythm.timer.v1']).state === 'idle', JSON.stringify(left).slice(0, 300))
check('and unticks the switches', !(await pg.isChecked('#sun')) && !(await pg.isChecked('#demo')))

// 10. launch from the glasses menu, phone page, backup
await fresh({}, { mock: { delay: { getLocalStorage: 80 } } }); await pg.goto('about:blank'); await pg.goto(`${test.url}#now=${TODAY}T07:05:00`); await wait(150)
await pg.evaluate(() => window.EvenAppBridge.handleLaunchSource?.('glassesMenu')); await wait(1800)
check('opening from the glasses menu goes to the morning', (await caps()).left.startsWith('Ready'), flat((await caps()).left))
const clipped = await pg.evaluate(() => [...document.querySelectorAll('.line input[type=text]')].filter((i) => i.scrollWidth > i.clientWidth).length)
check('no truncated names at 390 px', clipped === 0 && await pg.evaluate(() => document.documentElement.scrollWidth <= 390), `${clipped}`)
await pg.selectOption('#screen', 'insights'); await event(DBL); await event(DOWN, {}, 600)
check('the preview choice is not overridden', (await pg.inputValue('#screen')) === 'insights')
await pg.click('#export'); const backup = await pg.inputValue('#backup'); check('backup exports', JSON.parse(backup).app === 'rhythm')
await pg.fill('#backup', 'nonsense'); await pg.click('#import'); check('a bad backup is refused', (await pg.textContent('#note')).includes('not a Rhythm backup'))
await pg.click('[aria-label="Remove"]'); await pg.click('#undo'); check('a removed row can be restored', (await pg.locator('#blocks .line').count()) === 11)

if (process.env.SHOTS) { // phone page with demo data, for the docs
  await fresh(); await open(`${TODAY}T14:30:00`); await pg.check('#demo'); await wait(900); await pg.evaluate(() => scrollTo(0, 0)); await wait(200); await pg.screenshot({ path: path.join(process.env.SHOTS, 'phone-page.png') })
}

// 12. widget switches and live walk tracking
await fresh(); await open(`${TODAY}T10:10:00`)
check('live widget is off by default and shares nothing', !(await raw('rhythm.w.state')))
await pg.check('#widget'); await wait(600)
const shared = await get('rhythm.w.state')
check('switching it on writes the shared state', shared?.v === 1 && shared.n === 5 && shared.blocks.length === 11, JSON.stringify(shared)?.slice(0, 200))
await chip('habits'); await event(TAP, {}, 600)
check('a ticked habit reaches the shared state', (await get('rhythm.w.state')).done === 1)
await pg.uncheck('#widget'); await wait(600)
check('switching it off empties it', !(await raw('rhythm.w.state')))
const at = (lat, accuracy = 8) => pg.evaluate((f) => window.EvenAppBridge.handleAppLocationChanged(f), { latitude: lat, longitude: -0.1, accuracy })
await mock({ fix: fix(51.5) }); await menu(/Walk: start/)
check('live location updates start with the walk', await pg.evaluate(() => window.__calls.some((c) => c[0] === 'startAppLocationUpdates')))
await at(51.502); await at(51.5021, 300); await at(51.504); await wait(500)
check('the distance counts up by itself', (await caps()).left.includes('445 m'), flat((await caps()).left))
await mock({ fix: fix(51.506) }); await menu(/Walk: finish/)
check('finishing saves it and stops the updates', (await get('rhythm.history.v1'))[TODAY].walkM > 600 && await pg.evaluate(() => window.__calls.some((c) => c[0] === 'stopAppLocationUpdates')))

// 13. public widget values, written by the release build
await fresh(); await pg.goto(`${release.url}index.html`); await pg.evaluate(() => { localStorage.clear(); localStorage.setItem('rhythm.intro.v1', '1') }); await pg.goto('about:blank'); await pg.goto(`${release.url}index.html`); await wait(1800)
const saved = () => pg.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('rhythm.w.')).map(([k, v]) => [k.slice(9), v])))
let w = await saved()
if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'widget-values-normal.json'), JSON.stringify(w))
check('the release build saves every widget value', ['next', 'stats', 'timer', 'list', 'long', 'heatlabel', 'asof', 'ring', 'heat'].every((k) => k in w) && w.ring.length > 200 && w.heat.length > 200, Object.keys(w).join())
await pg.check('#demo'); await wait(900); w = await saved()
check('demo values are labelled', ['next', 'stats', 'list', 'asof'].every((k) => w[k].startsWith('DEMO')), w.asof)
if (process.env.SHOTS) fs.writeFileSync(path.join(process.env.SHOTS, 'widget-values.json'), JSON.stringify(w))

// 14. ring and temple tags, battery saver, wearing, menus per screen, no coordinates kept
await fresh(); await open(`${TODAY}T10:10:00`)
for (const [src, tag] of [[1, '[R]'], [2, '[Ring]'], [3, '[L]']]) { await event(DOWN, { eventSource: src }, 700); check(`input tag ${tag}`, (await caps()).hint.includes(tag), (await caps()).hint) }
const device = async (d) => { await pg.evaluate((d) => window.EvenAppBridge.handleGlassesStatusChanged({ sn: 'x', connectType: 'connected', ...d }), d); await wait(900) }
await device({ batteryLevel: 9, isCharging: false, isWearing: true })
check('low battery turns on battery saver', (await caps()).right.includes('Battery saver'), flat((await caps()).right))
await device({ batteryLevel: 80, isWearing: true }); check('and off again', !(await caps()).right.includes('Battery saver'))
await chip('break'); await event(DOWN, {}, 500); await event(TAP, {}, 1200)
await device({ isWearing: false }); const paused = (await caps()).left
await wait(2500); check('taking the glasses off pauses the exercise', (await caps()).left === paused && (await caps()).hint.includes('Tap: start'), flat((await caps()).left) + ' / ' + (await caps()).hint)
await device({ isWearing: true }); await wait(1500); check('putting them on resumes it', (await caps()).hint.includes('Tap: pause'), (await caps()).hint)
await event(DBL, {}, 500)
const wanted = { day: 'Start morning', morning: 'Skip step', focus: 'Switch focus/rest', break: 'Eyes', habits: 'Walk: start', evening: 'Next page', insights: 'Breathe now' }
for (const [screen, item] of Object.entries(wanted)) {
  if (screen !== 'day') await chip(screen)
  await wait(400); check(`menu on ${screen}`, (await labels()).some((x) => x.startsWith(item)) && (await labels()).length <= 10, (await labels()).join(', '))
  if (screen !== 'day') await event(DBL, {}, 500)
}
await chip('habits'); await mock({ fix: fix(51.5123) }); await menu(/Walk: start/); await mock({ fix: fix(51.5183) }); await menu(/Walk: finish/)
await pg.check('#sun'); await wait(900)
const everything = await pg.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => k.startsWith('rhythm.'))))
check('after a walk and sunrise, no coordinates are stored', !/51\.51|-0\.1[,}\]]|"lat"|"lon"/.test(everything), everything.match(/.{0,40}(51\.51|"lat").{0,40}/)?.[0])

// 11. release bundle ignores test hooks
await fresh(); await pg.goto(`${release.url}index.html`); await pg.evaluate(() => { localStorage.clear(); localStorage.setItem('rhythm.intro.v1', '1') })
await pg.goto('about:blank'); await pg.goto(`${release.url}#now=2031-01-01T07:00:00&demo=1&log=1`); await wait(1500)
check('release build ignores #demo and #now', !(await caps()).hint.includes('DEMO') && (await get('rhythm.settings.v1')).demo === false && await pg.evaluate(() => window.rhythmStats === undefined), (await caps()).hint)

check('no network beyond its own files', requests.every((u) => u.startsWith(test.url) || u.startsWith(release.url) || u.startsWith('about:') || u.startsWith('data:')))
check('no page errors', !errs.length, errs.join('; '))
console.log(`${fail ? 'FAIL' : 'PASS'} headless ${pass}/${pass + fail}`)
await b.close(); test.s.close(); release.s.close()
process.exit(fail ? 1 : 0)
