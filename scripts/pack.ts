// Pack the app. With RHYTHM_WIDGET_URL (the https address of server/server.ts) the package also has the
// dashboard widget and alerts; without it, the package has neither.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { view } from '../server/view.ts'
import { widgetState } from '../src/widget.ts'
import * as m from '../src/model.ts'

const url = (process.env.RHYTHM_WIDGET_URL || '').replace(/\/+$/, '')
if (url && !/^https:\/\/[^/]+/.test(url)) throw new Error('RHYTHM_WIDGET_URL must start with https://')
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: 'inherit' })
run('npx', ['vite', 'build'])
run('node', ['tests/dist_check.mjs'])
let manifest = 'app.json', out = process.env.RHYTHM_OUT || 'rhythm.ehpk'
if (url) {
  const app = JSON.parse(fs.readFileSync('app.json', 'utf8'))
  app.permissions.push({ name: 'network', desc: 'Widget and alerts: your block names, habit count and timer go to your widget server.', whitelist: [url] })
  manifest = 'dist/app.widget.json'; out = process.env.RHYTHM_OUT || 'rhythm-widget.ehpk'
  // Sample content shown until live data arrives: the built-in routine, nothing personal.
  const s = m.defaults(), at = Date.UTC(2026, 0, 5, 10, 10), sample = widgetState(s, m.emptyDay(), {}, { best: 0 }, m.newTimer(s), at, 'Europe/London')
  const data = view(JSON.parse(sample), at), response = { ...data, asof: 'waiting' }
  const text = (containerID: number, containerName: string, xPosition: number, yPosition: number, width: number, height: number) => ({ containerID, containerName, xPosition, yPosition, width, height, content: '' })
  const image = (containerID: number, containerName: string, xPosition: number, yPosition: number, width: number, height: number) => ({ containerID, containerName, xPosition, yPosition, width, height })
  const layout = {
    card: { containerTotalNum: 5, textObject: [text(1, 'head', 8, 8, 336, 64), text(2, 'habits', 132, 96, 212, 64), text(3, 'timer', 8, 204, 336, 32), text(4, 'asof', 8, 248, 336, 32)], imageObject: [image(5, 'ring', 16, 84, 100, 100)] },
    expanded: { containerTotalNum: 6, textObject: [text(1, 'list', 16, 12, 420, 120), text(2, 'habits', 16, 196, 200, 64), text(3, 'timer', 232, 196, 328, 32), text(4, 'asof', 232, 232, 328, 32)], imageObject: [image(5, 'ring', 460, 20, 100, 100), image(6, 'bar', 144, 144, 288, 32)] },
  }
  const widget = {
    layout: 'layout.json',
    config: { state: { type: 'string', source: { localStorage: 'rhythm.w.state' }, required: true } },
    interval: { seconds: 60 },
    data: { interval: 60, endpoint: `${url}/widget`, request: { method: 'POST', url: `${url}/widget`, body: { state: { from: 'config.state' } } }, responseMap: Object.fromEntries(Object.keys(response).map((k) => [k, `$.${k}`])) },
    notify: { interval: 60, endpoint: `${url}/notify` },
    defaultData: { config: { state: sample }, response },
    bindings: Object.fromEntries(Object.keys(response).map((k) => [k, { from: `data.${k}` }])),
  }
  fs.mkdirSync('dist/widget', { recursive: true })
  fs.writeFileSync('dist/widget/layout.json', JSON.stringify(layout, null, 2))
  fs.writeFileSync('dist/widget/manifest.json', JSON.stringify(widget, null, 2))
  fs.writeFileSync(manifest, JSON.stringify(app, null, 2))
}
run('npx', ['evenhub', 'pack', manifest, 'dist', '--sdk-ver', '0.0.16', '-o', out])
