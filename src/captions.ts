// The three text boxes under the stage. Pure, so the fit test can measure every state.
// They add what the picture does not already say.
import * as m from './model.ts'
import { CHIP_NAMES, DIRS, EYES_S, BREATHE, CARDS, breath, brkSecs, type View } from './render.ts'

export type Captions = { left: string; right: string; hint: string }
export function captions(v: View): Captions {
  const c = body(v)
  if (v.banner) c.hint = v.banner
  if (v.s.demo) c.hint = `DEMO | ${c.hint}`
  return c
}
function body(v: View): Captions {
  const day = v.day, st = m.streaks(v.s, v.hist, m.dateKey(v.now), v.meta), low = v.battery !== undefined && v.battery < 20 && !v.charging
  if (v.screen === 'intro') return { left: `Welcome to Rhythm\n${v.card + 1} of ${CARDS}`, right: '', hint: v.card === CARDS - 1 ? 'Tap to start' : 'Tap for next' }
  if (v.screen === 'day') {
    const x = m.schedule(v.s.blocks, v.now, day.skipped)
    return { left: x.next ? `Next: ${x.next.label}\n${m.clockMins(m.minsOf(x.next.time))}, in ${m.hm(x.until)}` : 'Nothing else today', right: `Routine ${m.completion(v.s, day)}%\nStreak ${st.current}d${low ? '\nBattery saver' : ''}`, hint: `${CHIP_NAMES[v.chip]}: tap to open` }
  }
  if (v.screen === 'morning') {
    const p = m.morningPlan(v.s, day, v.now)
    if (!p.current) {
      const took = day.runStart && day.finishedAt ? Math.round((day.finishedAt - day.runStart) / 60000) : 0
      return { left: `Morning complete\nTook ${m.hm(took)}\nPlanned ${m.hm(p.plannedMins)}`, right: `Done ${v.s.steps.length - day.missed.length}\nSkipped ${day.missed.length}`, hint: 'Tap: home - Swipe up: undo' }
    }
    const running = day.stepStart !== undefined
    const time = !running ? `Ready: ${p.alloc[0]} min` : p.leftMs >= 0 ? `${m.mmss(p.leftMs)} left` : `Over by ${m.mmss(p.leftMs)}`
    const sun = p.current.icon === 'light' && v.sun ? `${v.now < v.sun.rise ? 'Sunrise' : 'Sun rose'} ${m.clock(v.sun.rise)}` : ''
    const note = p.late > 0 ? `${p.late > 99 ? '99+' : p.late}m late: ends ${m.clockMins(p.endMin)}` : p.past ? `Past ${m.clockMins(p.endMin)}: full times` : sun || `Finish by ${m.clockMins(p.endMin)}`
    return { left: `${time}\n${note}`, right: `${p.alloc.reduce((q, w) => q + w, 0)} min to go`, hint: running ? 'Tap: done - Hold: skip' : 'Tap: start - Hold: skip' }
  }
  if (v.screen === 'focus') {
    const t = v.timer, left = m.mmss(m.remaining(t, v.now)), name = t.mode === 'focus' ? 'Focus' : 'Rest'
    const line = t.state === 'done' ? (t.mode === 'focus' ? 'Session done' : 'Rest over') : t.state === 'idle' ? `${name}: ${left}` : v.overlay ? (t.state === 'run' ? `${name} session` : 'Tap to carry on') : `${left} left`
    const hint = t.state === 'idle' ? `Tap: start - Swipe: length` : t.state === 'run' ? 'Tap: pause - Hold: end' : t.state === 'paused' ? 'Tap: resume - Hold: end' : t.mode === 'focus' ? 'Tap: take a break' : 'Tap: new session'
    return { left: t.state === 'run' ? `${line}\nEnds ${m.clock(t.endAt)}` : line, right: `Today\n${day.focus} min`, hint }
  }
  if (v.screen === 'break') {
    const b = v.brk, secs = brkSecs(b, v.now), logged = `Breaks\ntoday: ${day.breaks}`, go = b.run ? 'pause' : 'start'
    if (b.done) return { left: b.mode === 'stretch' ? `${b.got} of 4 held` : b.mode === 'eyes' ? 'Eyes rested' : 'Breathing done', right: logged, hint: 'Tap: again - Hold: next' }
    if (b.mode === 'stretch') {
      if (b.guided) return { left: `No motion data\nLook ${DIRS[b.dir].toLowerCase()} and hold\n${b.run ? '' : 'Paused'}`.trim(), right: `${b.dir + 1} of 4`, hint: b.run ? 'Tap: skip this one' : 'Tap: carry on' }
      if (b.run) return { left: b.guided === null ? 'Hold still...' : `Tilt ${DIRS[b.dir].toLowerCase()} and\nhold the dot\nin the ring`, right: `${b.dir + 1} of 4`, hint: 'Tap: skip this one' }
      return { left: '4 gentle targets\nabout 1 minute', right: logged, hint: 'Tap: start - Hold: next' }
    }
    if (b.mode === 'eyes') return { left: `20-20-20 rest\n${Math.max(0, Math.ceil(EYES_S - secs))} seconds`, right: logged, hint: `Tap: ${go} - Hold: next` }
    const br = breath(secs), word = ['Breathe in', 'Hold', 'Breathe out'][br.phase]
    if (v.mic?.on) return { left: `Listening only,\nnothing recorded\n${b.run ? `${word}... ${br.left}` : 'Tap to start'}`, right: `Out-breaths\nheard: ${v.mic.heard}`, hint: `Tap: ${go} - Swipe: mic off` }
    return { left: b.run ? `${word}... ${br.left}` : `Calm breathing\n${BREATHE.cycles} rounds`, right: b.run ? `Round ${Math.min(BREATHE.cycles, br.cycle + 1)}\nof ${BREATHE.cycles}` : logged, hint: `Tap: ${go} - ${v.mic?.failed ? 'No mic found' : 'Swipe: mic'}` }
  }
  if (v.screen === 'habits') {
    const n = m.habitsDone(v.s, day)
    const walk = v.walk ? `Walk ${m.km(v.walk.total)}...` : day.walkM ? `Walked ${m.km(day.walkM)}` : ''
    if (v.heat) return { left: `12 weeks\nbigger = more\n${walk}`.trim(), right: `Streak ${st.current}d\nBest ${st.best}d`, hint: 'Tap: back to list' }
    const h = v.s.habits[v.row]
    const run = h ? m.habitStreak(v.hist, h.id, m.dateKey(v.now)) : 0
    return { left: h ? `${day.habits.includes(h.id) ? 'Done today' : 'Not yet'}${run > 1 ? `, ${run}d run` : ''}\n${v.walkNote || walk}`.trim() : 'Add habits\non the phone', right: `Today ${n}/${v.s.habits.length}\nStreak ${st.current}d`, hint: 'Tap: tick - Hold: calendar' }
  }
  if (v.screen === 'insights') {
    const x = m.insights(v.s, v.hist, m.dateKey(v.now))
    if (!x.days) return { left: 'Nothing to chart yet', right: '', hint: 'Tap: home' }
    const trend = x.trend === null ? '' : x.trend === 0 ? 'Level with week before' : `${x.trend > 0 ? 'Up' : 'Down'} ${Math.abs(x.trend)} pts on week before`
    const best = [...x.per].sort((a, b) => b.rate - a.rate)[0]
    const left = v.page === 0 ? `Focus ${m.hm(x.total)} in 14d\n${x.week === null ? 'Habits: from tomorrow' : `Habits ${x.week}% past week`}\n${trend}`.trim() : `Over ${x.days} day${x.days === 1 ? '' : 's'}\n${best && best.rate > 0 ? `Best: ${best.label}` : 'Nothing ticked yet'}`
    return { left, right: `Streak ${st.current}d\nBest ${st.best}d`, hint: 'Swipe: page - Tap: home' }
  }
  const items = m.sorted(v.s.blocks), first = items[0], done = m.habitsDone(v.s, day), open = v.s.habits.length - done
  const prompt = day.closed ? 'Day closed. Rest well.' : !done ? 'Nothing ticked yet' : open ? `${open} habit${open === 1 ? '' : 's'} still open` : 'All ticked. Wind down.'
  return { left: v.page === 0 ? prompt : `Tomorrow starts\n${first ? `${m.clockMins(m.minsOf(first.time))} ${first.label}` : 'with nothing planned'}`, right: day.closed ? 'Closed' : `Routine\n${m.completion(v.s, day)}%`, hint: day.closed ? 'Hold: reopen' : 'Tap: close day - Swipe' }
}
