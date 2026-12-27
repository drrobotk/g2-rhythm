// What the dashboard widget and alerts need, and nothing else. The Even app sends this string to the widget server.
import * as m from './model.ts'
export type Shared = { v: 1; tz: string; date: string; blocks: [number, number, string][]; n: number; done: number; streak: number; focus: number; demo: boolean; timer: [string, string, number]; alerts: [boolean, boolean, boolean] }
export function widgetState(s: m.Settings, day: m.Day, hist: m.History, meta: m.Meta, timer: m.Timer, now: number, tz: string): string {
  const list = m.sorted(s.blocks).filter((b) => !day.skipped.includes(b.id))
  const x: Shared = {
    v: 1, tz, date: m.dateKey(now), blocks: list.map((b) => [m.minsOf(b.time), b.mins, b.label]), n: s.habits.length, done: m.habitsDone(s, day),
    streak: m.streaks(s, hist, m.dateKey(now), meta).current, focus: day.focus, demo: s.demo,
    timer: [timer.mode, timer.state, timer.state === 'run' ? timer.endAt : 0], alerts: [s.alertTimer, s.alertBlocks, s.alertHabits],
  }
  return JSON.stringify(x)
}
