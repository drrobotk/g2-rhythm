import { readFileSync } from 'node:fs'
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))
export default { base: './', define: { __VERSION__: JSON.stringify(version), __WIDGET__: JSON.stringify(!!process.env.RHYTHM_WIDGET_URL) }, build: { target: 'es2022', modulePreload: { polyfill: false } } }
