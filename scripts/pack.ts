// Pack the app with its dashboard widget. Default: values saved by the app, static endpoint, nothing sent.
// With RHYTHM_WIDGET_URL (the https address of server/server.ts): live widget and alerts.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { view } from '../server/view.ts'
import { widgetState } from '../src/widget.ts'
import * as m from '../src/model.ts'

const url = (process.env.RHYTHM_WIDGET_URL || '').replace(/\/+$/, '')
if (url && !/^https:\/\/[^/]+/.test(url)) throw new Error('RHYTHM_WIDGET_URL must start with https://')
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' })
run('npx', ['vite', 'build'])
fs.rmSync('dist/widget', { recursive: true, force: true })
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'))
const manifest = 'out/app.pack.json', out = process.env.RHYTHM_OUT || (url ? 'rhythm-widget.ehpk' : 'rhythm.ehpk')
// Without a server, the endpoint is a static {} file (docs/widget.json on GitHub Pages).
const STATIC = 'https://drrobotk.github.io/g2-rhythm/widget.json'
if (url) app.permissions = [...app.permissions.filter((p: { name: string }) => p.name !== 'network'), { name: 'network', desc: 'Widget and alerts: your block names, habit count and timer go to your widget server.', whitelist: [new URL(url).origin] }]

// Sample content shown until the first fetch: nothing personal.
const s = m.defaults(), at = Date.UTC(2026, 0, 5, 10, 10), blank = m.emptyDay()
const sample = widgetState(s, blank, {}, { best: 0 }, m.newTimer(s), at, 'Europe/London')
const response: Record<string, string> = url ? { ...view(JSON.parse(sample), at), asof: 'waiting' }
  : { next: 'Open Rhythm\nto show your day', stats: 'No data yet', timer: '', list: '', long: '', heatlabel: '', asof: '', ring: '', heat: '' }
const from = url ? 'data' : 'config'
const text = (containerID: number, containerName: string, xPosition: number, yPosition: number, width: number, height: number) => ({ containerID, containerName, xPosition, yPosition, width, height, content: '' })
const image = (containerID: number, containerName: string, xPosition: number, yPosition: number, width: number, height: number) => ({ containerID, containerName, xPosition, yPosition, width, height })
const view_ = (texts: ReturnType<typeof text>[], images: ReturnType<typeof image>[]) => ({ containerTotalNum: texts.length + images.length, textObject: texts, imageObject: images })
const layout = url ? {
  card: view_([text(1, 'head', 8, 8, 336, 64), text(2, 'habits', 132, 96, 212, 64), text(3, 'timer', 8, 204, 336, 32), text(4, 'asof', 8, 248, 336, 32)], [image(5, 'ring', 16, 84, 100, 100)]),
  expanded: view_([text(1, 'list', 16, 12, 420, 120), text(2, 'habits', 16, 196, 200, 64), text(3, 'timer', 232, 196, 328, 32), text(4, 'asof', 232, 232, 328, 32)], [image(5, 'ring', 460, 20, 100, 100), image(6, 'bar', 144, 144, 288, 32)]),
} : {
  card: view_([text(1, 'next', 8, 4, 336, 56), text(2, 'stats', 116, 68, 232, 56), text(3, 'list', 8, 164, 336, 84), text(4, 'asof', 8, 254, 336, 30)], [image(5, 'ring', 8, 62, 100, 100)]),
  expanded: view_([text(1, 'long', 8, 4, 304, 140), text(2, 'heatlabel', 328, 4, 240, 30), text(3, 'stats', 8, 156, 304, 56), text(4, 'timer', 8, 220, 304, 30), text(5, 'asof', 8, 254, 560, 30)], [image(6, 'heat', 328, 40, 232, 136)]),
}
const endpoint = url ? `${url}/widget` : STATIC
const keys = Object.keys(response)
const widget = {
  layout: 'layout.json',
  config: url ? { state: { type: 'string', source: { localStorage: 'rhythm.w.state' }, required: true } }
    : Object.fromEntries(keys.map((k) => [k, { type: 'string', source: { localStorage: `rhythm.w.${k}` }, required: false }])),
  interval: { seconds: url ? 60 : 900 },
  data: url ? { interval: 60, endpoint, request: { method: 'POST', url: endpoint, body: { state: { from: 'config.state' } } }, responseMap: Object.fromEntries(keys.map((k) => [k, `$.${k}`])) }
    : { interval: 900, endpoint, request: { method: 'GET', url: endpoint }, responseMap: {} },
  ...(url ? { notify: { interval: 60, endpoint: `${url}/notify` } } : {}),
  defaultData: url ? { config: { state: sample }, response } : { config: response, response: {} },
  bindings: Object.fromEntries(keys.map((k) => [k, { from: `${from}.${k}` }])),
}
fs.mkdirSync('dist/widget', { recursive: true })
fs.writeFileSync('dist/widget/layout.json', JSON.stringify(layout, null, 2))
fs.writeFileSync('dist/widget/manifest.json', JSON.stringify(widget, null, 2))
fs.mkdirSync('out', { recursive: true }); fs.writeFileSync(manifest, JSON.stringify(app, null, 2))
run('node', ['tests/dist_check.mjs', endpoint])
run('npx', ['evenhub', 'pack', manifest, 'dist', '--sdk-ver', '0.0.16', '-o', out])
