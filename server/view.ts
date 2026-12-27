// Pure functions: shared state + time -> widget texts, pictures and at most one alert.
import zlib from 'node:zlib'
import * as m from '../src/model.ts'
import type { Shared } from '../src/widget.ts'

const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or)
export function parse(raw: unknown): Shared | null {
  let x: Record<string, unknown>
  try { x = JSON.parse(String(raw)) } catch { return null }
  if (!x || x.v !== 1 || !Array.isArray(x.blocks)) return null
  const blocks = x.blocks.slice(0, m.MAX.blocks).filter((b): b is [number, number, string] => Array.isArray(b) && typeof b[0] === 'number' && typeof b[1] === 'number').map((b) => [Math.min(1439, Math.max(0, b[0])), Math.min(m.LIMIT.block, Math.max(1, b[1])), m.cleanText(b[2])] as [number, number, string])
  const t = Array.isArray(x.timer) ? x.timer : [], a = Array.isArray(x.alerts) ? x.alerts : []
  let tz = String(x.tz)
  try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }) } catch { tz = 'Europe/London' }
  return { v: 1, tz, date: String(x.date).slice(0, 10), blocks, n: num(x.n), done: num(x.done), streak: num(x.streak), focus: num(x.focus), demo: x.demo === true, timer: [String(t[0]), String(t[1]), num(t[2])], alerts: [a[0] === true, a[1] === true, a[2] === true] }
}
export function local(now: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]))
  return { date: `${p.year}-${p.month}-${p.day}`, mins: Number(p.hour) * 60 + Number(p.minute) }
}
// A new day starts empty; a streak survives only if yesterday counted.
export function today(x: Shared, date: string) {
  if (x.date === date) return x
  const counted = x.n > 0 && x.done >= Math.ceil(x.n / 2)
  return { ...x, done: 0, focus: 0, streak: m.shiftKey(x.date || date, 1) === date && counted ? x.streak : 0, blocks: x.blocks }
}
function around(x: Shared, mins: number) {
  const list = x.blocks
  const end = (i: number) => Math.min(list[i][0] + list[i][1], i + 1 < list.length ? list[i + 1][0] : list[i][0] + list[i][1])
  let cur = list.findIndex((b, i) => mins >= b[0] && mins < end(i))
  if (cur < 0 && list.length && end(list.length - 1) > 1440 && mins < end(list.length - 1) - 1440) cur = list.length - 1
  return { now: cur >= 0 ? list[cur] : undefined, upcoming: list.filter((b) => b[0] > mins) }
}

// ---- pictures: 8-bit grey PNG drawn pixel by pixel ----
export function png(w: number, h: number, pixel: (x: number, y: number) => number) {
  const raw = Buffer.alloc((w + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = pixel(x, y)
  const chunk = (type: string, data: Buffer) => { const body = Buffer.concat([Buffer.from(type), data]), head = Buffer.alloc(4), crc = Buffer.alloc(4); head.writeUInt32BE(data.length); crc.writeUInt32BE(zlib.crc32(body)); return Buffer.concat([head, body, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]).toString('base64')
}
export const ring = (frac: number) => png(100, 100, (px, py) => {
  const dx = px - 49.5, dy = py - 49.5, r = Math.hypot(dx, dy)
  if (r < 36 || r > 48) return 0
  const turn = (Math.atan2(dx, -dy) / (2 * Math.PI) + 1) % 1
  return turn < frac ? 255 : r < 38 || r > 46 ? 85 : 0
})
export const dayBar = (x: Shared, mins: number) => {
  const a = x.blocks[0]?.[0] ?? 420, z = Math.max(a + 60, ...x.blocks.map((b) => Math.min(1440, b[0] + b[1])))
  const at = (px: number) => a + (px / 287) * (z - a), mark = Math.round(((mins - a) / (z - a)) * 287)
  return png(288, 32, (px, py) => {
    if (mins >= a && mins <= z && Math.abs(px - mark) < 2) return 255
    if (py < 12 || py > 22) return 0
    const t = at(px), b = x.blocks.find((b, i) => t >= b[0] + 3 && t < Math.min(b[0] + b[1], x.blocks[i + 1]?.[0] ?? 1440) - 3)
    if (!b) return 0
    const edge = py <= 13 || py >= 21 || t < b[0] + 8 || t > Math.min(b[0] + b[1], x.blocks[x.blocks.indexOf(b) + 1]?.[0] ?? 1440) - 8 // outlined block
    return edge ? (t < mins ? 119 : 221) : t <= mins && mins < b[0] + b[1] ? 204 : 0
  })
}

export function view(x: Shared, now: number) {
  const l = local(now, x.tz), d = today(x, l.date), a = around(d, l.mins), tag = d.demo ? 'DEMO ' : ''
  const frac = d.n ? d.done / d.n : 0, next = a.upcoming[0]
  const running = d.timer[1] === 'run' && d.timer[2] > now ? `${d.timer[0] === 'rest' ? 'Rest' : 'Focus'} ends ${m.clockMins(local(d.timer[2], d.tz).mins)}` : ''
  const nowLine = a.now ? `${tag}Now: ${a.now[2]}` : `${tag}${next ? 'Free now' : 'Day complete'}`
  const nextLine = next ? `Next ${m.clockMins(next[0])} ${next[2]}` : 'Nothing else today'
  return {
    head: `${nowLine}\n${nextLine}`, habits: `Habits ${d.done}/${d.n}\nStreak ${d.streak}d`, timer: running || `Focus ${d.focus} min`, asof: `as of ${m.clockMins(l.mins)}`,
    list: [nowLine, ...a.upcoming.slice(0, 3).map((b) => `${m.clockMins(b[0])}  ${b[2]}`)].join('\n'),
    ring: ring(frac), bar: dayBar(d, l.mins),
  }
}

// Alerts have stable ids, so the Even app shows each only once.
export function alerts(x: Shared, now: number) {
  const l = local(now, x.tz), d = today(x, l.date), out: { id: string; title: string; description: string }[] = [], [timer, blocks, habits] = d.alerts
  if (d.demo) return out
  const [mode, state, endAt] = d.timer
  if (timer && state === 'run' && endAt <= now && now - endAt < 30 * 60000) out.push({ id: `t${endAt}`, title: mode === 'rest' ? 'Rest over' : 'Focus done', description: mode === 'rest' ? 'Back to it when you are ready.' : 'Time for a break.' })
  const started = d.blocks.find((b) => l.mins >= b[0] && l.mins < b[0] + Math.min(10, b[1]))
  if (blocks && started) out.push({ id: `b${l.date}-${started[0]}`, title: started[2], description: `Starts ${m.clockMins(started[0])}.` })
  const open = Math.ceil(d.n / 2) - d.done
  if (habits && l.mins >= 20 * 60 && open > 0) out.push({ id: `h${l.date}`, title: 'Keep your streak', description: `${open} more habit${open === 1 ? '' : 's'} to count today.` })
  return out
}
