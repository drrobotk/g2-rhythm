import assert from 'node:assert/strict'
import { newBreath, hear, rms, sunTimes, metres } from '../src/sensors.ts'
let n = 0
const t = (name: string, fn: () => void) => { try { fn(); n++ } catch (e) { console.log('FAIL', name); throw e } }
const tone = (amp: number, ms = 100) => { const out = new Uint8Array(ms * 32); let seed = 1; for (let i = 0; i < ms * 16; i++) { seed = (seed * 16807) % 2147483647; const v = Math.round((seed / 2147483647 * 2 - 1) * amp * 32767) & 0xffff; out[2 * i] = v & 255; out[2 * i + 1] = v >> 8 } return out }
const feed = (frames: Uint8Array[]) => frames.reduce((b, f) => hear(b, f), newBreath())
t('rms of silence and of noise', () => { assert.equal(rms(new Uint8Array(320)), 0); assert.ok(Math.abs(rms(tone(0.3)) - 0.3 / Math.sqrt(3)) < 0.02) })
t('quiet room hears nothing', () => assert.equal(feed(Array(20).fill(tone(0.005))).heard, false))
t('a sustained exhale is heard', () => assert.equal(feed([...Array(10).fill(tone(0.005)), ...Array(5).fill(tone(0.1))]).heard, true))
t('a short click is ignored', () => assert.equal(feed([...Array(10).fill(tone(0.005)), tone(0.3), tone(0.005)]).heard, false))
t('London sunrise on 21 June and 21 December', () => {
  const hm = (ms: number) => new Date(ms).toISOString().slice(11, 16), near = (a: string, b: string) => Math.abs(Number(a.slice(0, 2)) * 60 + Number(a.slice(3)) - Number(b.slice(0, 2)) * 60 - Number(b.slice(3))) <= 4
  const june = sunTimes(Date.parse('2026-06-21T12:00:00Z'), 51.5074, -0.1278)!, dec = sunTimes(Date.parse('2026-12-21T12:00:00Z'), 51.5074, -0.1278)!
  assert.ok(near(hm(june.rise), '03:43'), hm(june.rise)); assert.ok(near(hm(june.set), '20:21'), hm(june.set))
  assert.ok(near(hm(dec.rise), '08:04'), hm(dec.rise)); assert.ok(near(hm(dec.set), '15:54'), hm(dec.set))
})
t('polar night has no sunrise', () => assert.equal(sunTimes(Date.parse('2026-12-21T12:00:00Z'), 80, 0), null))
t('London to Paris is about 344 km', () => assert.ok(Math.abs(metres({ lat: 51.5074, lon: -0.1278 }, { lat: 48.8566, lon: 2.3522 }) - 343500) < 1500))
console.log(`PASS sensors ${n}/7`)
