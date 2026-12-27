// Pure logic: data shapes, validation and repair, schedule, late trimming, habits, streaks, timer. No DOM, no SDK.
export type Block = { id: string; time: string; label: string; mins: number }
export type Step = { id: string; label: string; mins: number; icon: string }
export type Habit = { id: string; label: string }
export type Preset = { focus: number; rest: number }
export type Settings = {
  blocks: Block[]; steps: Step[]; habits: Habit[]; presets: Preset[]; demo: boolean; sun: boolean; wake: string
  clock: 'auto' | '12' | '24'; widget: boolean; alertTimer: boolean; alertBlocks: boolean; alertHabits: boolean; autoRest: boolean; walkTick: boolean; sessionGoal: number; focusGoal: number; streakGoal: number
}
// n and ok are a snapshot taken when the day was recorded, so later habit edits never rewrite history.
export type Day = { skipped: string[]; done: string[]; missed: string[]; runStart?: number; stepStart?: number; finishedAt?: number; habits: string[]; n?: number; ok?: boolean; focus: number; sessions: number; breaks: number; closed: boolean; walkM?: number }
export type History = Record<string, Day>
export type Meta = { best: number; carry?: { end: string; len: number } } // streak facts that outlive the 120-day prune
export type Timer = { mode: 'focus' | 'rest'; preset: number; state: 'idle' | 'run' | 'paused' | 'done'; startedAt: number; endAt: number; leftMs: number; totalMs: number }
export type Point = { lat: number; lon: number }
export type Walk = { at: Point; total: number; since: number }
export type Sun = { date: string; rise: number; set: number }

export const MAX = { label: 14, blocks: 16, steps: 8, habits: 8, presets: 4 }
export const LIMIT = { block: 720, step: 90, focus: 180, rest: 60 }
export const ICONS = ['light', 'water', 'stretch', 'dress', 'plan', 'walk', 'food', 'book']
let serial = 0
export const uid = (p: string) => `${p}${Date.now().toString(36)}${(serial++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`
const B = (time: string, label: string, mins: number): Block => ({ id: time + label, time, label, mins })
export const defaults = (): Settings => ({
  blocks: [B('07:00', 'Wake + light', 10), B('07:10', 'Move/stretch', 20), B('07:30', 'Plan top 3', 15), B('09:00', 'Focus', 110), B('11:00', 'Break', 15),
    B('13:00', 'Walk', 30), B('15:00', 'Focus', 100), B('17:30', 'Exercise', 45), B('19:00', 'Dinner/family', 90), B('21:30', 'Wind-down', 45), B('22:30', 'Sleep', 510)],
  steps: [['Light', 5], ['Water', 3], ['Stretch', 10], ['Dress', 12], ['Plan top 3', 10]].map(([label, mins], i) => ({ id: 's' + i, label: label as string, mins: mins as number, icon: ICONS[i] })),
  habits: ['Water', 'Walk 20m', 'Stretch', 'Read', 'Phone away'].map((label, i) => ({ id: 'h' + i, label })),
  presets: [{ focus: 25, rest: 5 }, { focus: 50, rest: 10 }, { focus: 15, rest: 3 }],
  demo: false, sun: false, wake: '07:00', clock: 'auto', widget: false, alertTimer: true, alertBlocks: false, alertHabits: false, autoRest: false, walkTick: true, sessionGoal: 4, focusGoal: 100, streakGoal: 7,
})
export const emptyDay = (): Day => ({ skipped: [], done: [], missed: [], habits: [], focus: 0, sessions: 0, breaks: 0, closed: false })
export const isEmptyDay = (d: Day) => !d.skipped.length && !d.done.length && !d.missed.length && !d.habits.length && !d.focus && !d.breaks && !d.closed && !d.walkM && !d.runStart && !d.stepStart

// ---- time: always local hours and minutes, never "milliseconds since midnight" (clock-change days) ----
const pad = (n: number) => String(n).padStart(2, '0')
export const dateKey = (ts: number) => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const shiftKey = (key: string, days: number) => { const [y, m, d] = key.split('-').map(Number); return dateKey(new Date(y, m - 1, d + days, 12).getTime()) }
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 86400e3)
let hour12 = false
export const setHour12 = (on: boolean) => { hour12 = on }
export const uses12h = (pref: Settings['clock'], country: string) => pref === '12' || (pref === 'auto' && ['US', 'CA', 'AU', 'NZ', 'PH', 'IN', 'PK', 'BD', 'EG', 'SA', 'CO', 'MY'].includes(country))
export const clockMins = (mins: number) => { const t = ((mins % 1440) + 1440) % 1440, h = Math.floor(t / 60), mm = pad(Math.floor(t % 60)); return hour12 ? `${h % 12 || 12}:${mm}${h < 12 ? 'am' : 'pm'}` : `${pad(h)}:${mm}` }
export const localMins = (ts: number) => { const d = new Date(ts); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60 }
export const clock = (ts: number) => clockMins(localMins(ts))
export const greeting = (ts: number) => { const h = new Date(ts).getHours(); return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening' }
export const validTime = (t: unknown) => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
export const minsOf = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m }
export const atTime = (now: number, mins: number) => { const d = new Date(now); d.setHours(0, mins, 0, 0); return d.getTime() }
export const hm = (mins: number) => mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h ${pad(mins % 60)}m`
export const mmss = (ms: number) => { const s = Math.ceil(Math.abs(ms) / 1000); return `${pad(Math.floor(s / 60))}:${pad(s % 60)}` }
export const km = (metres: number) => metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(2)} km`

// ---- validation and repair: anything stored or typed is made safe before use ----
const obj = (v: unknown): Record<string, unknown> => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {}
const list = (v: unknown) => Array.isArray(v) ? v : []
const num = (v: unknown, lo: number, hi: number, or: number) => typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : or
export const cleanText = (v: unknown) => String(v ?? '').replace(/[^\x20-\x7e]/g, '').trim().slice(0, MAX.label)
export function repairSettings(raw: unknown): Settings {
  const r = obj(raw), d = defaults(), ids = new Set<string>()
  const id = (v: unknown, p: string) => { let x = typeof v === 'string' && v ? v : uid(p); while (ids.has(x)) x = uid(p); ids.add(x); return x }
  const take = <T>(v: unknown, max: number, fn: (x: Record<string, unknown>) => T | null, or: T[]) => { const out = list(v).map((x) => fn(obj(x))).filter((x): x is T => x !== null).slice(0, max); return out.length ? out : or }
  return {
    blocks: take<Block>(r.blocks, MAX.blocks, (x) => validTime(x.time) && cleanText(x.label) ? { id: id(x.id, 'b'), time: x.time as string, label: cleanText(x.label), mins: num(x.mins, 1, LIMIT.block, 30) } : null, d.blocks),
    steps: take<Step>(r.steps, MAX.steps, (x) => cleanText(x.label) ? { id: id(x.id, 's'), label: cleanText(x.label), mins: num(x.mins, 1, LIMIT.step, 5), icon: ICONS.includes(x.icon as string) ? x.icon as string : 'plan' } : null, d.steps),
    habits: take<Habit>(r.habits, MAX.habits, (x) => cleanText(x.label) ? { id: id(x.id, 'h'), label: cleanText(x.label) } : null, d.habits),
    presets: take<Preset>(r.presets, MAX.presets, (x) => typeof x.focus === 'number' ? { focus: num(x.focus, 1, LIMIT.focus, 25), rest: num(x.rest, 1, LIMIT.rest, 5) } : null, d.presets),
    demo: r.demo === true, sun: r.sun === true, wake: validTime(r.wake) ? r.wake as string : d.wake,
    clock: r.clock === '12' || r.clock === '24' ? r.clock : 'auto', widget: r.widget === true, alertTimer: r.alertTimer !== false, alertBlocks: r.alertBlocks === true, alertHabits: r.alertHabits === true, autoRest: r.autoRest === true, walkTick: r.walkTick !== false,
    sessionGoal: num(r.sessionGoal, 1, 12, 4), focusGoal: num(r.focusGoal, 10, 600, 100), streakGoal: num(r.streakGoal, 1, 100, 7),
  }
}
const strings = (v: unknown) => [...new Set(list(v).filter((x): x is string => typeof x === 'string'))]
export function repairDay(raw: unknown): Day {
  const r = obj(raw), opt = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : undefined
  const d: Day = { skipped: strings(r.skipped), done: strings(r.done), missed: strings(r.missed), habits: strings(r.habits), focus: num(r.focus, 0, 1440, 0), sessions: num(r.sessions, 0, 99, 0), breaks: num(r.breaks, 0, 99, 0), closed: r.closed === true }
  for (const k of ['runStart', 'stepStart', 'finishedAt', 'walkM'] as const) if (opt(r[k]) !== undefined) d[k] = opt(r[k])
  if (opt(r.n) !== undefined) { d.n = num(r.n, 0, MAX.habits, 0); d.ok = r.ok === true }
  return d
}
export const repairHistory = (raw: unknown): History => Object.fromEntries(Object.entries(obj(raw)).filter(([k]) => /^\d{4}-\d\d-\d\d$/.test(k)).map(([k, v]) => [k, repairDay(v)]))
export const repairMeta = (raw: unknown): Meta => { const r = obj(raw), c = obj(r.carry); return { best: num(r.best, 0, 100000, 0), ...(typeof c.end === 'string' ? { carry: { end: c.end, len: num(c.len, 0, 100000, 0) } } : {}) } }
export function repairTimer(raw: unknown, s: Settings): Timer {
  const r = obj(raw), mode = r.mode === 'rest' ? 'rest' : 'focus', base = newTimer(s, num(r.preset, 0, 3, 0), mode)
  if (!['run', 'paused', 'done'].includes(r.state as string) || typeof r.totalMs !== 'number' || !(r.totalMs > 0)) return base
  const totalMs = Math.min(r.totalMs, LIMIT.focus * 60000), endAt = typeof r.endAt === 'number' ? r.endAt : 0
  return { ...base, state: r.state as Timer['state'], totalMs, endAt, startedAt: typeof r.startedAt === 'number' ? r.startedAt : endAt - totalMs, leftMs: num(r.leftMs, 0, totalMs, 0) }
}
export const repairSun = (raw: unknown): Sun | null => { const r = obj(raw); return typeof r.date === 'string' && typeof r.rise === 'number' && typeof r.set === 'number' ? { date: r.date, rise: r.rise, set: r.set } : null }
export const repairWalk = (raw: unknown, now: number): Walk | null => { const r = obj(raw), a = obj(r.at); return typeof a.lat === 'number' && typeof a.lon === 'number' && typeof r.total === 'number' && typeof r.since === 'number' && now - r.since < 6 * 3600e3 ? { at: { lat: a.lat, lon: a.lon }, total: r.total, since: r.since } : null }

export function validate(s: Settings): string {
  if (!validTime(s.wake)) return 'Wake time must be HH:MM.'
  const rules: [keyof typeof MAX & keyof Settings, [string, number][], boolean][] = [['blocks', [['mins', LIMIT.block]], true], ['steps', [['mins', LIMIT.step]], true], ['habits', [], true], ['presets', [['focus', LIMIT.focus], ['rest', LIMIT.rest]], false]]
  for (const [name, numbers, labelled] of rules) {
    const rows = s[name as 'blocks'] as unknown as Record<string, unknown>[]
    if (!rows.length) return `Keep at least one of the ${name}.`
    if (rows.length > MAX[name as 'blocks']) return `At most ${MAX[name as 'blocks']} ${name}.`
    for (const row of rows) {
      if (labelled) { const l = String(row.label ?? ''); if (!l.trim() || l.length > MAX.label) return `${name}: names need 1 to ${MAX.label} characters.`; if (/[^\x20-\x7e]/.test(l)) return `${name}: use plain letters and numbers (the glasses font is limited).` }
      for (const [k, max] of numbers) { const v = row[k]; if (!(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max)) return `${name}: ${k === 'mins' ? 'minutes' : k} must be 1 to ${max}.` }
    }
  }
  for (const name of ['steps', 'habits'] as const) if (new Set(s[name].map((x) => x.label.trim().toLowerCase())).size !== s[name].length) return `${name}: two have the same name.`
  if (s.blocks.some((b) => !validTime(b.time))) return 'blocks: enter a time as HH:MM.'
  if (new Set(s.blocks.map((b) => b.time)).size !== s.blocks.length) return 'blocks: two blocks start at the same time.'
  return ''
}

// ---- schedule ----
export const sorted = (blocks: Block[]) => [...blocks].sort((a, b) => minsOf(a.time) - minsOf(b.time))
export type BlockState = 'past' | 'now' | 'next' | 'future' | 'skipped'
export function span(list: Block[], i: number) { const start = minsOf(list[i].time); return [start, Math.min(start + list[i].mins, i + 1 < list.length ? minsOf(list[i + 1].time) : start + list[i].mins)] }
export function schedule(blocks: Block[], now: number, skipped: string[]) {
  const items = sorted(blocks), t = localMins(now)
  let next = -1, current = -1, at = t
  const states: BlockState[] = items.map((b, i) => {
    const [start, end] = span(items, i)
    if (skipped.includes(b.id)) return 'skipped'
    if (t >= start && t < end) { current = i; return 'now' }
    if (t >= end) return 'past'
    if (next < 0) { next = i; return 'next' }
    return 'future'
  })
  if (current < 0 && items.length) { // a block that started yesterday and runs past midnight
    const i = items.length - 1, [start, end] = span(items, i), first = minsOf(items[0].time)
    if (end > 1440 && t < Math.min(end - 1440, first) && !skipped.includes(items[i].id) && start > t) { current = i; at = t + 1440; states[i] = 'now' }
  }
  return { list: items, states, now: current >= 0 ? items[current] : undefined, next: next >= 0 ? items[next] : undefined, until: next >= 0 ? Math.ceil(minsOf(items[next].time) - t) : 0, t: at }
}

// Late trimming. Whatever is left is squeezed to finish at wake time + planned length.
// Below half the planned time there is nothing sensible to trim to, so steps run at full length.
export function morningPlan(s: Settings, day: Day, now: number) {
  const total = s.steps.reduce((a, x) => a + x.mins, 0), startMin = minsOf(s.wake), endMin = startMin + total
  const rest = s.steps.filter((x) => !day.done.includes(x.id) && !day.missed.includes(x.id))
  const current = rest[0], from = localMins(day.stepStart ?? now), need = rest.reduce((a, x) => a + x.mins, 0), avail = Math.floor(endMin - from)
  const early = from < startMin - 180, short = !early && need > avail, trim = short && avail >= Math.max(rest.length, Math.ceil(need / 2))
  let alloc = rest.map((x) => x.mins)
  if (trim) {
    const exact = rest.map((x) => (x.mins * avail) / need)
    alloc = exact.map((x) => Math.max(1, Math.floor(x)))
    let spare = avail - alloc.reduce((a, b) => a + b, 0)
    for (const i of exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]).map((x) => x[1])) { if (spare <= 0) break; alloc[i]++; spare-- }
  }
  const leftMs = current ? alloc[0] * 60000 - (day.stepStart ? now - day.stepStart : 0) : 0
  return { current, rest, alloc, late: trim ? need - avail : 0, past: short && !trim, endMin, leftMs, index: s.steps.length - rest.length, total: s.steps.length, plannedMins: total }
}

// ---- habits and streaks ----
export const habitsDone = (s: Settings, day: Day) => s.habits.filter((h) => day.habits.includes(h.id)).length
export function stamp(s: Settings, d: Day): Day { d.n = s.habits.length; d.ok = d.n > 0 && habitsDone(s, d) >= Math.ceil(d.n / 2); return d }
export const counts = (s: Settings, d?: Day) => !!d && (d.ok ?? (s.habits.length > 0 && habitsDone(s, d) >= Math.ceil(s.habits.length / 2)))
export const fraction = (s: Settings, d: Day) => { const n = d.n ?? s.habits.length; return n ? Math.min(1, (d.n === undefined ? habitsDone(s, d) : d.habits.length) / n) : 0 }
export function completion(s: Settings, day: Day) {
  const n = s.steps.length + s.habits.length
  return n ? Math.round((100 * (s.steps.filter((x) => day.done.includes(x.id)).length + habitsDone(s, day))) / n) : 0
}
export function streaks(s: Settings, h: History, today: string, meta: Meta = { best: 0 }) {
  let current = 0, key = counts(s, h[today]) ? today : shiftKey(today, -1)
  while (counts(s, h[key])) { current++; key = shiftKey(key, -1) }
  if (meta.carry?.end === key) current += meta.carry.len
  let best = 0, run = 0, prev = ''
  for (const k of Object.keys(h).sort()) {
    if (!counts(s, h[k])) continue
    run = prev && shiftKey(prev, 1) === k ? run + 1 : meta.carry && shiftKey(meta.carry.end, 1) === k ? meta.carry.len + 1 : 1
    prev = k; best = Math.max(best, run)
  }
  return { current, best: Math.max(best, meta.best, current) }
}
export function habitStreak(h: History, id: string, today: string) {
  let n = 0, key = h[today]?.habits.includes(id) ? today : shiftKey(today, -1)
  while (h[key]?.habits.includes(id)) { n++; key = shiftKey(key, -1) }
  return n
}
export function prune(s: Settings, h: History, today: string, meta: Meta, keep = 120) {
  const cut = shiftKey(today, -keep), best = streaks(s, h, today, meta).best
  const old = Object.keys(h).filter((k) => k < cut)
  if (!old.length) return { h, meta: { ...meta, best } }
  let end = shiftKey(cut, -1), len = 0, key = end
  while (counts(s, h[key])) { len++; key = shiftKey(key, -1) }
  if (meta.carry?.end === key) len += meta.carry.len
  return { h: Object.fromEntries(Object.entries(h).filter(([k]) => k >= cut)) as History, meta: { best, ...(len ? { carry: { end, len } } : {}) } as Meta }
}

// ---- insights: recorded days only; today is left out of averages until it is over ----
export function insights(s: Settings, h: History, today: string, days = 14) {
  const keys = Array.from({ length: days }, (_, i) => shiftKey(today, i - days + 1))
  const real = (k: string) => h[k] && !isEmptyDay(h[k])
  const avg = (ks: string[]) => { const v = ks.filter(real).map((k) => fraction(s, h[k])); return v.length ? Math.round((100 * v.reduce((a, b) => a + b, 0)) / v.length) : null }
  const past = (from: number, n: number) => Array.from({ length: n }, (_, i) => shiftKey(today, -(from + i)))
  const recorded = Object.keys(h).filter((k) => real(k) && daysBetween(k, today) < 28).sort()
  const span = recorded.length ? daysBetween(recorded[0], today) + 1 : 0
  const week = avg(past(1, 7)), before = avg(past(8, 7))
  return {
    focus: keys.map((k) => h[k]?.focus ?? 0), habits: keys.map((k) => real(k) ? fraction(s, h[k]) : null), total: keys.reduce((a, k) => a + (h[k]?.focus ?? 0), 0),
    week, trend: week !== null && before !== null ? week - before : null, days: span,
    per: s.habits.map((x) => ({ label: x.label, rate: span ? recorded.filter((k) => h[k].habits.includes(x.id)).length / span : 0, streak: habitStreak(h, x.id, today) })),
  }
}

export function smartScreen(s: Settings, day: Day, timer: { state: string }, now: number) {
  if (timer.state === 'run' || timer.state === 'paused') return 'focus' as const
  const p = morningPlan(s, day, now), t = localMins(now)
  if (p.current && t >= minsOf(s.wake) - 30 && t <= p.endMin + 60) return 'morning' as const
  const wind = sorted(s.blocks).find((b) => /wind|bed/i.test(b.label))
  if (!day.closed && t >= (wind ? minsOf(wind.time) : 1260)) return 'evening' as const
  return 'day' as const
}

export function demoHistory(s: Settings, today: string): History {
  const h: History = {}
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 56; i >= 0; i--) {
    const strength = i < 9 ? 0.92 : 0.35 + 0.4 * (1 - i / 56), day = emptyDay()
    day.habits = s.habits.filter((_, j) => rnd() < strength || (i < 9 && j < Math.ceil(s.habits.length / 2))).map((x) => x.id)
    day.done = s.steps.filter(() => rnd() < strength + 0.1).map((x) => x.id)
    day.focus = Math.round(rnd() * 6) * 25; day.sessions = Math.round(day.focus / 25); day.breaks = Math.round(rnd() * 3)
    if (i === 0) { day.habits = s.habits.slice(0, 2).map((x) => x.id); day.done = []; day.focus = 50; day.sessions = 2; day.breaks = 1 }
    h[shiftKey(today, -i)] = stamp(s, day)
  }
  return h
}

// ---- focus timer: timestamps are the truth ----
export function newTimer(s: Settings, preset = 0, mode: Timer['mode'] = 'focus'): Timer {
  const i = preset % Math.max(1, s.presets.length), p = s.presets[i] ?? { focus: 25, rest: 5 }, total = (mode === 'focus' ? p.focus : p.rest) * 60000
  return { mode, preset: i, state: 'idle', startedAt: 0, endAt: 0, leftMs: total, totalMs: total }
}
export const remaining = (t: Timer, now: number) => t.state === 'run' ? Math.max(0, t.endAt - now) : t.leftMs
export const start = (t: Timer, now: number): Timer => ({ ...t, state: 'run', startedAt: t.state === 'paused' ? t.startedAt : now, endAt: now + t.leftMs })
export const pause = (t: Timer, now: number): Timer => ({ ...t, state: 'paused', leftMs: remaining(t, now) })
// Ends a session. Minutes belong to the day it started. "stale" means it finished long ago: log it, say nothing.
export function settle(t: Timer, now: number, early = false) {
  if (t.state === 'idle' || t.state === 'done' || (!early && remaining(t, now) > 0)) return null
  const used = t.totalMs - remaining(t, now)
  return { timer: { ...t, state: 'done' as const, leftMs: 0 }, minutes: t.mode === 'focus' ? Math.round(used / 60000) : 0, date: dateKey(t.startedAt || now), stale: t.state === 'run' && now - t.endAt > 3 * 3600e3 }
}
