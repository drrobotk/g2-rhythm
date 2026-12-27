// Every caption, in every screen state, with the widest allowed names, must fit its box (no scrollbars, no wrapping).
import { getTextWidth } from '@evenrealities/pretext'
import * as m from '../src/model.ts'
import { captions } from '../src/captions.ts'
import { type View } from '../src/render.ts'
const wide = 'WWWWWWWWWWWWWW'
const s = m.defaults()
s.blocks.forEach((b) => (b.label = wide)); s.steps.forEach((x) => (x.label = wide)); s.habits.forEach((x) => (x.label = wide)); s.presets = [{ focus: 180, rest: 60 }]; s.sessionGoal = 12
const full = { ...m.emptyDay(), habits: s.habits.map((h) => h.id), focus: 999, breaks: 99 }
const BOX = { left: [372, 3], right: [180, 3], hint: [500, 1] } as const
let states = 0, bad: string[] = [], widest = 0
const at = (t: string) => Date.parse(`2026-12-27T${t}:00`)
const brk = { mode: 'stretch', run: false, since: at('10:00'), elapsed: 0, got: 4, done: false, dir: 0, guided: null, x: 0, y: 0, inRing: 0 } as View['brk']
for (const screen of ['day', 'morning', 'focus', 'break', 'habits', 'evening', 'insights', 'intro'] as const)
for (const now of ['06:00', '07:06', '07:39', '08:35', '10:00', '22:59', '23:50'].map(at))
for (const extra of [{}, { name: 'Wwwwwwwwwwww', battery: 9, sun: { rise: at('08:05'), set: at('15:55') }, overlay: true, mic: { on: true, heard: 999, now: true }, walk: { at: { lat: 0, lon: 0 }, total: 99999, since: 0 } }, { banner: 'Focus done: see menu', walkNote: 'Weak GPS: try again', mic: { on: false, heard: 0, now: false, failed: true } }])
for (const demo of [false, true])
for (const day of [m.emptyDay(), full, { ...m.emptyDay(), stepStart: at('03:00'), runStart: at('03:00') }, { ...m.emptyDay(), done: s.steps.map((x) => x.id), runStart: at('00:00'), finishedAt: at('23:59'), closed: true }])
for (const chip of [0, 5])
for (const timer of (['idle', 'run', 'paused', 'done'] as const).flatMap((state) => (['focus', 'rest'] as const).map((mode) => ({ ...m.newTimer(s, 0, mode), state, endAt: now + 10800e3 }))))
for (const b of (['stretch', 'eyes', 'breathe'] as const).flatMap((mode) => [{}, { run: true }, { run: true, guided: true, dir: 1 }, { run: true, guided: false, dir: 3 }, { done: true }].map((o) => ({ ...brk, mode, ...o }))))
for (const [heat, page] of [[false, 0], [true, 1]] as const) {
  if (screen !== 'focus' && timer !== undefined && (timer.state !== 'idle' || timer.mode !== 'focus')) continue
  if (screen !== 'break' && (b.mode !== 'stretch' || b.run || b.done)) continue
  const hist = { '2026-12-26': full, '2026-12-27': day }
  m.setHour12('name' in extra)
  const c = captions({ ...extra, screen, now, s: { ...s, demo }, day, hist, meta: { best: 9999 }, chip, pulse: 0, burst: 0, timer, brk: b, row: 0, heat, page, card: page } as View)
  if (demo && !c.hint.includes('DEMO')) bad.push(`${screen} demo hint without DEMO`)
  c.hint += '  [Ring]' // the input tag is appended when sending
  states++
  for (const k of ['left', 'right', 'hint'] as const) {
    const lines = c[k].split('\n'), [px, max] = BOX[k]
    for (const l of lines) { const w = getTextWidth(l); widest = Math.max(widest, w / px); if (w > px) bad.push(`${screen} ${k} ${w}px>${px}: ${l}`); if (/[^\x20-\x7e]/.test(l)) bad.push(`glyph ${l}`) }
    if (lines.length > max) bad.push(`${screen} ${k} ${lines.length} lines: ${lines.join(' / ')}`)
  }
}
const uniq = [...new Set(bad)]
console.log(uniq.slice(0, 15).join('\n'))
console.log(`${uniq.length ? 'FAIL' : 'PASS'} caption fit: ${states} states, fullest line ${Math.round(widest * 100)}% of its box`)
process.exit(uniq.length ? 1 : 0)
