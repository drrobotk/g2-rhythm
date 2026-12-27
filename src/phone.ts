// Phone page: live preview of the glasses, editors for the routine, demo, backup and reset.
// Routine edits apply on Save. Switches and data actions apply at once and say so.
import * as m from './model.ts'
import { render, CHIPS, CHIP_NAMES, type View, type Screen } from './render.ts'
import { captions } from './captions.ts'

declare const __VERSION__: string
declare const __WIDGET__: boolean
type Api = { locateSun: () => Promise<string>; view: (o?: Partial<View>) => View; apply: (s: m.Settings) => void; setDemo: (on: boolean) => void; resetAll: () => Promise<void>; restoreSkipped: () => void; exportData: () => string; importData: (text: string) => string; settings: () => m.Settings; problem: () => string }
type Field = { key: string; type: 'time' | 'text' | 'number' | 'icon'; name: string; max?: number }
type ListId = 'blocks' | 'steps' | 'habits' | 'presets'
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const LISTS: { id: ListId; fields: Field[]; blank: () => Record<string, unknown> }[] = [
  { id: 'blocks', fields: [{ key: 'label', type: 'text', name: 'Block name' }, { key: 'time', type: 'time', name: 'Starts' }, { key: 'mins', type: 'number', name: 'Minutes', max: m.LIMIT.block }], blank: () => ({ id: m.uid('b'), time: '12:00', label: 'New block', mins: 30 }) },
  { id: 'steps', fields: [{ key: 'label', type: 'text', name: 'Step name' }, { key: 'icon', type: 'icon', name: 'Icon' }, { key: 'mins', type: 'number', name: 'Minutes', max: m.LIMIT.step }], blank: () => ({ id: m.uid('s'), label: 'New step', mins: 5, icon: 'plan' }) },
  { id: 'habits', fields: [{ key: 'label', type: 'text', name: 'Habit name' }], blank: () => ({ id: m.uid('h'), label: 'New habit' }) },
  { id: 'presets', fields: [{ key: 'focus', type: 'number', name: 'Focus minutes', max: m.LIMIT.focus }, { key: 'rest', type: 'number', name: 'Rest minutes', max: m.LIMIT.rest }], blank: () => ({ focus: 25, rest: 5 }) },
]
const OPTIONS: { key: 'wake' | 'clock' | 'sessionGoal' | 'focusGoal' | 'streakGoal' | 'autoRest' | 'walkTick'; name: string; type: 'time' | 'number' | 'check' | 'clock'; max?: number }[] = [
  { key: 'wake', name: 'Wake time (morning finish counts from here)', type: 'time' },
  { key: 'clock', name: 'Clock style', type: 'clock' },
  { key: 'sessionGoal', name: 'Focus sessions a day', type: 'number', max: 12 },
  { key: 'focusGoal', name: 'Evening focus ring: goal minutes', type: 'number', max: 600 },
  { key: 'streakGoal', name: 'Evening streak ring: goal days', type: 'number', max: 100 },
  { key: 'autoRest', name: 'Start the rest timer when focus ends', type: 'check' },
  { key: 'walkTick', name: 'Tick the Walk habit after a 500 m walk', type: 'check' },
]

export function initPhone(api: Api) {
  let draft: m.Settings = structuredClone(api.settings()), shown: Screen = 'day', follow = true, dirty = false
  const note = (t: string) => { $('note').textContent = t }
  const changed = () => { dirty = true; note('Unsaved changes.') }
  let removed: { id: ListId; at: number; row: unknown } | null = null
  const rowsOf = (id: ListId) => draft[id] as unknown as Record<string, unknown>[]
  const button = (text: string, label: string, fn: () => void) => { const b = document.createElement('button'); b.textContent = text; b.className = 'ghost'; b.type = 'button'; b.setAttribute('aria-label', label); b.onclick = fn; return b }
  const field = (name: string, input: HTMLElement) => { const l = document.createElement('label'), s = document.createElement('span'); s.textContent = name; l.append(s, input); return l }
  const editors = () => {
    for (const list of LISTS) {
      const rows = rowsOf(list.id)
      $(list.id).replaceChildren(...rows.map((row, i) => {
        const el = document.createElement('div'); el.className = `line ${list.id}`
        for (const f of list.fields) {
          const input = document.createElement(f.type === 'icon' ? 'select' : 'input') as HTMLInputElement
          if (f.type === 'icon') (input as unknown as HTMLSelectElement).append(...m.ICONS.map((n) => new Option(n)))
          else { input.type = f.type; if (f.type === 'text') input.maxLength = m.MAX.label; if (f.type === 'number') { input.inputMode = 'numeric'; input.min = '1'; input.max = String(f.max) } }
          input.value = String(row[f.key]); input.setAttribute('aria-label', f.name)
          input.oninput = () => { row[f.key] = f.type === 'number' ? Number(input.value) : input.value; changed() }
          const wrap = field(f.name, input); wrap.className = f.type; el.append(wrap)
        }
        const acts = document.createElement('div'); acts.className = 'acts'
        const move = (to: number) => { if (to < 0 || to >= rows.length) return; [rows[i], rows[to]] = [rows[to], rows[i]]; editors(); changed() }
        if (list.id !== 'blocks') acts.append(button('↑', 'Move up', () => move(i - 1)), button('↓', 'Move down', () => move(i + 1)))
        acts.append(button('✕', 'Remove', () => { removed = { id: list.id, at: i, row }; rows.splice(i, 1); editors(); changed(); $('undo').hidden = false }))
        el.append(acts)
        return el
      }))
    }
    $('options').replaceChildren(...OPTIONS.map((o) => {
      const input = document.createElement(o.type === 'clock' ? 'select' : 'input') as HTMLInputElement
      if (o.type === 'clock') (input as unknown as HTMLSelectElement).append(new Option('Follow my region', 'auto'), new Option('12-hour', '12'), new Option('24-hour', '24'))
      else input.type = o.type === 'check' ? 'checkbox' : o.type
      if (o.type === 'number') { input.min = '1'; input.max = String(o.max) }
      if (o.type === 'check') input.checked = draft[o.key] as boolean
      else input.value = String(draft[o.key])
      input.oninput = () => { (draft as unknown as Record<string, unknown>)[o.key] = o.type === 'check' ? input.checked : o.type === 'number' ? Number(input.value) : input.value; changed() }
      const wrap = field(o.name, input); wrap.className = o.type === 'check' ? 'check' : 'option'
      return wrap
    }))
  }
  for (const list of LISTS) $(`add-${list.id}`).onclick = () => { const rows = rowsOf(list.id); if (rows.length >= m.MAX[list.id]) return note(`At most ${m.MAX[list.id]} ${list.id}.`); rows.push(list.blank()); editors(); changed() }
  $('undo').onclick = () => { if (removed) { rowsOf(removed.id).splice(removed.at, 0, removed.row as Record<string, unknown>); removed = null; editors(); changed() } $('undo').hidden = true }
  $('save').onclick = () => {
    const problem = m.validate(draft)
    if (problem) return note(problem)
    draft.blocks = m.sorted(draft.blocks); api.apply(structuredClone({ ...draft, demo: api.settings().demo, sun: api.settings().sun })); draft = structuredClone(api.settings()); dirty = false; $('undo').hidden = true; editors(); note('Saved. The glasses use it now.')
  }
  const toggle = $<HTMLInputElement>('demo'), sunBox = $<HTMLInputElement>('sun')
  const WIDGET = ['widget', 'alertTimer', 'alertBlocks', 'alertHabits'] as const
  $('widgetbox').hidden = !__WIDGET__; $('widgetinfo').hidden = __WIDGET__
  for (const key of WIDGET) $<HTMLInputElement>(key).onchange = () => { const on = $<HTMLInputElement>(key).checked; draft[key] = on; api.apply({ ...api.settings(), [key]: on }); note(key === 'widget' && on ? 'Widget on. Add Rhythm to your Dashboard in the Even app.' : 'Saved.') }
  const sync = () => {
    for (const key of WIDGET) { $<HTMLInputElement>(key).checked = api.settings()[key]; if (key !== 'widget') $<HTMLInputElement>(key).disabled = !api.settings().widget }
    toggle.checked = api.settings().demo; sunBox.checked = api.settings().sun; $('banner').hidden = !api.settings().demo
    $('previewname').textContent = api.settings().demo ? 'Glasses preview (DEMO data)' : 'Glasses preview'
    $('problem').textContent = api.problem(); $('problem').hidden = !api.problem()
  }
  toggle.onchange = () => { api.setDemo(toggle.checked); sync(); note(toggle.checked ? 'Demo mode on.' : 'Demo mode off.') }
  $('cleardemo').onclick = () => { api.setDemo(false); sync(); note('Demo data cleared. Your own history was not touched.') }
  sunBox.onchange = () => { api.settings().sun = sunBox.checked; draft.sun = sunBox.checked; void api.locateSun().then(note) }
  $('restore').onclick = () => { api.restoreSkipped(); note('Skipped blocks are back.') }
  $('export').onclick = () => { const box = $<HTMLTextAreaElement>('backup'); box.value = api.exportData(); box.select(); void navigator.clipboard?.writeText(box.value).then(() => note('Backup copied.'), () => note('Backup shown below: copy it.')) ; note('Backup shown below: copy it.') }
  $('import').onclick = () => { const text = $<HTMLTextAreaElement>('backup').value; if (!text.trim()) return note('Paste a backup into the box first.'); const result = api.importData(text); draft = structuredClone(api.settings()); dirty = false; editors(); sync(); note(result) }
  let armed = 0
  $('reset').onclick = async () => {
    if (Date.now() - armed > 5000) { armed = Date.now(); $('reset').textContent = 'Tap again to erase everything'; return }
    armed = 0; $('reset').textContent = 'Reset all data'; await api.resetAll(); draft = structuredClone(api.settings()); dirty = false; removed = null; $('undo').hidden = true; $<HTMLTextAreaElement>('backup').value = ''; editors(); sync(); paint(); note('Everything reset.')
  }
  const select = $<HTMLSelectElement>('screen')
  select.append(new Option('Follow the glasses', 'follow'), new Option('Day', 'day'), ...CHIPS.map((c, i) => new Option(CHIP_NAMES[i], c)))
  const canvas = $<HTMLCanvasElement>('lens'), ctx = canvas.getContext('2d')!
  const paint = () => {
    const v = api.view(follow ? { pulse: 0, burst: 0 } : { screen: shown, pulse: 0, burst: 0, party: 0, overlay: false }), cap = captions(v)
    render(ctx, v); $('left').textContent = cap.left; $('right').textContent = cap.right; $('hint').textContent = cap.hint
  }
  select.onchange = () => { follow = select.value === 'follow'; if (!follow) shown = select.value as Screen; paint() }
  $('version').textContent = `Rhythm ${__VERSION__}`
  editors(); sync(); paint()
  return () => { if (!dirty) { const now = JSON.stringify(api.settings()); if (now !== JSON.stringify(draft) && !$('options').contains(document.activeElement)) { draft = structuredClone(api.settings()); editors() } } sync(); paint() }
}
