# Rhythm 1.3.0 for Even G2

Your whole day on the glasses: morning sequence, focus timer, breaks, habits, wind-down and insights.

**One line:** one rhythm for the whole day, visible at a glance, and it re-plans when you are late.

No account, no server, no access key. The app makes no network requests of its own.

> **Status:** tested in Even's official simulator and in headless Chromium with a stand-in bridge. **Not yet tried on real glasses.** See [What is unproven](#what-is-unproven).

![Day](docs/img/day.png) ![Morning, running late](docs/img/morning.png)
![Focus](docs/img/focus.png) ![Habits](docs/img/habits.png)

Simulator screenshots with demo data; the captions say DEMO.

## Screens

- **Day:** an arc of today with a now-marker, the next block, routine completion and streak.
- **Morning:** one step at a time with a timer. Started late? The remaining steps are trimmed so you still finish on time (wake time plus planned length). If less than half the time is left, steps run at full length and the screen says so.
- **Focus:** 25/5, 50/10 and 15/3 presets (editable, up to four), session count, optional automatic rest. Correct after you leave and come back.
- **Break:** neck stretch (by head motion, or timed and guided without sensor data), 20-20-20 eye rest, 4-4-6 breathing with optional out-breath counting.
- **Habits:** one-tap ticks, seven-day bars, 12-week calendar, optional walk distance.
- **Evening:** today in four rings, tomorrow's first blocks, close the day.
- **Insights:** 14 days of focus and habits, change on the week before, rate and run for each habit.

## Gestures

| Where | Tap | Swipe up / down | Hold | Double tap |
| --- | --- | --- | --- | --- |
| Intro (first run) | next card | previous / next card | - | skip |
| Day | open the chosen screen | choose | skip the next block | exit (asks first) |
| Morning | start, then finish a step | up: undo | skip the step | Day |
| Morning, finished | Day | up: undo | restart | Day |
| Focus, not started | start | preset | switch focus / rest | Day |
| Focus, running or paused | pause / resume | - | end early | Day |
| Focus, finished | take a break / new session | - | - | Day |
| Stretch | start; while running, skip a direction | change exercise | next exercise | Day |
| Eye rest | start / pause | change exercise | next exercise | Day |
| Breathing | start / pause | breath mic on / off | next exercise | Day |
| Habits | tick | move | calendar | Day |
| Habit calendar | back to list | - | back to list | Day |
| Evening | close the day | today / tomorrow | reopen the day | Day |
| Insights | Day | trends / each habit | - | Day |

**Menu:** tap, then hold. It offers actions for the screen you are on, including undo skip, reopen day, next page, switch focus/rest, view a finished timer, recalibrate motion and walk start/finish. The R1 ring works like the temple pad.

**Streak rule:** a day counts when at least half your habits are ticked. Editing habits later does not change past days.

## Phone page

Live preview of the glasses, editors for blocks, steps, habits and presets (press Save), wake time, clock style and goals, demo mode, backup and restore, and reset.

## Permissions and privacy

Both are optional and unused until you ask.

- **Microphone:** only while breathing with breath listening on. Loudness is measured and the sound is discarded.
- **Location:** sunrise time (one fix a day; only the times are kept) and walks you start. While a walk runs, your last marked point is stored; it is deleted when you finish or cancel. Distance is straight lines between the points you mark, so it under-reads a winding route.
- Your routine and history stay in the Even app's storage. Your first name from your Even profile is used in the greeting and is not stored.

## What is unproven

- Nothing has been tried on real glasses: gestures (especially hold and tap-then-hold), frame speed, legibility outdoors, battery use.
- On tap-then-hold, the first tap may also reach the screen before the menu opens. Every tap action can be undone.
- Motion axes and units are undocumented. If the stretch dot moves the wrong way, change `IMU` at the top of `src/main.ts`.
- Microphone, location and walk distance have only been exercised with stand-in data.
- No alert can sound while the app is closed; a finished timer is credited when you reopen it.

## Build and test

Needs Node 24 or later.

```sh
npm ci
npm test            # logic, sensors, caption fit, hostile cases
npm run pack        # test, type check, build, bundle check, rhythm.ehpk
npx playwright-core install chromium
npm run test:headless && npm run build   # browser tests (or set CHROME=/path/to/chrome)
python3 tests/sim_walk.py all            # official simulator; Linux needs xvfb-run
```

`npm run build:test` makes `dist-test/` with test hooks (`#now=`, `#demo=1`, `#log=1`). The release build has none.

## Licence

MIT, see [LICENSE](LICENSE). Third-party notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Submission notes are in [docs/SUBMISSION.md](docs/SUBMISSION.md) and design notes in [docs/RESEARCH.md](docs/RESEARCH.md).
