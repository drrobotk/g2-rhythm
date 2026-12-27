// Draws the "stage": one 576x144 canvas, sent to the glasses as two 288x144 tiles.
// Brightness: solid = now or selected. Outline and hatching carry everything else, to keep the lens clear.
import * as m from './model.ts'
export const HI = '#fff', MID = '#999', DIM = '#555', FAINT = '#2b2b2b'
export type Screen = 'day' | 'morning' | 'focus' | 'break' | 'habits' | 'evening' | 'insights' | 'intro'
export const CHIPS: Screen[] = ['morning', 'focus', 'break', 'habits', 'evening', 'insights']
export const CHIP_NAMES = ['Morning', 'Focus', 'Break', 'Habits', 'Evening', 'Insights']
export type BreakMode = 'stretch' | 'eyes' | 'breathe'
export const MODES: BreakMode[] = ['stretch', 'eyes', 'breathe']
export type Brk = { mode: BreakMode; run: boolean; since: number; elapsed: number; got: number; done: boolean; dir: number; guided: boolean | null; x: number; y: number; inRing: number }
export type View = {
  screen: Screen; now: number; s: m.Settings; day: m.Day; hist: m.History; meta: m.Meta; chip: number; pulse: number; burst: number; timer: m.Timer; brk: Brk; row: number; heat: boolean; page: number; card: number
  intro?: number; party?: number; name?: string; battery?: number; charging?: boolean; sun?: m.Sun; overlay?: boolean; mic?: { on: boolean; heard: number; now: boolean; failed?: boolean }; walk?: m.Walk | null; walkNote?: string; banner?: string
}
export const DIRS = ['Left', 'Right', 'Up', 'Down']
export const VEC = [[-1, 0], [1, 0], [0, -1], [0, 1]]
export const BREATHE = { in: 4, hold: 4, out: 6, cycles: 3 }
export const EYES_S = 20, HOLD_S = 5, CARDS = 3

type C = CanvasRenderingContext2D
const TAU = Math.PI * 2
export function fit(c: C, s: string, max: number) { // cut with ".." rather than squashing letters
  if (c.measureText(s).width <= max) return s
  let n = s.length
  while (n > 1 && c.measureText(s.slice(0, n).trimEnd() + '..').width > max) n--
  return s.slice(0, n).trimEnd() + '..'
}
function text(c: C, s: string, x: number, y: number, size: number, col = HI, align: CanvasTextAlign = 'left', max = 560, weight = 700) {
  c.font = `${weight} ${size}px sans-serif`; c.fillStyle = col; c.textAlign = align; c.textBaseline = 'middle'; c.fillText(fit(c, s, max), x, y)
}
function box(c: C, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, lw = 2) {
  c.beginPath(); c.roundRect(x, y, w, h, r)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke() }
}
function path(c: C, pts: number[][], col = HI, lw = 3, close = false) {
  c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (close) c.closePath()
  c.strokeStyle = col; c.lineWidth = lw; c.lineJoin = c.lineCap = 'round'; c.stroke()
}
function circle(c: C, x: number, y: number, r: number, fill?: string, stroke?: string, lw = 2) {
  c.beginPath(); c.arc(x, y, Math.max(0, r), 0, TAU)
  if (fill) { c.fillStyle = fill; c.fill() }
  if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke() }
}
export function ring(c: C, x: number, y: number, r: number, frac: number, lw = 7, col = HI) {
  c.lineCap = 'butt'; circle(c, x, y, r, undefined, FAINT, lw)
  if (frac > 0) { c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, frac)); c.strokeStyle = col; c.lineWidth = lw; c.stroke() }
}
function rays(c: C, x: number, y: number, r: number, frame: number) {
  for (let i = 0; i < 10; i++) { const a = (TAU * i) / 10, a0 = r + 3 + frame * 3; path(c, [[x + Math.cos(a) * a0, y + Math.sin(a) * a0], [x + Math.cos(a) * (a0 + 8), y + Math.sin(a) * (a0 + 8)]], frame % 2 ? MID : HI, 2) }
}
function tick(c: C, x: number, y: number, r: number, col = HI, lw = 4) { path(c, [[x - r, y], [x - r / 3, y + r * 0.65], [x + r, y - r * 0.6]], col, lw) }

export function icon(c: C, name: string, x: number, y: number, col = HI) {
  c.save(); c.translate(x, y)
  const P = (pts: number[][], close = false) => path(c, pts, col, 3, close)
  if (name === 'light') { circle(c, 0, 0, 14, undefined, col, 3); for (let i = 0; i < 8; i++) { const a = (TAU * i) / 8; P([[Math.cos(a) * 21, Math.sin(a) * 21], [Math.cos(a) * 29, Math.sin(a) * 29]]) } }
  else if (name === 'water') { c.beginPath(); c.moveTo(0, -30); c.bezierCurveTo(8, -14, 22, -2, 22, 10); c.arc(0, 10, 22, 0, Math.PI); c.bezierCurveTo(-22, -2, -8, -14, 0, -30); c.strokeStyle = col; c.lineWidth = 3; c.stroke() }
  else if (name === 'stretch') { circle(c, 0, -23, 8, undefined, col, 3); P([[0, -12], [0, 8]]); P([[-28, -24], [-12, -6], [0, -6], [12, -6], [28, -24]]); P([[-16, 30], [0, 8], [16, 30]]) }
  else if (name === 'dress') P([[-12, -28], [-30, -16], [-22, -2], [-14, -8], [-14, 28], [14, 28], [14, -8], [22, -2], [30, -16], [12, -28], [6, -21], [-6, -21]], true)
  else if (name === 'plan') { box(c, -23, -28, 46, 57, 6, undefined, col, 3); for (const dy of [-13, 2, 17]) { tick(c, -11, dy, 5, col, 3); P([[0, dy], [13, dy]]) } }
  else if (name === 'walk') { circle(c, 3, -23, 8, undefined, col, 3); P([[2, -12], [-3, 8], [-14, 29]]); P([[-3, 8], [11, 17], [13, 30]]); P([[-15, 3], [-1, -8], [15, 2]]) }
  else if (name === 'food') { P([[-15, -28], [-15, 30]]); P([[-25, -28], [-25, -10], [-5, -10], [-5, -28]]); c.beginPath(); c.ellipse(16, -13, 10, 16, 0, 0, TAU); c.strokeStyle = col; c.stroke(); P([[16, 4], [16, 30]]) }
  else P([[0, -18], [-28, -24], [-28, 20], [0, 26], [28, 20], [28, -24], [0, -18], [0, 26]])
  c.restore()
}

// ---- Day: one thin arc from the first block to the last ----
function arcGeom(s: m.Settings, cx = 288, cy = 96, rx = 244, ry = 80) {
  const list = m.sorted(s.blocks), a = list.length ? m.minsOf(list[0].time) : 420
  const z = list.length ? Math.max(a + 60, ...list.map((_, i) => m.span(list, i)[1])) : 1380
  const point = (min: number, k = 1) => { const th = Math.PI + Math.PI * Math.min(1, Math.max(0, (min - a) / (z - a))); return [cx + Math.cos(th) * rx * k, cy + Math.sin(th) * ry * k] }
  return { list, a, z, point }
}
function arc(c: C, g: ReturnType<typeof arcGeom>, from: number, to: number, col: string, lw: number, dash: number[] = []) {
  c.setLineDash(dash); c.lineCap = 'butt'; c.beginPath()
  for (let i = 0; i <= 16; i++) { const [x, y] = g.point(from + ((to - from) * i) / 16); i ? c.lineTo(x, y) : c.moveTo(x, y) }
  c.strokeStyle = col; c.lineWidth = lw; c.stroke(); c.setLineDash([])
}
function blocks(c: C, g: ReturnType<typeof arcGeom>, style: (i: number) => [string, number, number[]]) {
  g.list.forEach((_, i) => { const [from, end] = m.span(g.list, i), [col, lw, dash] = style(i); arc(c, g, from, Math.max(from + 4, end - 4), col, lw, dash) })
}
function hours(c: C, g: ReturnType<typeof arcGeom>, keepClear: number) {
  for (let h = Math.ceil(g.a / 180) * 3; h * 60 <= g.z; h += 3) {
    path(c, [g.point(h * 60, 0.93), g.point(h * 60, 0.89)], DIM, 2)
    const [x, y] = g.point(h * 60, 0.8)
    if (Math.abs(x - 288) > keepClear) text(c, `${h % 24}`, x, y, 18, MID, 'center')
  }
}
function battery(c: C, v: View) {
  if (v.battery === undefined) return
  box(c, 4, 4, 30, 15, 3, undefined, MID); box(c, 35, 8, 3, 7, 1, MID)
  c.fillStyle = MID; c.fillRect(7, 7, Math.max(2, 24 * v.battery / 100), 9)
  text(c, `${v.battery}%${v.charging ? '+' : ''}`, 42, 12, 18, MID)
}
function day(c: C, v: View) {
  const g = arcGeom(v.s), sch = m.schedule(v.s.blocks, v.now, v.day.skipped)
  blocks(c, g, (i) => { const st = sch.states[i]; return st === 'now' ? [HI, 9, []] : st === 'next' ? [HI, 5, []] : st === 'future' ? [MID, 3, []] : st === 'skipped' ? [MID, 5, [2, 5]] : [DIM, 3, []] })
  if (sch.t >= g.a && sch.t <= g.z) {
    const [x, y] = g.point(sch.t)
    circle(c, x, y, 6, HI, '#000', 2)
    if (v.pulse > 0) circle(c, x, y, 8 + (6 - v.pulse) * 1.5, undefined, v.pulse % 2 ? HI : MID, 2)
  }
  if (v.sun) { const min = m.localMins(v.sun.rise); if (min >= g.a && min <= g.z) { const [x, y] = g.point(min, 0.9); circle(c, x, y, 4, undefined, HI, 2); path(c, [[x, y - 11], [x, y - 8]], HI, 2) } }
  const focus = sch.now ?? sch.next, label = sch.now ? 'NOW' : sch.next ? 'NEXT' : 'DAY COMPLETE'
  const title = focus ? `${m.clockMins(m.minsOf(focus.time))}  ${focus.label}` : ''
  c.font = '800 30px sans-serif'; const half = Math.min(370, c.measureText(title).width) / 2
  c.font = '700 18px sans-serif'; const hello = `${m.greeting(v.now).toUpperCase()} ${(v.name ?? '').toUpperCase()} - ${label}`
  const top = v.name && c.measureText(hello).width <= 290 ? hello : label // the name is dropped rather than cut
  hours(c, g, Math.max(half, c.measureText(top).width / 2) + 26)
  text(c, top, 288, 48, 18, MID, 'center', 300)
  if (title) text(c, title, 288, 78, 30, HI, 'center', 370, 800)
  battery(c, v)
  CHIPS.forEach((_, i) => {
    const x = 2 + i * 96, on = i === v.chip
    box(c, x, 113, 92, 29, 14, on ? HI : undefined, on ? undefined : FAINT, 1.5)
    text(c, CHIP_NAMES[i], x + 46, 128, 18, on ? '#000' : MID, 'center', 86, on ? 800 : 500)
  })
}

function morning(c: C, v: View) {
  const p = m.morningPlan(v.s, v.day, v.now), total = p.total || 1, doneN = v.s.steps.filter((x) => v.day.done.includes(x.id)).length
  box(c, 4, 4, 280, 136, 16, undefined, DIM, 1.5)
  if (p.current) { icon(c, p.current.icon, 60, 62); text(c, `${p.alloc[0]} min`, 188, 62, 38, HI, 'center', 160, 800); text(c, p.current.label.toUpperCase(), 144, 118, 26, HI, 'center', 260, 800) }
  else { circle(c, 66, 70, 36, undefined, HI, 3); tick(c, 66, 70, 17, HI, 6); text(c, 'DONE', 188, 52, 40, HI, 'center', 160, 800); text(c, `${doneN} of ${p.total} steps`, 188, 94, 22, MID, 'center', 170) }
  const frac = p.current ? p.index / total : doneN / total
  ring(c, 376, 72, 52, frac * (v.intro ?? 1))
  if (p.current && p.leftMs < 0 && v.pulse > 0) circle(c, 376, 72, 40 + (v.pulse % 2) * 5, undefined, HI, 2) // step over time
  text(c, p.current ? `${p.index + 1}/${p.total}` : `${Math.round((100 * doneN) / total)}%`, 376, 73, 28, HI, 'center', 80, 800)
  if (v.burst > 0) rays(c, 376, 72, 56, 5 - v.burst)
  v.s.steps.forEach((x, i) => {
    const cx = 484 + (i < 4 ? 0 : 1) * 52, cy = 24 + (i % 4) * 32, done = v.day.done.includes(x.id), skip = v.day.missed.includes(x.id), now = p.current?.id === x.id
    circle(c, cx, cy, now ? 12 : 10, undefined, now || done ? HI : skip ? MID : DIM, now ? 4 : 2)
    if (done) tick(c, cx, cy, 5, HI, 3)
    else if (skip) path(c, [[cx - 6, cy + 6], [cx + 6, cy - 6]], MID, 2)
  })
}

function focus(c: C, v: View) {
  const t = v.timer, left = m.remaining(t, v.now), frac = t.state === 'idle' ? 1 : left / (t.totalMs || 1)
  const seg = Math.ceil(frac * (v.intro ?? 1) * 60)
  for (let i = 0; i < 60; i++) {
    const a = -Math.PI / 2 + (TAU * i) / 60, inner = i % 5 === 0 ? 52 : 57
    path(c, [[144 + Math.cos(a) * inner, 72 + Math.sin(a) * inner], [144 + Math.cos(a) * 66, 72 + Math.sin(a) * 66]], i >= seg ? FAINT : t.state === 'paused' ? MID : HI, 2.5)
  }
  if (t.state === 'run' && seg > 0) { const a = -Math.PI / 2 + (TAU * (seg - 1)) / 60; circle(c, 144 + Math.cos(a) * 61, 72 + Math.sin(a) * 61, 6, HI, '#000', 2) }
  if (t.state === 'done') { tick(c, 144, 72, 22, HI, 7); if (v.burst > 0) rays(c, 144, 72, 30, 5 - v.burst) }
  else if (t.state === 'idle') path(c, [[134, 52], [164, 72], [134, 92]], HI, 4, true)
  else if (!v.overlay) text(c, m.mmss(left), 144, 73, 24, HI, 'center', 90, 800) // the live text box covers this spot on the glasses
  const title = t.state === 'done' ? (t.mode === 'focus' ? 'TAKE A BREAK' : 'REST OVER') : t.state === 'paused' ? 'PAUSED' : t.mode === 'focus' ? 'FOCUS' : 'REST'
  text(c, title, 432, 28, 30, HI, 'center', 270, 800)
  const n = v.s.presets.length, gap = 4, w = Math.min(84, Math.floor((284 - (n - 1) * gap) / n))
  v.s.presets.forEach((p, i) => {
    const x = 432 - (n * (w + gap) - gap) / 2 + i * (w + gap), on = i === t.preset
    box(c, x, 54, w, 38, 10, on ? HI : undefined, on ? undefined : DIM, 1.5)
    const ink = on ? '#000' : MID
    c.font = '700 18px sans-serif'
    if (c.measureText(`${p.focus}/${p.rest}`).width <= w - 4) text(c, `${p.focus}/${p.rest}`, x + w / 2, 74, 18, ink, 'center', w)
    else { text(c, `${p.focus}`, x + w / 2, 64, 18, ink, 'center', w); text(c, `${p.rest}`, x + w / 2, 83, 18, ink, 'center', w, 500) } // two lines rather than cut
  })
  const goal = v.s.sessionGoal, done = v.day.sessions, step = Math.min(22, 260 / goal)
  for (let i = 0; i < goal; i++) circle(c, 432 - ((goal - 1) * step) / 2 + i * step, 110, 6, i < done ? HI : undefined, i < done ? undefined : DIM)
  text(c, `${done} of ${goal} sessions`, 432, 132, 18, MID, 'center', 270)
}

function arrow(c: C, x: number, y: number, dir: number, r: number) {
  const [dx, dy] = VEC[dir]
  path(c, [[x - dx * r, y - dy * r], [x + dx * r, y + dy * r]], HI, 7)
  path(c, [[x + dx * r - (dx + dy) * r * 0.6, y + dy * r - (dy + dx) * r * 0.6], [x + dx * r, y + dy * r], [x + dx * r - (dx - dy) * r * 0.6, y + dy * r - (dy - dx) * r * 0.6]], HI, 7)
}
export const brkSecs = (b: Brk, now: number) => (b.elapsed + (b.run ? now - b.since : 0)) / 1000
function brk(c: C, v: View) {
  const b = v.brk
  MODES.forEach((name, i) => { const x = 90 + i * 134, on = name === b.mode; box(c, x, 2, 128, 27, 13, on ? HI : undefined, on ? undefined : DIM, 1.5); text(c, name.toUpperCase(), x + 64, 16, 18, on ? '#000' : MID, 'center', 120, 800) })
  const secs = brkSecs(b, v.now)
  if (b.done) {
    const counted = b.mode !== 'stretch' || b.got > 0
    circle(c, 144, 88, 32, undefined, HI, 3); if (counted) tick(c, 144, 88, 15, HI, 6); else path(c, [[130, 88], [158, 88]], HI, 5)
    text(c, counted ? 'NICE ONE' : 'SKIPPED', 432, 72, 34, HI, 'center', 270, 800); text(c, counted ? 'break logged' : 'nothing logged', 432, 108, 20, MID, 'center'); return
  }
  if (b.mode === 'stretch') {
    if (b.guided) { arrow(c, 144, 88, b.dir, 34); text(c, DIRS[b.dir].toUpperCase(), 390, 66, 38, HI, 'center', 190, 800); text(c, `${Math.max(0, Math.ceil(HOLD_S - brkSecs(b, v.now)))}`, 534, 66, 40, HI, 'center', 60, 800) }
    else {
      circle(c, 144, 88, 6, DIM)
      DIRS.forEach((_, i) => circle(c, 144 + VEC[i][0] * 76, 88 + VEC[i][1] * 38, 14, undefined, i === b.dir && b.run ? HI : DIM, i === b.dir && b.run ? 4 : 1.5))
      circle(c, 144 + b.x * 76, 88 + b.y * 38, 9, HI)
      const hold = b.run && b.inRing ? `Hold ${Math.max(0, Math.ceil(HOLD_S - (v.now - b.inRing) / 1000))}` : ''
      text(c, hold || (b.run ? `Tilt ${DIRS[b.dir].toLowerCase()}` : 'Neck reset'), 432, 66, 34, HI, 'center', 270, 800)
    }
    DIRS.forEach((_, i) => { const x = 372 + i * 40; circle(c, x, 112, 10, undefined, i === b.dir && b.run ? HI : DIM, 2); if (i < b.got) tick(c, x, 112, 5, HI, 3) })
  } else if (b.mode === 'eyes') { // the point is to look away, so nothing here moves but the countdown
    ring(c, 144, 88, 44, 1 - secs / EYES_S, 6)
    text(c, `${Math.max(0, Math.ceil(EYES_S - secs))}`, 144, 89, 34, HI, 'center', 70, 800)
    text(c, 'Look far away', 432, 70, 32, HI, 'center', 270, 800); text(c, 'about 6 metres', 432, 108, 20, MID, 'center')
  } else {
    const { phase, frac } = breath(secs), r = b.run ? 16 + 36 * frac : 16
    circle(c, 144, 88, 53, undefined, FAINT, 2); circle(c, 144, 88, r, undefined, HI, 4); circle(c, 144, 88, r * 0.62, undefined, DIM, 2); circle(c, 144, 88, 4, HI)
    if (v.mic?.on) { const col = v.mic.now ? HI : MID; box(c, 236, 58, 16, 30, 8, v.mic.now ? HI : undefined, col); path(c, [[228, 76], [228, 84], [244, 96], [260, 84], [260, 76]], col, 3); path(c, [[244, 96], [244, 108]], col, 3); text(c, 'MIC ON', 244, 128, 18, HI, 'center') }
    const n = [BREATHE.in, BREATHE.hold, BREATHE.out]
    ;['in', 'hold', 'out'].forEach((w, i) => { const x = 356 + i * 82, on = b.run && phase === i; box(c, x - 36, 48, 72, 70, 12, on ? HI : undefined, on ? undefined : DIM, 1.5); text(c, `${n[i]}`, x, 72, 28, on ? '#000' : MID, 'center', 60, 800); text(c, w, x, 101, 18, on ? '#000' : MID, 'center') })
  }
}
export function breath(secs: number) {
  const len = BREATHE.in + BREATHE.hold + BREATHE.out, t = secs % len
  const phase = t < BREATHE.in ? 0 : t < BREATHE.in + BREATHE.hold ? 1 : 2
  const frac = phase === 0 ? Math.floor((t / BREATHE.in) * 8 + 1) / 8 : phase === 1 ? 1 : 1 - Math.floor(((t - BREATHE.in - BREATHE.hold) / BREATHE.out) * 6 + 1) / 6
  return { phase, frac, cycle: Math.floor(secs / len), left: Math.ceil([BREATHE.in, BREATHE.in + BREATHE.hold, len][phase] - t) }
}

export function heat(c: C, s: m.Settings, h: m.History, today: string, x: number, y: number) { // bigger square = more habits
  const [yy, mm, dd] = today.split('-').map(Number), dow = (new Date(yy, mm - 1, dd, 12).getDay() + 6) % 7
  for (let w = 0; w < 12; w++) for (let d = 0; d < 7; d++) {
    const back = (11 - w) * 7 + dow - d
    if (back < 0) continue
    const rec = h[m.shiftKey(today, -back)], f = rec ? m.fraction(s, rec) : 0, side = f > 0 ? 6 + Math.round(9 * f) : 3, cx = x + w * 19 + 9, cy = y + d * 19 + 9
    box(c, cx - side / 2, cy - side / 2, side, side, 2, f >= 1 ? HI : f > 0 ? MID : DIM)
    if (back === 0) box(c, x + w * 19, y + d * 19, 18, 18, 3, undefined, HI, 2)
  }
}
function week(c: C, v: View, x: number) {
  const today = m.dateKey(v.now)
  text(c, 'LAST 7 DAYS', x + 126, 13, 18, MID, 'center')
  for (let i = 0; i < 7; i++) {
    const key = m.shiftKey(today, i - 6), d = v.hist[key], f = d ? m.fraction(v.s, d) : 0, bx = x + 19 + i * 34
    path(c, [[bx - 2, 118], [bx + 16, 118]], DIM, 2)
    if (f > 0) box(c, bx, 116 - 86 * f, 14, 86 * f, 3, i === 6 ? HI : undefined, i === 6 ? undefined : MID, 1.5)
    const [yy, mm, dd] = key.split('-').map(Number)
    text(c, 'SMTWTFS'[new Date(yy, mm - 1, dd, 12).getDay()], bx + 7, 132, 18, i === 6 ? HI : MID, 'center')
  }
}
function flame(c: C, x: number, y: number) {
  c.beginPath(); c.moveTo(x, y - 16); c.bezierCurveTo(x + 3, y - 6, x + 13, y - 2, x + 11, y + 7); c.bezierCurveTo(x + 9, y + 16, x - 9, y + 16, x - 11, y + 7); c.bezierCurveTo(x - 12, y, x - 7, y - 3, x - 5, y - 7); c.bezierCurveTo(x - 2, y - 2, x + 2, y - 7, x, y - 16)
  c.strokeStyle = HI; c.lineWidth = 3; c.stroke()
}
function habits(c: C, v: View) {
  if (v.heat) {
    heat(c, v.s, v.hist, m.dateKey(v.now), 30, 4)
    for (const [d, l] of [[0, 'M'], [3, 'T'], [6, 'S']] as const) text(c, l, 14, 13 + d * 19, 18, MID, 'center')
    const st = m.streaks(v.s, v.hist, m.dateKey(v.now), v.meta)
    flame(c, 298, 60); text(c, `${st.current}`, 364, 60, 56, HI, 'center', 100, 800); text(c, 'day streak', 364, 108, 18, MID, 'center', 120)
    text(c, `${st.best}`, 500, 60, 56, MID, 'center', 100, 800); text(c, 'best', 500, 108, 18, MID, 'center')
    return
  }
  const first = Math.max(0, Math.min(v.row - 2, v.s.habits.length - 5))
  v.s.habits.slice(first, first + 5).forEach((h, i) => {
    const y = 2 + i * 28, on = first + i === v.row, done = v.day.habits.includes(h.id)
    if (on) box(c, 2, y, 270, 27, 8, undefined, HI)
    box(c, 10, y + 4, 19, 19, 5, undefined, done ? HI : DIM)
    if (done) tick(c, 19, y + 13, 6, on ? HI : MID, 2.5)
    text(c, h.label, 40, y + 14, 20, on ? HI : MID, 'left', 226, on ? 700 : 500)
  })
  if (v.s.habits.length > 5) { const h = 136 / v.s.habits.length; c.fillStyle = MID; c.fillRect(276, 4 + first * h, 3, 5 * h) } // more below
  week(c, v, 290)
}

function evening(c: C, v: View) {
  if (v.page === 0) {
    const st = m.streaks(v.s, v.hist, m.dateKey(v.now), v.meta).current, done = m.habitsDone(v.s, v.day)
    const items: [string, number, string][] = [['morning', v.s.steps.filter((x) => v.day.done.includes(x.id)).length / (v.s.steps.length || 1), ''], ['habits', done / (v.s.habits.length || 1), `${done}/${v.s.habits.length}`], [`focus /${v.s.focusGoal}m`, v.day.focus / v.s.focusGoal, `${v.day.focus}m`], [`streak /${v.s.streakGoal}d`, st / v.s.streakGoal, `${st}d`]]
    items.forEach(([name, f, label], i) => { const x = 72 + i * 144; ring(c, x, 62, 48, f * (v.intro ?? 1), 6); text(c, label || `${Math.round(f * 100)}%`, x, 63, 24, HI, 'center', 80, 800); text(c, name, x, 130, 18, MID, 'center', 140) })
    return
  }
  const g = arcGeom(v.s)
  blocks(c, g, (i) => i < 3 ? [HI, 6, []] : [MID, 3, []])
  hours(c, g, 200)
  text(c, 'TOMORROW', 288, 44, 18, MID, 'center')
  g.list.slice(0, 3).forEach((b, i) => { const x = 98 + i * 190; text(c, m.clockMins(m.minsOf(b.time)), x, 88, 30, HI, 'center', 180, 800); text(c, b.label, x, 124, 20, MID, 'center', 180) })
}

function insights(c: C, v: View) {
  const x = m.insights(v.s, v.hist, m.dateKey(v.now)), grow = v.intro ?? 1
  if (!x.days) { text(c, 'No history yet', 288, 56, 34, HI, 'center', 540, 800); text(c, 'Tick a habit or finish a focus session', 288, 100, 20, MID, 'center'); return }
  if (v.page === 1) {
    const two = x.per.length > 5, rows = two ? 4 : 5, gap = two ? 35 : 28
    x.per.slice(0, 8).forEach((h, i) => {
      const px = (two ? Math.floor(i / rows) * 292 : 0) + 4, py = (two ? 4 : 0) + (i % rows) * gap + 14, bx = px + (two ? 98 : 160), len = two ? 66 : 250
      text(c, h.label, px, py, 18, MID, 'left', two ? 96 : 150, 500)
      path(c, [[bx, py], [bx + len, py]], FAINT, 3); if (h.rate > 0) box(c, bx, py - 5, len * h.rate * grow, 10, 2, undefined, h.rate >= 0.8 ? HI : MID, 1.5)
      text(c, `${Math.round(h.rate * 100)}%`, bx + len + 56, py, 18, MID, 'right', 560, 600)
      text(c, `${h.streak}d`, bx + len + (two ? 108 : 120), py, 18, MID, 'right')
    })
    return
  }
  const peak = Math.max(30, ...x.focus), px = (i: number) => 80 + i * 35.5, base = 120, H = 82
  path(c, [[66, base], [560, base]], DIM, 2); path(c, [[66, base - H], [560, base - H]], FAINT, 1)
  text(c, `${peak}m`, 62, base - H, 18, MID, 'right', 62); text(c, '0', 62, base, 18, MID, 'right')
  x.focus.forEach((mins, i) => { if (mins) box(c, px(i) - 7, base - (mins / peak) * H * grow, 14, (mins / peak) * H * grow, 2, undefined, i === 13 ? HI : DIM, 1.5) })
  let run: number[][] = []
  const pts = x.habits.map((f, i) => f === null ? null : [px(i), base - f * H * grow])
  for (const p of [...pts, null]) { if (p) run.push(p); else { if (run.length > 1) path(c, run, HI, 2); run = [] } }
  pts.forEach((p, i) => { if (p) circle(c, p[0], p[1], i === 13 ? 5 : 3, HI) })
  text(c, 'bars: focus   line: habits (top = all)', 308, 14, 18, MID, 'center')
  text(c, '14 days ago', 66, 136, 18, MID); text(c, 'today', 560, 136, 18, HI, 'right')
}

export const INTRO = [['TAP opens', 'SWIPE chooses', 'DOUBLE TAP goes back'], ['TAP then HOLD opens the menu', 'Tick half your habits', 'to keep a streak'], ['Edit your day on the phone', 'Try demo mode there', 'Tap to start']]
function intro(c: C, v: View) {
  box(c, 4, 4, 568, 120, 16, undefined, DIM, 1.5)
  INTRO[v.card].forEach((l, i) => text(c, l, 288, 30 + i * 34, 26, i === 0 ? HI : MID, 'center', 540, i === 0 ? 800 : 700))
  for (let i = 0; i < CARDS; i++) circle(c, 264 + i * 24, 135, 5, i === v.card ? HI : undefined, DIM)
}
function confetti(c: C, frame: number) {
  for (let i = 0; i < 18; i++) { const a = i * 2.39996, d = (8 - frame) * (9 + (i % 5) * 3), x = 144 + Math.cos(a) * d * 1.3, y = 72 + Math.sin(a) * d * 0.7 + (8 - frame) * (8 - frame) * 0.7; if (x > 6 && x < 282 && y < 142) circle(c, x, y, 2 + (i % 2), i % 2 ? HI : MID) }
}
export function render(c: C, v: View) {
  c.fillStyle = '#000'; c.fillRect(0, 0, 576, 144)
  ;({ day, morning, focus, break: brk, habits, evening, insights, intro })[v.screen](c, v)
  if (v.party) confetti(c, v.party)
}
export function quantise(c: C, w: number, h: number) { // the glasses show 16 grey levels
  const img = c.getImageData(0, 0, w, h), d = img.data
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.round(d[i] / 17) * 17
  c.putImageData(img, 0, 0)
}
