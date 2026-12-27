// The cases that broke earlier versions: clock changes, midnight, stale data, broken storage.
process.env.TZ = 'Europe/London'
import assert from 'node:assert/strict'
const m = await import('../src/model.ts')
const { createStore } = await import('../src/store.ts')
const { captions } = await import('../src/captions.ts')
let n = 0, failed = 0
const t = async (name: string, fn: () => void | Promise<void>) => { try { await fn(); n++ } catch (e) { failed++; console.log('FAIL', name, String(e)) } }
const s = m.defaults(), at = (hhmm: string, date = '2026-12-27') => Date.parse(`${date}T${hhmm}:00`)
const full = () => m.stamp(s, { ...m.emptyDay(), habits: ['h0', 'h1', 'h2'] })

await t('clock change: 09:30 on 28/03/2027 is inside the 09:00 block', () => { assert.equal(m.schedule(s.blocks, at('09:30', '2027-03-28'), []).now?.label, 'Focus'); assert.equal(m.schedule(s.blocks, at('09:30', '2026-10-25'), []).now?.label, 'Focus') })
await t('a block running past midnight still shows', () => {
  const blocks = [{ id: 'z', time: '23:30', label: 'Sleep', mins: 480 }, { id: 'w', time: '07:30', label: 'Wake', mins: 30 }]
  assert.equal(m.schedule(blocks, at('00:10'), []).now?.label, 'Sleep'); assert.equal(m.schedule(blocks, at('07:40'), []).now?.label, 'Wake'); assert.equal(m.schedule(blocks, at('07:25'), []).now?.label, 'Sleep')
})
await t('an early block does not move the morning finish', () => {
  const x = m.repairSettings({ ...s, blocks: [...s.blocks, { id: 'g', time: '05:30', label: 'Gym', mins: 30 }] })
  assert.equal(m.morningPlan(x, m.emptyDay(), at('07:00')).endMin, 460)
})
await t('trimmed minutes add up to the time left', () => {
  for (let min = 1; min <= 20; min++) { const p = m.morningPlan(s, m.emptyDay(), at(`07:${String(min).padStart(2, '0')}`)); assert.equal(p.alloc.reduce((a, b) => a + b), 40 - min, `at +${min}`) }
})
await t('past the finish: full lengths, and it says so', () => {
  for (const time of ['07:45', '08:39', '08:41', '14:00']) { const p = m.morningPlan(s, m.emptyDay(), at(time)); assert.deepEqual(p.alloc, [5, 3, 10, 12, 10]); assert.equal(p.past, true); assert.equal(p.late, 0) }
  assert.equal(m.morningPlan(s, m.emptyDay(), at('07:20')).past, false); assert.equal(m.morningPlan(s, m.emptyDay(), at('07:21')).past, true)
})
await t('a timer that ran out days ago is stale and credited to its own day', () => {
  const x = m.start(m.newTimer(s), at('10:00', '2026-12-24')), r = m.settle(x, at('09:00'))!
  assert.equal(r.stale, true); assert.equal(r.date, '2026-12-24'); assert.equal(r.minutes, 25)
})
await t('a session over midnight belongs to the day it started', () => assert.equal(m.settle(m.start(m.newTimer(s), at('23:50', '2026-12-26')), at('00:20'))!.date, '2026-12-26'))
await t('pausing keeps the start date', () => { const x = m.pause(m.start(m.newTimer(s), at('23:50', '2026-12-26')), at('23:55', '2026-12-26')); assert.equal(m.settle(m.start(x, at('08:00')), at('09:00'))!.date, '2026-12-26') })
await t('a streak longer than the 120 days kept survives pruning', () => {
  let h: Record<string, ReturnType<typeof full>> = {}, meta = { best: 0 } as Parameters<typeof m.prune>[3]
  let day = '2026-01-01'
  for (let i = 0; i < 400; i++) { h[day] = full(); const p = m.prune(s, h, day, meta); h = p.h; meta = p.meta; day = m.shiftKey(day, 1) }
  const last = m.shiftKey(day, -1)
  assert.ok(Object.keys(h).length <= 121); assert.deepEqual(m.streaks(s, h, last, meta), { current: 400, best: 400 })
})
await t('adding habits does not un-count past days', () => {
  const h = { '2026-12-25': full(), '2026-12-26': full() }, more = { ...s, habits: [...s.habits, { id: 'n1', label: 'A' }, { id: 'n2', label: 'B' }, { id: 'n3', label: 'C' }] }
  assert.equal(m.streaks(more, h, '2026-12-27').current, 2); assert.equal(m.fraction(more, h['2026-12-25']), 0.6)
})
await t('bad stored data is repaired into something usable', () => {
  for (const bad of [null, 5, 'x', [], {}, { presets: [] }, { habits: null, blocks: 'no', steps: [null, {}] }, { blocks: [{ time: '99:99', label: 'x' }] }]) {
    const x = m.repairSettings(bad); assert.equal(m.validate(x), '', JSON.stringify(bad)); assert.ok(x.presets.length && x.habits.length && x.blocks.length && x.steps.length)
  }
  const d = m.repairDay({}); assert.deepEqual(d.habits, []); assert.equal(d.focus, 0); assert.deepEqual(m.repairHistory({ '2026-12-27': null, junk: 1 }), { '2026-12-27': m.emptyDay() })
  assert.equal(m.repairTimer({ state: 'run' }, s).state, 'idle'); assert.equal(m.repairSun({ rise: 'x' }), null); assert.equal(m.repairWalk({ at: {} }, 0), null)
  const twins = m.repairSettings({ habits: [{ id: 'a', label: 'x' }, { id: 'a', label: 'y' }] }); assert.notEqual(twins.habits[0].id, twins.habits[1].id)
})
await t('duplicate times, duplicate names and odd characters are rejected', () => {
  assert.ok(m.validate({ ...s, blocks: [s.blocks[0], { ...s.blocks[1], time: s.blocks[0].time }] }))
  assert.ok(m.validate({ ...s, habits: [{ id: 'a', label: 'Read' }, { id: 'b', label: 'read' }] }))
  assert.ok(m.validate({ ...s, habits: [{ id: 'a', label: 'Save £5' }] }))
})
const host = (data: Record<string, string>, opts: { fail?: Set<string>; hang?: Set<string>; refuse?: boolean } = {}) => ({
  data, get: (k: string) => opts.hang?.has(k) ? new Promise<string>(() => {}) : opts.fail?.has(k) ? Promise.reject(new Error('read')) : Promise.resolve(data[k] ?? ''),
  set: async (k: string, v: string) => { if (opts.refuse) return false; data[k] = v; return true },
})
await t('a key that cannot be read is never written', async () => {
  for (const mode of ['fail', 'hang'] as const) {
    const h = host({ k: '{"a":1}' }, { [mode]: new Set(['k']) }), st = createStore(h, 30)
    assert.deepEqual(await st.read('k', {}), {}); await st.write('k', '{}'); assert.equal(h.data.k, '{"a":1}')
  }
})
await t('damaged data is copied before anything replaces it', async () => {
  const h = host({ k: '{"a":' }), st = createStore(h, 30); await st.read('k', {}); assert.equal(h.data['k.bak'], '{"a":'); await st.write('k', '{}'); assert.equal(h.data.k, '{}')
})
await t('a failed save is retried with the same value', async () => {
  const opts = { refuse: true }, h = host({}, opts), seen: string[] = [], st = createStore(h, 30, (x) => seen.push(x))
  assert.equal(await st.write('k', '1'), false); assert.ok(seen.length); opts.refuse = false; assert.equal(await st.write('k', '1'), true); assert.equal(h.data.k, '1')
})
await t('demo captions say DEMO on every screen', () => {
  const day = m.emptyDay(), base = { now: at('07:10'), s: { ...s, demo: true }, day, hist: { '2026-12-27': day }, meta: { best: 0 }, chip: 0, pulse: 0, burst: 0, timer: m.newTimer(s), row: 0, heat: false, page: 0, card: 0, brk: { mode: 'stretch' as const, run: false, since: 0, elapsed: 0, got: 0, done: false, dir: 0, guided: null, x: 0, y: 0, inRing: 0 } }
  for (const screen of ['day', 'morning', 'focus', 'break', 'habits', 'evening', 'insights', 'intro'] as const) for (const extra of [{}, { banner: 'Focus done: see menu' }, { heat: true, page: 1 }]) assert.match(captions({ ...base, ...extra, screen }).hint, /DEMO/, screen)
})
console.log(`${failed ? 'FAIL' : 'PASS'} hostile ${n}/${n + failed}`)
if (failed) process.exit(1)
