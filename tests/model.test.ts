import assert from 'node:assert/strict'
import * as m from '../src/model.ts'
let n = 0, failed = 0
const t = (name: string, fn: () => void) => { try { fn(); n++ } catch (e) { failed++; console.log('FAIL', name, String(e)) } }
const s = m.defaults(), at = (hhmm: string, date = '2026-12-27') => Date.parse(`${date}T${hhmm}:00`)
const full = (): m.Day => m.stamp(s, { ...m.emptyDay(), habits: ['h0', 'h1', 'h2'] })
t('on time keeps durations', () => { const p = m.morningPlan(s, m.emptyDay(), at('07:00')); assert.equal(p.late, 0); assert.deepEqual(p.alloc, [5, 3, 10, 12, 10]); assert.equal(m.clockMins(p.endMin), '07:40') })
t('late trims to fit', () => { const p = m.morningPlan(s, m.emptyDay(), at('07:06')); assert.equal(p.late, 6); assert.equal(p.alloc.reduce((a, b) => a + b), 34) })
t('overrun shows negative time left', () => assert.equal(m.morningPlan(s, { ...m.emptyDay(), stepStart: at('07:00') }, at('07:07')).leftMs, -120000))
t('schedule now/next', () => { const x = m.schedule(s.blocks, at('10:00'), []); assert.equal(x.now?.label, 'Focus'); assert.equal(x.next?.label, 'Break'); assert.equal(x.until, 60) })
t('schedule skip', () => assert.equal(m.schedule(s.blocks, at('10:00'), ['11:00Break']).next?.label, 'Walk'))
t('streak survives an unticked today and breaks on a gap', () => {
  const h = { '2026-12-23': full(), '2026-12-25': full(), '2026-12-26': full() }
  assert.deepEqual(m.streaks(s, h, '2026-12-27'), { current: 2, best: 2 }); assert.equal(m.streaks(s, { ...h, '2026-12-27': full() }, '2026-12-27').current, 3)
  assert.equal(m.streaks(s, h, '2026-12-29').current, 0)
})
t('day keys roll over year and clock changes', () => { assert.equal(m.shiftKey('2026-12-31', 1), '2027-01-01'); assert.equal(m.shiftKey('2026-10-25', 1), '2026-10-26'); assert.equal(m.shiftKey('2027-03-28', 1), '2027-03-29') })
t('timer is correct after a suspension gap', () => {
  let x = m.start(m.newTimer(s), 1000); assert.equal(m.remaining(x, 1000 + 10 * 60000), 15 * 60000); assert.equal(m.settle(x, 1000 + 60000), null)
  assert.equal(m.settle(x, 1000 + 3600e3)?.minutes, 25)
  x = m.pause(x, 1000 + 60000); assert.equal(m.remaining(x, 9e9), 24 * 60000); assert.equal(m.settle(x, 9e9, true)?.minutes, 1)
})
t('demo history builds a streak', () => assert.ok(m.streaks(s, m.demoHistory(s, '2026-12-27'), '2026-12-27').current >= 8))
t('insights leave today out of the averages', () => {
  const d = m.stamp(s, { ...m.emptyDay(), habits: ['h0', 'h1', 'h2', 'h3', 'h4'], focus: 50 })
  const x = m.insights(s, { '2026-12-27': d, '2026-12-26': d, '2026-12-19': m.stamp(s, { ...d, habits: ['h0'] }) }, '2026-12-27')
  assert.equal(x.week, 100); assert.equal(x.trend, 80); assert.equal(x.total, 150); assert.equal(x.days, 9)
})
t('smart open picks the screen for the time', () => {
  const day = m.emptyDay(), idle = { state: 'idle' }
  assert.equal(m.smartScreen(s, day, idle, at('07:05')), 'morning'); assert.equal(m.smartScreen(s, day, idle, at('14:00')), 'day')
  assert.equal(m.smartScreen(s, day, idle, at('22:00')), 'evening'); assert.equal(m.smartScreen(s, day, { state: 'run' }, at('07:05')), 'focus')
})
console.log(`${failed ? 'FAIL' : 'PASS'} model ${n}/${n + failed}`)
if (failed) process.exit(1)
