/// <reference types="vite/client" />
declare const __WIDGET__: boolean
// Glasses side: state, gestures, one serial send queue. Every duration comes from timestamps.
import { waitForEvenAppBridge, OsEventTypeList as Ev, ImuReportPace, StartUpPageCreateResult, AudioInputSource, AppLocationAccuracy, type EvenAppBridge } from '@evenrealities/even_hub_sdk'
import * as m from './model.ts'
import { createStore, timeout } from './store.ts'
import { widgetState, widgetValues } from './widget.ts'
import { render, quantise, ring, heat, breath, brkSecs, CHIPS, MODES, VEC, EYES_S, HOLD_S, CARDS, BREATHE, type View, type Brk } from './render.ts'
import { captions } from './captions.ts'
import { initPhone } from './phone.ts'
import { newBreath, hear, sunTimes, metres } from './sensors.ts'

// Accelerometer axes are undocumented: flip or swap here after a real-glasses check.
const IMU = { lr: { axis: 'x' as 'x' | 'y' | 'z', sign: 1 }, ud: { axis: 'y' as 'x' | 'y' | 'z', sign: 1 }, full: 0.5 }
const K = { settings: 'rhythm.settings.v1', history: 'rhythm.history.v1', demo: 'rhythm.demo.v1', timer: 'rhythm.timer.v1', sun: 'rhythm.sun.v1', walk: 'rhythm.walk.v1', meta: 'rhythm.meta.v1', intro: 'rhythm.intro.v1', shared: 'rhythm.w.state' }
const WIDGET_KEYS = ['next', 'stats', 'timer', 'list', 'long', 'heatlabel', 'asof', 'ring', 'heat'].map((n) => `rhythm.w.${n}`)
const zone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/London'

// Test hooks exist only in a VITE_RHYTHM_TEST=1 build. The release build compiles them away.
const TEST = import.meta.env.VITE_RHYTHM_TEST === '1'
const param = (k: string) => (TEST ? new URLSearchParams(location.hash.slice(1)).get(k) : null)
const offset = TEST && param('now') ? Date.parse(param('now')!) - Date.now() : 0
const now = () => Date.now() + offset
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

let bridge: EvenAppBridge
let store: ReturnType<typeof createStore>
let settings = m.defaults()
let real: m.History = {}, demo: m.History = {}, meta: m.Meta = { best: 0 }, timer = m.newTimer(settings)
let sun: m.Sun | null = null, walk: m.Walk | null = null
const freshBrk = (mode: Brk['mode']): Brk => ({ mode, run: false, since: 0, elapsed: 0, got: 0, done: false, dir: 0, guided: null, x: 0, y: 0, inRing: 0 })
const freshUi = () => ({ screen: 'day' as View['screen'], chip: 0, pulse: 6, burst: 0, row: 0, heat: false, page: 0, card: 0, brk: freshBrk('stretch'), intro: 1, party: 0 })
let ui = freshUi()
let loaded = false, introSeen = true, worn = true, autoPaused = false, away = false, menuOpen = 0, launch = ''
// Sensed state. The name and audio are never written anywhere.
let device: { battery?: number; charging?: boolean } = {}
let name = '', country = '', source = '', sourceUntil = 0, problem = ''
let mic = { on: false, heard: 0, now: false, until: 0, failed: false }, breathState = newBreath()
let note = '', noteUntil = 0, walkNote = '', walkNoteUntil = 0, unseen = '', confirmReset = 0
const saver = () => device.battery !== undefined && device.battery < 20 && !device.charging
const overlayOn = () => ui.screen === 'focus' && (timer.state === 'run' || timer.state === 'paused')

const hist = () => (settings.demo ? demo : real)
const today = () => m.dateKey(now())
const day = (key = today()) => (hist()[key] ??= m.emptyDay())
const banner = () => (Date.now() < noteUntil ? note : unseen && ui.screen !== 'focus' ? `${unseen}: ${ui.screen === 'day' ? 'tap to view' : 'see menu'}` : '')
const view = (over: Partial<View> = {}): View => ({
  ...ui, now: now(), s: settings, day: day(), hist: hist(), meta, timer, name, battery: device.battery, charging: device.charging,
  sun: sun?.date === today() ? sun : undefined, overlay: overlayOn(), mic, walk, walkNote: Date.now() < walkNoteUntil ? walkNote : '', banner: banner(), ...over,
})
function say(text: string, ms = 5000) { note = text; noteUntil = Date.now() + ms }

// ---- storage ----
const recorded = (h: m.History) => JSON.stringify(Object.fromEntries(Object.entries(h).filter(([, d]) => !m.isEmptyDay(d)))) // untouched days are not saved
let saving: Promise<unknown> = Promise.resolve()
function save() {
  if (!loaded) return saving
  saving = saving.then(async () => {
    const p = m.prune(settings, real, today(), meta); real = p.h; meta = p.meta
    await store.write(K.settings, JSON.stringify(settings))
    await store.write(K.history, recorded(real))
    await store.write(K.meta, JSON.stringify(meta))
    await store.write(K.demo, settings.demo ? recorded(demo) : '')
    await store.write(K.timer, JSON.stringify(timer))
    await store.write(K.sun, sun ? JSON.stringify(sun) : '')
    await store.write(K.walk, walk ? JSON.stringify(walk) : '')
    // Empty unless the widget is switched on, so nothing is sent otherwise.
    if (__WIDGET__) await store.write(K.shared, settings.widget ? widgetState(settings, day(), hist(), meta, timer, now(), zone()) : '')
    else await saveWidget()
  }).catch((e) => trouble(`Saving failed: ${String(e)}`))
  return saving
}
// ---- public widget: finished texts and two small pictures, saved on the phone ----
function picture(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d', { willReadFrequently: true })!
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h); paint(c); quantise(c, w, h)
  return cv.toDataURL('image/png').split(',')[1]
}
async function saveWidget() {
  const d = day(), values: Record<string, string> = widgetValues(settings, d, hist(), meta, timer, now())
  const pct = m.completion(settings, d)
  values.ring = picture(100, 100, (c) => { ring(c, 50, 50, 42, pct / 100, 10); c.fillStyle = '#fff'; c.font = '800 24px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(`${pct}%`, 50, 52) })
  values.heat = picture(232, 136, (c) => heat(c, settings, hist(), today(), 2, 2))
  for (const [k, v] of Object.entries(values)) await store.write(`rhythm.w.${k}`, v)
}
function trouble(text: string) { problem = text; console.warn(text); preview() }
async function load() {
  settings = m.repairSettings(await store.read(K.settings, {}))
  real = m.repairHistory(await store.read(K.history, {}))
  demo = m.repairHistory(await store.read(K.demo, {}))
  meta = m.repairMeta(await store.read(K.meta, {}))
  timer = m.repairTimer(await store.read(K.timer, null), settings)
  sun = m.repairSun(await store.read(K.sun, null))
  walk = m.repairWalk(await store.read(K.walk, null), now())
  introSeen = (await store.read(K.intro, 0)) === 1
  if (param('demo')) settings.demo = true
  if (settings.demo && !Object.keys(demo).length) demo = m.demoHistory(settings, today())
  for (const h of [real, demo]) for (const d of Object.values(h)) if (d.n === undefined && d.habits.length) m.stamp(settings, d) // older data: snapshot once
  m.setHour12(m.uses12h(settings.clock, country))
}

// ---- settings actions used by the phone page ----
async function locateSun() {
  save() // the choice is kept even when no fix arrives
  if (!settings.sun) { sun = null; save(); draw(); return 'Sunrise is off.' }
  if (sun?.date === today()) return `Sunrise ${m.clock(sun.rise)}.`
  sunTried = Date.now()
  const fix = await timeout(bridge.getAppLocation({ accuracy: AppLocationAccuracy.Low, timeoutMs: 6000 }), 8000, null)
  const times = fix && sunTimes(now(), fix.latitude, fix.longitude)
  if (!times) return 'No location fix yet, so sunrise stays hidden.'
  sun = { date: today(), ...times }; save(); draw()
  return `Sunrise ${m.clock(times.rise)}.`
}
function setDemo(on: boolean) { settings.demo = on; demo = on ? m.demoHistory(settings, today()) : {}; ui.row = 0; save(); draw() }
function apply(next: m.Settings) { // saving never touches history, demo ticks included
  settings = m.repairSettings(next)
  if (timer.state === 'idle') timer = m.newTimer(settings, timer.preset, timer.mode)
  ui.row = 0; m.setHour12(m.uses12h(settings.clock, country))
  const d = hist()[today()]; if (d?.habits.length) m.stamp(settings, d)
  if (!settings.sun) sun = null
  save(); draw()
}
async function resetAll() {
  stopBreak(); void setMic(false); track(false)
  settings = m.defaults(); real = {}; demo = {}; meta = { best: 0 }; timer = m.newTimer(settings); sun = null; walk = null
  ui = freshUi(); note = unseen = walkNote = problem = ''; noteUntil = confirmReset = 0
  m.setHour12(m.uses12h(settings.clock, country))
  store.unlock()
  for (const k of [...Object.values(K), ...WIDGET_KEYS]) await store.write(`${k}.bak`, '')
  await store.write(K.intro, '1')
  await save(); draw()
}
function restoreSkipped() { day().skipped = []; save(); draw() }
const exportData = () => JSON.stringify({ app: 'rhythm', version: 1, settings, history: JSON.parse(recorded(real)), meta })
function importData(text: string) {
  let data: { app?: string; settings?: unknown; history?: unknown; meta?: unknown }
  try { data = JSON.parse(text) } catch { return 'That is not a Rhythm backup.' }
  if (data?.app !== 'rhythm') return 'That is not a Rhythm backup.'
  store.unlock(); real = m.repairHistory(data.history); meta = m.repairMeta(data.meta); apply(m.repairSettings(data.settings))
  return 'Backup restored.'
}

// ---- send queue: two image tiles + three text boxes, strictly one write at a time ----
const stage = document.createElement('canvas'); stage.width = 576; stage.height = 144
const sctx = stage.getContext('2d', { willReadFrequently: true })!
const tile = document.createElement('canvas'); tile.width = 288; tile.height = 144
const TEXT = [{ containerID: 3, containerName: 'left', xPosition: 0, yPosition: 144, width: 384, height: 108 }, { containerID: 4, containerName: 'right', xPosition: 384, yPosition: 144, width: 192, height: 108 }, { containerID: 5, containerName: 'hint', xPosition: 0, yPosition: 252, width: 576, height: 36 }]
let pageSig = '', sentClock = '', sentImg: number[] = [], sentText: string[] = [], sending = false, dirty = false, ready = false, creating = false, lastImage = 0, streak = 0, holdUntil = 0
const stats = { images: 0, texts: 0, coalesced: 0, minGap: 1e9, failed: 0, results: {} as Record<string, number> }
const forget = () => { sentImg = []; sentText = []; sentClock = '' }

// The SDK menu has no sub-items or ticks, so state lives in the labels.
type Item = [string, () => void]
function menuItems(): Item[] {
  const home: Item = ['Today home', () => go('day')], tickHabit: Item = ['Tick next habit', tickNext], focusItem: Item = ['Start focus', startFocus]
  const seeTimer: Item[] = unseen && ui.screen !== 'focus' ? [['View timer', () => go('focus')]] : []
  const turn: Item = ['Next page', () => input('down')]
  switch (ui.screen) {
    case 'intro': return [['Skip intro', leaveIntro]]
    case 'day': return [['Start morning', () => go('morning')], focusItem, ['Take a break', () => go('break')], tickHabit, ['Evening review', () => go('evening')], ['Skip next block', () => input('long')], ...(day().skipped.length ? [['Undo skip', undoSkip] as Item] : []), ...seeTimer]
    case 'morning': return [['Skip step', () => input('long')], ['Undo step', () => input('up')], ['Restart sequence', restartMorning], ...seeTimer, home]
    case 'focus': return overlayOn()
      ? [[timer.state === 'run' ? 'Pause' : 'Resume', () => input('tap')], ['End session', () => input('long')], home]
      : [...settings.presets.map((p, i): Item => [`Preset ${p.focus}/${p.rest}${i === timer.preset ? ' (on)' : ''}`, () => { timer = m.newTimer(settings, i, timer.mode); save(); draw() }]), ['Switch focus/rest', switchMode], home]
    case 'break': return [...MODES.map((x): Item => [`${x[0].toUpperCase()}${x.slice(1)}${x === ui.brk.mode ? ' (on)' : ''}`, () => setMode(x)]),
      ...(ui.brk.mode === 'breathe' ? [[mic.on ? 'Breath mic: turn off' : 'Breath mic: turn on', () => void setMic(!micWant)] as Item] : []),
      ...(ui.brk.mode === 'stretch' && ui.brk.guided !== null ? [['Recalibrate motion', recalibrate] as Item] : []), ...seeTimer, home]
    case 'habits': return [[ui.heat ? 'Show list' : 'Show calendar', () => { ui.heat = !ui.heat; draw() }], [Date.now() < confirmReset ? 'Confirm reset today' : 'Reset today', resetToday],
      ...(walk ? [['Walk: mark point', () => void walkStep('mark')], ['Walk: finish', () => void walkStep('end')], ['Walk: cancel', () => { walk = null; track(false); save(); draw() }]] as Item[] : [['Walk: start', () => void walkStep('start')] as Item]), ...seeTimer, home]
    case 'evening': return [turn, ...(day().closed ? [['Reopen day', () => input('long')] as Item] : []), tickHabit, focusItem, ['Breathe now', breatheNow], ...seeTimer, home]
    default: return [turn, tickHabit, focusItem, ['Breathe now', breatheNow], ...seeTimer, home]
  }
}
const clockText = () => m.mmss(m.remaining(timer, now()))
const hintTag = (hint: string) => (source && Date.now() < sourceUntil ? `${hint}  [${source}]` : hint)
function page() {
  const cap = loaded ? captions(view()) : { left: 'Rhythm\nStarting...', right: '', hint: '' }, words = [cap.left, cap.right, cap.hint], over = loaded && overlayOn()
  const look = [{ textColor: 4, borderWidth: 1, borderColor: 5, borderRadius: 8, paddingLength: 4 }, { textColor: 3, borderWidth: 1, borderColor: 3, borderRadius: 8, paddingLength: 4 }, { textColor: 2, paddingLength: 4 }]
  const images = [0, 1].map((i) => ({ containerID: i + 1, containerName: `stage${i}`, xPosition: i * 288, yPosition: 0, width: 288, height: 144, zOrderIndex: i + 1 }))
  const texts = TEXT.map((t, i) => ({ ...t, ...look[i], content: words[i], isEventCapture: i === 0 ? 1 : 0, zOrderIndex: i + 3 }))
  if (over) texts.push({ containerID: 6, containerName: 'clock', xPosition: 112, yPosition: 52, width: 74, height: 40, textColor: 4, paddingLength: 6, content: clockText(), isEventCapture: 0, zOrderIndex: 6 } as never)
  return { containerTotalNum: images.length + texts.length, imageObject: images, textObject: texts, menuObject: { menuItems: (loaded ? menuItems() : [['Starting...']]).map(([itemName], i) => ({ itemName, itemID: i + 1 })) } }
}
const signature = () => JSON.stringify([overlayOn(), menuItems().map(([n]) => n)])

async function createPage() {
  if (creating || ready) return
  creating = true
  for (let i = 0; i < 4 && !ready; i++) {
    const p = page() as never
    ready = (await timeout(bridge.createStartUpPageContainer(p) as Promise<unknown>, 3000, -1)) === StartUpPageCreateResult.success
    if (!ready) ready = (await timeout(bridge.rebuildPageContainer(p), 3000, false)) === true
    if (!ready) { console.warn('startup page refused'); await sleep(2000) }
  }
  creating = false; pageSig = ''; forget()
  if (ready && loaded) draw()
}
const hashPixels = (d: Uint8ClampedArray) => { let h = 2166136261; for (let i = 0; i < d.length; i += 4) h = Math.imul(h ^ d[i], 16777619); return h >>> 0 }
async function pump() {
  dirty = true
  if (!ready || !loaded || Date.now() < holdUntil) return
  if (sending) { stats.coalesced++; return }
  sending = true
  try {
    while (dirty && Date.now() >= holdUntil) {
      dirty = false
      const sig = signature()
      if (sig !== pageSig) { // the menu or the structure changed: rebuild, then resend everything
        if (await timeout(bridge.rebuildPageContainer(page() as never), 4000, false)) { pageSig = sig; forget() } else stats.failed++
      }
      if (overlayOn() && sig === pageSig && clockText() !== sentClock) {
        const text = clockText()
        if (await timeout(bridge.textContainerUpgrade({ containerID: 6, containerName: 'clock', content: text } as never), 4000, false)) { sentClock = text; stats.texts++ }
      }
      const cap = captions(view()), words = [cap.left, cap.right, hintTag(cap.hint)]
      for (let i = 0; i < 3; i++) {
        if (words[i] === sentText[i]) continue
        if (await timeout(bridge.textContainerUpgrade({ containerID: i + 3, containerName: TEXT[i].containerName, content: words[i] } as never), 4000, false)) { sentText[i] = words[i]; stats.texts++ } else stats.failed++
      }
      for (let i = 0; i < 2 && Date.now() >= holdUntil; i++) {
        const mark = hashPixels(sctx.getImageData(i * 288, 0, 288, 144).data)
        if (mark === sentImg[i]) continue // unchanged: no PNG is encoded
        const wait = 120 - (Date.now() - lastImage)
        if (wait > 0) await sleep(wait)
        const t = tile.getContext('2d')!
        t.drawImage(stage, i * 288, 0, 288, 144, 0, 0, 288, 144)
        const sentMark = hashPixels(sctx.getImageData(i * 288, 0, 288, 144).data)
        const bytes = Array.from(atob(tile.toDataURL('image/png').split(',')[1]), (ch) => ch.charCodeAt(0))
        if (lastImage) stats.minGap = Math.min(stats.minGap, Date.now() - lastImage)
        lastImage = Date.now()
        const result = String(await timeout(bridge.updateImageRawData({ containerID: i + 1, containerName: `stage${i}`, imageData: bytes } as never) as Promise<unknown>, 8000, 'timeout'))
        stats.results[result] = (stats.results[result] ?? 0) + 1
        if (result === 'success') { sentImg[i] = sentMark; stats.images++; streak = 0 } else { stats.failed++; console.warn('tile failed', i, result); if (++streak >= 2) holdUntil = Date.now() + 5000 } // back off, do not hammer a dead link
        if (TEST && param('log')) console.log('frame', ui.screen, i, JSON.stringify(stats))
      }
    }
  } catch (e) {
    stats.failed++; holdUntil = Date.now() + 2000; console.warn('send failed', String(e))
  } finally { sending = false }
}
let preview = () => {}
function draw() {
  if (!loaded) return
  render(sctx, view()); quantise(sctx, 576, 144)
  void pump(); preview(); wake()
}

// ---- screens ----
function go(screen: View['screen']) {
  if (ui.screen === 'break') { stopBreak(); void setMic(false) }
  if (ui.screen === 'focus' && screen !== 'focus' && timer.state === 'done') timer = m.newTimer(settings, timer.preset)
  ui.screen = screen; ui.burst = 0; ui.party = 0; ui.pulse = 0; confirmReset = 0
  ui.intro = screen === 'break' || screen === 'habits' || screen === 'intro' || saver() ? 1 : 0.34 // a short sweep-in, three frames
  if (screen === 'day') ui.pulse = saver() ? 0 : 6
  if (screen === 'habits') { ui.heat = false; ui.row = 0 }
  if (screen === 'evening' || screen === 'insights') ui.page = 0
  if (screen === 'break') ui.brk = freshBrk(ui.brk.mode)
  if (screen === 'focus') { unseen = ''; noteUntil = 0 }
  draw()
}
function leaveIntro() { introSeen = true; void store.write(K.intro, '1'); go('day') }
function celebrate() { if (!saver()) ui.party = 8 }
function ticked(d: m.Day) { m.stamp(settings, d); if (m.habitsDone(settings, d) === settings.habits.length) celebrate(); save() }
function tickNext() {
  const d = day(), h = settings.habits.find((x) => !d.habits.includes(x.id))
  go('habits'); ui.row = Math.max(0, settings.habits.findIndex((x) => x.id === h?.id))
  if (h) { d.habits = [...d.habits, h.id]; ticked(d) }
  draw()
}
function resetToday() {
  if (Date.now() >= confirmReset) { confirmReset = Date.now() + 10000; say('Open menu again to confirm'); return draw() }
  confirmReset = 0; const d = day(); d.habits = []; m.stamp(settings, d); save(); draw()
}
function undoSkip() { const d = day(); d.skipped.pop(); noteUntil = 0; save(); draw() }
function restartMorning() { const d = day(); d.done = []; d.missed = []; d.stepStart = d.runStart = d.finishedAt = undefined; save(); draw() }
function startFocus() { if (timer.state !== 'run') timer = m.start(timer.state === 'paused' ? timer : m.newTimer(settings, timer.preset), now()); unseen = ''; save(); go('focus') }
function switchMode() { if (!overlayOn()) { timer = m.newTimer(settings, timer.preset, timer.mode === 'focus' ? 'rest' : 'focus'); save(); draw() } }
function setMode(mode: Brk['mode']) { stopBreak(); if (mode !== 'breathe') void setMic(false); ui.brk = freshBrk(mode); draw() }
function breatheNow() { go('break'); ui.brk = freshBrk('breathe'); startBreak(); draw() }

// ---- microphone: one request at a time, and the last wish always wins ----
let micWant = false, micQueue: Promise<unknown> = Promise.resolve(), micSince = 0, pausedSince = 0
const micAllowed = () => micWant && ui.screen === 'break' && ui.brk.mode === 'breathe' && !away && worn && !document.hidden
const audio = (on: boolean) => timeout(bridge.audioControl(on, AudioInputSource.Glasses), 4000, false)
function setMic(on: boolean) {
  micWant = on
  if (on) mic.failed = false
  micQueue = micQueue.then(async () => {
    if (micAllowed() === mic.on) return
    if (mic.on) { mic = { ...mic, on: false, now: false }; await audio(false) }
    else {
      const ok = await audio(true)
      if (!ok || !micAllowed()) { await audio(false); if (!ok) { micWant = false; mic.failed = true; console.warn('microphone unavailable, staying on the timer') } }
      else { mic = { on: true, heard: 0, now: false, until: 0, failed: false }; micSince = Date.now(); pausedSince = 0; breathState = newBreath() }
    }
    draw()
  }).catch((e) => console.warn('mic', String(e)))
  return micQueue
}
function sound(pcm: Uint8Array) { // the frame is measured and dropped
  if (!mic.on) return
  const before = breathState.heard, b = ui.brk
  breathState = hear(breathState, pcm)
  const breathingOut = b.run && breath(brkSecs(b, now())).phase === 2
  if (breathingOut && breathState.heard && !before && now() >= mic.until) { mic.heard++; mic.until = now() + 2000 }
  if (breathState.heard !== mic.now) { mic.now = breathState.heard; draw() }
}

// ---- walk: straight lines between the points you mark ----
let walkBusy = false, tracking = false, savedTotal = 0
function track(on: boolean) { // live fixes while a walk runs; marking by menu still works without them
  if (on === tracking) return
  tracking = on
  if (on) void timeout(bridge.startAppLocationUpdates({ accuracy: AppLocationAccuracy.High, intervalMs: 5000, distanceFilter: 10 }), 4000, false).then((ok) => { if (!ok) tracking = false })
  else void timeout(bridge.stopAppLocationUpdates(), 4000, false)
}
function moved(fix: { latitude: number; longitude: number; accuracy?: number }) {
  if (!walk || !loaded || (fix.accuracy !== undefined && fix.accuracy > 50)) return
  const at = { lat: fix.latitude, lon: fix.longitude }, step = metres(walk.at, at)
  if (step < 8) return // standing still jitters
  if (step > 1000) { walk = { ...walk, at }; return } // a jump is not walking
  walk = { at, total: walk.total + step, since: walk.since }; walkNoteUntil = 0
  if (walk.total - savedTotal >= 50) { savedTotal = walk.total; save() }
  draw()
}
async function walkStep(step: 'start' | 'mark' | 'end') {
  if (walkBusy) return
  walkBusy = true
  const tell = (text: string) => { walkNote = text; walkNoteUntil = Date.now() + 8000; draw() }
  tell('Finding location..')
  const fix = await timeout(bridge.getAppLocation({ accuracy: AppLocationAccuracy.High, timeoutMs: 6000 }), 8000, null)
  walkBusy = false
  if (!fix) return tell('No location fix')
  if (fix.accuracy !== undefined && fix.accuracy > 50) return tell('Weak GPS: try again')
  const at = { lat: fix.latitude, lon: fix.longitude }
  if (step === 'start') { walk = { at, total: 0, since: now() }; savedTotal = 0; track(true); save(); return tell('Walk started') }
  if (!walk) return tell('No walk running')
  const total = walk.total + metres(walk.at, at)
  if (step === 'mark') { walk = { at, total, since: walk.since }; save(); return tell(`Marked: ${m.km(total)}`) }
  const d = day(), h = settings.habits.find((x) => /walk/i.test(x.label))
  d.walkM = (d.walkM ?? 0) + Math.round(total); walk = null; track(false)
  if (settings.walkTick && total >= 500 && h && !d.habits.includes(h.id)) { d.habits = [...d.habits, h.id]; ticked(d) }
  save(); tell(`Walked ${m.km(total)}`)
}

// ---- break: motion with a guided fallback ----
let neutral: number[] = [], samples: number[][] = [], lastSample = 0, lastDot = 0, imuGen = 0
const imuOff = () => { imuGen++; void timeout(bridge.imuControl(false), 4000, false) }
function guide() { const b = ui.brk; imuOff(); b.guided = true; b.inRing = 0; b.since = now(); b.elapsed = 0; draw() }
function imu(d: { x?: number; y?: number; z?: number }) {
  const b = ui.brk
  if (ui.screen !== 'break' || b.mode !== 'stretch' || !b.run || b.guided) return
  const s = { x: d.x ?? 0, y: d.y ?? 0, z: d.z ?? 0 }
  lastSample = now()
  if (b.guided === null) { // calibrate: a still head and a believable sensor
    samples.push([s[IMU.lr.axis], s[IMU.ud.axis], Math.hypot(s.x, s.y, s.z)])
    if (samples.length % 5) return
    const last = samples.slice(-5), spread = (i: number) => Math.max(...last.map((x) => x[i])) - Math.min(...last.map((x) => x[i]))
    if (last.every((x) => x[2] < 0.05)) return guide()
    if (spread(0) > IMU.full / 2 || spread(1) > IMU.full / 2) { if (samples.length >= 25) guide(); return }
    neutral = [0, 1].map((i) => last.reduce((a, x) => a + x[i], 0) / last.length)
    b.guided = false; b.since = now(); b.elapsed = 0
  }
  const clamp = (v: number) => Math.max(-1, Math.min(1, v))
  const x = clamp(((s[IMU.lr.axis] - neutral[0]) / IMU.full) * IMU.lr.sign), y = clamp(((s[IMU.ud.axis] - neutral[1]) / IMU.full) * IMU.ud.sign)
  const [dx, dy] = VEC[b.dir]
  const inside = x * dx + y * dy >= 0.7 && Math.abs(x * dy - y * dx) < 0.6
  b.inRing = inside ? b.inRing || now() : 0
  if (now() - lastDot >= 250 && Math.hypot(x - b.x, y - b.y) > 0.08) { b.x = x; b.y = y; lastDot = now(); draw() }
}
function nextTarget(held: boolean) {
  const b = ui.brk
  if (held) b.got++
  b.inRing = 0
  if (b.dir === 3) finishBreak()
  else { b.dir++; if (b.guided) { b.since = now(); b.elapsed = 0 } }
  draw()
}
function startBreak() {
  let b = ui.brk
  if (b.done) b = ui.brk = freshBrk(b.mode)
  b.run = true; b.since = now(); pausedSince = 0
  if (b.mode !== 'stretch' || b.guided) return // the guided version needs no sensor
  b.guided = null; b.inRing = 0; samples = []; lastSample = 0
  const gen = ++imuGen
  const giveUp = () => { if (gen === imuGen && ui.brk === b && b.run && b.guided === null) guide() }
  timeout(bridge.imuControl(true, ImuReportPace.P200), 4000, false).then((ok) => { if (gen !== imuGen) void timeout(bridge.imuControl(false), 4000, false); else if (!ok) giveUp() })
  setTimeout(giveUp, 3000)
}
function recalibrate() { const b = ui.brk; pauseBreak(); b.guided = null; startBreak(); draw() }
function pauseBreak() { // keeps progress: taking the glasses off or leaving the app must not lose it
  const b = ui.brk
  if (ui.screen !== 'break' || !b.run) return
  if (b.mode === 'stretch' && !b.guided) imuOff()
  b.elapsed += now() - b.since; b.run = false; b.inRing = 0; pausedSince = Date.now()
}
function stopBreak() { if (ui.brk.run && ui.brk.mode === 'stretch') imuOff(); ui.brk = freshBrk(ui.brk.mode) }
function finishBreak() {
  const b = ui.brk
  if (b.mode === 'stretch') imuOff()
  b.run = false; b.done = true
  if (b.mode !== 'stretch' || b.got > 0) { day().breaks++; save() } // a skipped-through stretch is not a break
  void setMic(false)
}

// ---- focus and rest timer ----
function finishTimer(early: boolean) {
  const r = m.settle(timer, now(), early)
  if (!r) return
  const d = day(r.date), focusing = timer.mode === 'focus'
  d.focus += r.minutes
  if (focusing && (!early || r.minutes * 60000 >= timer.totalMs / 2)) d.sessions++
  timer = r.timer
  if (r.stale) { timer = m.newTimer(settings, timer.preset); save(); return draw() } // ran out long ago: log it quietly
  if (!early && !saver()) ui.burst = 4
  if (!early && ui.screen !== 'focus') unseen = focusing ? 'Focus done' : 'Rest over'
  if (!early && focusing && settings.autoRest) { timer = m.start(m.newTimer(settings, timer.preset, 'rest'), now()); say('Focus done: rest started') }
  save(); draw()
}

// ---- input ----
type Gesture = 'tap' | 'double' | 'up' | 'down' | 'long'
function input(g: Gesture) {
  const d = day(), t = now(), turn = g === 'up' || g === 'down', step = g === 'down' ? 1 : -1
  if (ui.screen === 'intro') {
    if (g === 'double' || (g === 'tap' && ui.card === CARDS - 1)) return leaveIntro()
    if (g === 'tap' || g === 'down') ui.card = Math.min(CARDS - 1, ui.card + 1)
    else if (g === 'up') ui.card = Math.max(0, ui.card - 1)
    return draw()
  }
  if (g === 'double') { if (ui.screen === 'day') void bridge.shutDownPageContainer(1); else go('day'); return }
  if (ui.screen === 'day') {
    if (turn) ui.chip = (ui.chip + step + CHIPS.length) % CHIPS.length
    else if (g === 'tap') return go(unseen ? 'focus' : CHIPS[ui.chip])
    else { const x = m.schedule(settings.blocks, t, d.skipped); if (x.next) { d.skipped.push(x.next.id); say(`Skipped. Undo in menu`); save() } }
  } else if (ui.screen === 'morning') {
    const p = m.morningPlan(settings, d, t)
    if (g === 'up') { // undo the last step, done or skipped
      const last = settings.steps.filter((x) => d.done.includes(x.id) || d.missed.includes(x.id)).at(-1)
      if (last) { d.done = d.done.filter((i) => i !== last.id); d.missed = d.missed.filter((i) => i !== last.id); d.finishedAt = undefined; d.stepStart = t; save() }
    } else if (!p.current) {
      if (g === 'tap') return go('day')
      if (g === 'long') return restartMorning()
    } else if (g === 'tap' && d.stepStart === undefined) { d.stepStart = t; d.runStart ??= t; save() }
    else if (g === 'tap' || g === 'long') {
      const running = d.stepStart !== undefined
      ;(g === 'tap' ? d.done : d.missed).push(p.current.id)
      d.runStart ??= t; d.stepStart = running ? t : undefined // skipping from Ready stays on Ready
      if (g === 'tap' && !saver()) ui.burst = 4
      ui.pulse = 0
      if (p.rest.length === 1) { d.finishedAt = t; d.stepStart = undefined; if (settings.steps.filter((x) => d.done.includes(x.id)).length * 2 >= settings.steps.length) celebrate() }
      save()
    }
  } else if (ui.screen === 'focus') {
    if (turn) { if (timer.state === 'idle') { timer = m.newTimer(settings, (timer.preset + step + settings.presets.length) % settings.presets.length, timer.mode); save() } }
    else if (g === 'tap') {
      if (timer.state === 'run') timer = m.pause(timer, t)
      else if (timer.state === 'done') { const wasFocus = timer.mode === 'focus'; timer = m.newTimer(settings, timer.preset); save(); if (wasFocus) return go('break') }
      else timer = m.start(timer, t)
      save()
    } else if (timer.state === 'idle') switchMode()
    else finishTimer(true)
  } else if (ui.screen === 'break') {
    const b = ui.brk
    if (turn) { if (b.mode === 'breathe') void setMic(!micWant); else return setMode(MODES[(MODES.indexOf(b.mode) + step + 3) % 3]) }
    else if (g === 'long') return setMode(MODES[(MODES.indexOf(b.mode) + 1) % 3])
    else if (b.mode === 'stretch' && b.run) return nextTarget(false)
    else if (b.run) pauseBreak()
    else startBreak()
  } else if (ui.screen === 'habits') {
    const n = settings.habits.length
    if (g === 'long') ui.heat = !ui.heat
    else if (ui.heat) { if (g === 'tap') ui.heat = false }
    else if (g === 'tap') { const h = settings.habits[ui.row]; if (h) { d.habits = d.habits.includes(h.id) ? d.habits.filter((i) => i !== h.id) : [...d.habits, h.id]; ticked(d) } }
    else ui.row = (ui.row + step + n) % (n || 1)
  } else if (ui.screen === 'insights') {
    if (turn) { ui.page = 1 - ui.page; ui.intro = saver() ? 1 : 0.34 }
    else if (g === 'tap') return go('day')
  } else {
    if (turn) ui.page = 1 - ui.page
    else if (g === 'tap') { d.closed = true; save() }
    else if (d.closed) { d.closed = false; save() }
  }
  draw()
}

// ---- foreground, wearing, battery. ENTER with the app in front means the menu opened; the next EXIT closes it. ----
function enter() {
  if (!away) { menuOpen = Date.now(); return }
  away = false; forget()
  if (!ready) void createPage()
  finishTimer(false); draw()
}
function exit() {
  if (menuOpen && Date.now() - menuOpen < 30000) { menuOpen = 0; return }
  menuOpen = 0; away = true
  pauseBreak(); void setMic(false); draw()
}
function quiet() { pauseBreak(); void setMic(false); if (ui.brk.mode === 'stretch') imuOff() } // never leave the mic or sensor on
function wearing(on: boolean) {
  if (on === worn) return
  worn = on
  if (!on) { autoPaused = ui.screen === 'break' && ui.brk.run; pauseBreak(); void setMic(false) }
  else { forget(); if (autoPaused && ui.screen === 'break' && !ui.brk.run) startBreak(); autoPaused = false }
  draw()
}
function status(s: { isWearing?: boolean; batteryLevel?: number; isCharging?: boolean }) {
  if (s.batteryLevel !== undefined) device = { battery: s.batteryLevel, charging: s.isCharging }
  if (s.isWearing !== undefined) wearing(s.isWearing)
  draw()
}
type HubEvent = Parameters<Parameters<EvenAppBridge['onEvenHubEvent']>[0]>[0]
function onEvent(e: HubEvent) {
  if (e.audioEvent) return sound(e.audioEvent.audioPcm)
  const sys = e.sysEvent
  const src = e.textEvent ?? sys ?? e.listEvent
  const type = src ? src.eventType ?? Ev.CLICK_EVENT : undefined // the SDK omits a zero value
  if (type === Ev.SYSTEM_EXIT_EVENT || type === Ev.ABNORMAL_EXIT_EVENT) { ready = false; away = true; quiet(); track(false); void audio(false); return }
  if (!loaded) return
  if (e.menuItemClickEvent) { menuItems()[(e.menuItemClickEvent.itemID ?? 0) - 1]?.[1](); return }
  if (sys?.imuData) return imu(sys.imuData)
  if (type === undefined) return
  const from = (sys as { eventSource?: number } | undefined)?.eventSource
  if (from && type !== Ev.FOREGROUND_ENTER_EVENT && type !== Ev.FOREGROUND_EXIT_EVENT) { source = ['', 'R', 'Ring', 'L'][from] ?? ''; sourceUntil = Date.now() + 1500 }
  if (type === Ev.CLICK_EVENT) input('tap')
  else if (type === Ev.DOUBLE_CLICK_EVENT) input('double')
  else if (type === Ev.SCROLL_TOP_EVENT) input('up')
  else if (type === Ev.SCROLL_BOTTOM_EVENT) input('down')
  else if (type === Ev.LONG_PRESS_EVENT) input('long')
  else if (type === Ev.FOREGROUND_ENTER_EVENT) enter()
  else if (type === Ev.FOREGROUND_EXIT_EVENT) exit()
}

// ---- heartbeat: animations step here; nothing is sent unless it changed ----
let lastBurst = 0, lastPulse = 0, lastSlow = 0, lastMinute = '', beatTimer = 0, sunTried = 0, overtime = ''
function pace() {
  if (ui.intro < 1 || ui.party > 0 || ui.burst > 0 || ui.pulse > 0 || (ui.screen === 'break' && ui.brk.run && ui.brk.mode === 'stretch')) return 100
  if (timer.state === 'run' || (ui.screen === 'break' && ui.brk.run) || ui.screen === 'morning') return saver() ? 500 : 250
  return saver() ? 1000 : 500
}
function wake() { clearTimeout(beatTimer); beatTimer = window.setTimeout(() => { try { beat() } catch (e) { console.warn('beat', String(e)) } finally { wake() } }, pace()) }
function beat() {
  const t = now(), b = ui.brk
  finishTimer(false)
  if (menuOpen && Date.now() - menuOpen >= 30000) menuOpen = 0
  if (mic.on && (Date.now() - micSince > 180000 || (pausedSince && !b.run && Date.now() - pausedSince > 60000))) void setMic(false)
  if (document.hidden && (mic.on || (b.run && b.mode === 'stretch'))) { quiet(); return draw() }
  if (source && Date.now() >= sourceUntil) { source = ''; return draw() }
  if ((noteUntil && Date.now() >= noteUntil) || (walkNoteUntil && Date.now() >= walkNoteUntil)) { if (Date.now() >= noteUntil) noteUntil = 0; if (Date.now() >= walkNoteUntil) walkNoteUntil = 0; return draw() }
  if (confirmReset && Date.now() >= confirmReset) { confirmReset = 0; return draw() }
  if (overlayOn() && clockText() !== sentClock) return draw()
  if (ui.intro < 1 && t - lastSlow >= 150) { ui.intro = Math.min(1, ui.intro + 0.33); lastSlow = t; return draw() }
  if (ui.party > 0 && t - lastBurst >= 160) { ui.party--; lastBurst = t; return draw() }
  if (ui.burst > 0 && t - lastBurst >= 180) { ui.burst--; lastBurst = t; return draw() }
  if (ui.pulse > 0 && t - lastPulse >= 200) { ui.pulse--; lastPulse = t; return draw() }
  if (ui.screen === 'morning') { // one pulse when a step runs over its time
    const p = m.morningPlan(settings, day(), t), id = `${today()} ${p.current?.id}`
    if (p.current && day().stepStart !== undefined && p.leftMs < 0 && overtime !== id) { overtime = id; if (!saver()) ui.pulse = 6; return draw() }
  }
  if (ui.screen === 'break' && b.run) {
    const secs = brkSecs(b, t)
    if (b.mode === 'eyes' && secs >= EYES_S) { finishBreak(); return draw() }
    if (b.mode === 'breathe' && breath(secs).cycle >= BREATHE.cycles) { finishBreak(); return draw() }
    if (b.mode === 'stretch') {
      if (b.guided === true && secs >= HOLD_S) return nextTarget(true)
      if (b.guided === false) {
        if (b.inRing && t - b.inRing >= HOLD_S * 1000) return nextTarget(true)
        if (secs > 90) { finishBreak(); return draw() }
        if (t - lastSample > 3000) return guide()
      }
    }
    return draw() // the queue only sends tiles and text that differ
  }
  if (t - lastSlow >= 500) {
    lastSlow = t
    const minute = m.clock(t)
    if (minute !== lastMinute) { // also handles the day rolling over
      lastMinute = minute; save()
      if (settings.sun && sun?.date !== today() && Date.now() - sunTried > 3600e3) void locateSun()
    }
    draw()
  }
}

async function main() {
  bridge = await waitForEvenAppBridge()
  store = createStore({ get: (k) => bridge.getLocalStorage(k), set: (k, v) => bridge.setLocalStorage(k, v) }, 2500, trouble)
  // Listeners first: the launch source is sent once, early.
  bridge.onLaunchSource((s) => { launch = s })
  bridge.onEvenHubEvent(onEvent)
  bridge.onDeviceStatusChanged(status)
  bridge.onAppLocationChanged(moved)
  document.addEventListener('visibilitychange', () => { if (document.hidden && loaded) { quiet(); draw() } })
  const page0 = createPage() // the glasses show something even if storage or device calls hang
  await load()
  loaded = true
  preview = initPhone({ view, locateSun, apply, setDemo, resetAll, restoreSkipped, exportData, importData, settings: () => settings, problem: () => problem })
  if (!introSeen) { ui.screen = 'intro' }
  else if (launch === 'glassesMenu') { const s = m.smartScreen(settings, day(), timer, now()); if (s !== 'day') ui.screen = s }
  launch = ''
  finishTimer(false)
  if (walk) { savedTotal = walk.total; track(true) }
  save()
  draw()
  if (TEST) Object.assign(window, { rhythmStats: stats })
  // Optional extras never block the first screen.
  void timeout(bridge.getDeviceInfo(), 4000, null).then((info) => { const s = info?.status; if (s?.batteryLevel !== undefined) { device = { battery: s.batteryLevel, charging: s.isCharging }; draw() } })
  void timeout(bridge.getUserInfo(), 4000, null).then((u) => { name = (u?.name ?? '').replace(/[^\x20-\x7e]/g, '').trim().split(/\s+/)[0].slice(0, 12); country = u?.country ?? ''; m.setHour12(m.uses12h(settings.clock, country)); draw() })
  if (settings.sun) void locateSun()
  await page0
}
void main()
