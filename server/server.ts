// Widget and alert server for Rhythm. No dependencies. Put it behind HTTPS (a tailnet or a reverse proxy).
//   POST /widget  {"state": "..."}        -> widget data
//   POST /notify  {"receivedIds": [...]}  -> at most one alert for this recipient
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { parse, view, alerts } from './view.ts'
import type { Shared } from '../src/widget.ts'

const PORT = Number(process.env.PORT || 8882), DIR = process.env.STATE_DIR || path.join(import.meta.dirname, '.state'), FILE = path.join(DIR, 'recipients.json')
type Entry = { state: Shared; acked: string[]; seen: number }
let people: Record<string, Entry> = {}
try { people = JSON.parse(fs.readFileSync(FILE, 'utf8')) } catch {}
const persist = () => { fs.mkdirSync(DIR, { recursive: true, mode: 0o700 }); fs.writeFileSync(FILE, JSON.stringify(people), { mode: 0o600 }) }
const prune = (now: number) => { const keep = Object.entries(people).filter(([, e]) => now - e.seen < 30 * 86400e3).sort((a, b) => b[1].seen - a[1].seen).slice(0, 20); people = Object.fromEntries(keep) }

export const server = http.createServer(async (req, res) => {
  const send = (code: number, body: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)) }
  try {
    if (req.method !== 'POST') return send(405, {})
    let raw = ''
    for await (const chunk of req) { raw += chunk; if (raw.length > 8000) return send(413, {}) }
    const body = JSON.parse(raw), id = String(req.headers['x-evenhub-recipient-id'] ?? '').slice(0, 128), now = Date.now(), url = new URL(req.url!, 'http://x').pathname
    if (url === '/widget') {
      const state = parse(body.state)
      if (!state) return send(400, { error: 'bad state' })
      if (id) { people[id] = { state, acked: people[id]?.acked ?? [], seen: now }; prune(now); persist() }
      return send(200, view(state, now))
    }
    if (url === '/notify') {
      const who = people[id]
      if (!id || !who) return send(200, {})
      const got = Array.isArray(body.receivedIds) ? body.receivedIds.slice(0, 64).map(String) : []
      who.acked = [...new Set([...who.acked, ...got])].slice(-100); who.seen = now; persist()
      const next = alerts(who.state, now).find((a) => !who.acked.includes(a.id))
      return send(200, next ? { notification: { available: true, ...next } } : {})
    }
    send(404, {})
  } catch { send(400, {}) }
})
if (process.argv[1] === import.meta.filename) server.listen(PORT, '127.0.0.1', () => console.log(`rhythm widget server on 127.0.0.1:${PORT}`))
