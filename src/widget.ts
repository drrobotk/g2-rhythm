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

// Public build: the app saves finished values, the widget shows them, and the endpoint it polls receives nothing.
// Each value carries the day it was saved, because nothing can update them while the app is closed.
export function widgetValues(s: m.Settings, day: m.Day, hist: m.History, meta: m.Meta, timer: m.Timer, now: number) {
  const tag = s.demo ? 'DEMO ' : '', x = m.schedule(s.blocks, now, day.skipped), dow = new Date(now).toDateString().slice(0, 3)
  const at = (b: m.Block) => `${m.clockMins(m.minsOf(b.time))} ${b.label}`
  const list = (n: number) => { const from = x.list.findIndex((b) => b === (x.now ?? x.next)); return (from < 0 ? [] : x.list.slice(from, from + n)).map((b) => tag + at(b)).join('\n') || `${tag}Nothing else today` }
  return {
    next: `${tag}${x.now ? `At ${m.clock(now)}: ${x.now.label}` : dow}\n${tag}${x.next ? `Then ${at(x.next)}` : 'Day complete'}`,
    stats: `${tag}${dow} habits ${m.habitsDone(s, day)}/${s.habits.length}\n${tag}Streak ${m.streaks(s, hist, m.dateKey(now), meta).current} days`,
    timer: `${tag}${timer.state === 'run' ? `${timer.mode === 'rest' ? 'Rest' : 'Focus'} ends ${m.clock(timer.endAt)}` : `${dow} focus ${day.focus} min`}`,
    list: list(3), long: list(5), heatlabel: `${tag}Habits, 12 weeks`,
    asof: `${tag}saved ${dow} ${new Date(now).getDate()}/${new Date(now).getMonth() + 1} ${m.clock(now)}`,
  }
}
