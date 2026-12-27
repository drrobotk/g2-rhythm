// Widget data and alerts, through the real HTTP server.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
process.env.STATE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rhythm-'))
const m = await import('../src/model.ts')
const { widgetState } = await import('../src/widget.ts')
const { parse, view, alerts } = await import('../server/view.ts')
const { server } = await import('../server/server.ts')
let n = 0, failed = 0
const t = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); n++ } catch (e) { failed++; console.log('FAIL', name, String(e)) } }
const s = { ...m.defaults(), alertBlocks: true, alertHabits: true }, at = (iso: string) => Date.parse(iso)
const share = (now: number, timer = m.newTimer(s), day = m.emptyDay(), settings = s) => widgetState(settings, day, {}, { best: 0 }, timer, now, 'Europe/London')

await t('widget shows now, next, habits and pictures', () => {
  const now = at('2026-12-27T10:10:00Z'), v = view(parse(share(now))!, now)
  assert.equal(v.head, 'Now: Focus\nNext 11:00 Break'); assert.equal(v.habits, 'Habits 0/5\nStreak 0d')
  for (const k of ['ring', 'bar'] as const) assert.equal(Buffer.from(v[k], 'base64').subarray(1, 4).toString(), 'PNG')
  assert.ok(JSON.stringify(v).length < 200_000)
})
await t('it uses the time zone of the phone, not of the server', () => { const now = at('2027-07-01T09:10:00Z'); assert.match(view(parse(share(now))!, now).asof, /10:10/) })
await t('a new day starts empty, and the streak survives only after a counted day', () => {
  const day = m.stamp(s, { ...m.emptyDay(), habits: ['h0', 'h1', 'h2'] }), x = parse(widgetState(s, day, { '2026-12-27': day }, { best: 0 }, m.newTimer(s), at('2026-12-27T21:00:00Z'), 'Europe/London'))!
  assert.match(view(x, at('2026-12-28T09:00:00Z')).habits, /0\/5\nStreak 1d/); assert.match(view(x, at('2026-12-30T09:00:00Z')).habits, /Streak 0d/)
})
await t('alerts: timer end, block start, evening habits; none in demo', () => {
  const start = at('2026-12-27T10:00:00Z'), x = parse(share(start, m.start(m.newTimer(s), start)))!
  assert.deepEqual(alerts(x, start + 60000), []); assert.equal(alerts(x, start + 26 * 60000)[0].title, 'Focus done'); assert.equal(alerts(x, start + 2 * 3600e3).length, 0)
  assert.equal(alerts(parse(share(start))!, at('2026-12-27T11:02:00Z'))[0].title, 'Break')
  assert.ok(alerts(parse(share(start))!, at('2026-12-27T20:30:00Z')).some((a) => a.title === 'Keep your streak'))
  assert.equal(alerts(parse(share(start, m.start(m.newTimer(s), start), m.emptyDay(), { ...s, demo: true }))!, start + 26 * 60000).length, 0)
})
await t('rubbish is refused', () => { for (const bad of ['', 'x', '{}', 'null', '{"v":1}']) assert.equal(parse(bad), null) })
await t('server: data, then each alert once, then quiet after acknowledgement', async () => {
  await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok))
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`, head = { 'content-type': 'application/json', 'x-evenhub-recipient-id': 'r1' }
  const post = async (p: string, body: unknown, headers = head) => { const r = await fetch(url + p, { method: 'POST', headers, body: JSON.stringify(body) }); return { code: r.status, json: await r.json() as Record<string, any> } }
  assert.deepEqual((await post('/notify', { receivedIds: [] })).json, {}) // unknown recipient
  const now = Date.now(), done = { ...m.start(m.newTimer(s), now - 26 * 60000) }, quiet = { ...s, alertBlocks: false, alertHabits: false }
  assert.ok((await post('/widget', { state: share(now, done, m.emptyDay(), quiet) })).json.head)
  const first = (await post('/notify', { receivedIds: [] })).json.notification
  assert.equal(first.title, 'Focus done'); assert.equal((await post('/notify', { receivedIds: [] })).json.notification.id, first.id)
  assert.deepEqual((await post('/notify', { receivedIds: [first.id] })).json, {}); assert.deepEqual((await post('/notify', { receivedIds: [] })).json, {})
  assert.equal((await post('/widget', { state: 'x' })).code, 400); assert.equal((await post('/widget', { state: 'x'.repeat(9000) })).code, 413)
  server.close()
})
await t('public widget values: day-stamped, DEMO on every text, short', async () => {
  const { widgetValues } = await import('../src/widget.ts')
  const now = at('2026-12-27T10:10:00Z')
  const v = widgetValues(s, m.emptyDay(), {}, { best: 0 }, m.newTimer(s), now)
  assert.match(v.next, /At 10:10: Focus\nThen 11:00 Break/); assert.match(v.stats, /^Sun habits 0\/5/); assert.match(v.asof, /saved Sun 27\/12 10:10/)
  const d = widgetValues({ ...s, demo: true }, m.emptyDay(), {}, { best: 0 }, m.newTimer(s), now)
  for (const [k, text] of Object.entries(d)) for (const line of text.split('\n')) assert.ok(line.startsWith('DEMO'), `${k}: ${line}`)
  for (const text of Object.values(d)) assert.ok(Buffer.byteLength(text) < 512)
})
console.log(`${failed ? 'FAIL' : 'PASS'} widget ${n}/${n + failed}`)
process.exit(failed ? 1 : 0)
