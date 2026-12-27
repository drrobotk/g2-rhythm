// Release bundle hygiene: no test hooks, no network code, no local paths, no placeholder hosts.
import fs from 'node:fs'
import path from 'node:path'
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)])
const files = walk('dist').filter((f) => !f.startsWith('dist/widget/')), bad = [] // widget files are written after this check, from your own URL
const rules = [['test hook', /location\.hash|rhythmStats|VITE_RHYTHM_TEST/], ['network call', /\bfetch\s*\(\s*["'`]https?|XMLHttpRequest|new WebSocket|sendBeacon|EventSource\(/], ['placeholder host', /\.invalid\b/], ['local path', /\/root\/|\/home\/[a-z]|\/Users\//]]
for (const f of files) { const s = fs.readFileSync(f, 'utf8'); for (const [name, re] of rules) if (re.test(s)) bad.push(`${f}: ${name}: ${s.match(re)[0]}`) }
console.log(bad.join('\n'))
console.log(`${bad.length ? 'FAIL' : 'PASS'} dist check: ${files.join(', ')}`)
process.exit(bad.length ? 1 : 0)
