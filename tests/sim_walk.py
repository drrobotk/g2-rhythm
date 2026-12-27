#!/usr/bin/env python3
"""Drive Rhythm in Even's official simulator and save glasses screenshots.

Needs: npm run build:test, the @evenrealities/evenhub-simulator dev dependency, and xvfb-run on Linux.
Usage: python3 tests/sim_walk.py intro|morning|focus|break|extra|habits|max|all   (SHOTS=dir to change output)
"""
import http.server, json, os, shutil, signal, subprocess, sys, tempfile, threading, time, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST, OUT = os.path.join(ROOT, 'dist-test'), os.environ.get('SHOTS') or os.path.join(ROOT, 'shots')
SIM = os.environ.get('SIMULATOR') or os.path.join(ROOT, 'node_modules', '.bin', 'evenhub-simulator')
PORT, AUTO = int(os.environ.get('SIM_PORT', 9100)), int(os.environ.get('SIM_AUTO_PORT', 9898))
XVFB = shutil.which('xvfb-run') if sys.platform.startswith('linux') else None
if not os.path.exists(SIM) or (sys.platform.startswith('linux') and not XVFB):
    print('SKIP simulator: simulator or xvfb-run not available'); sys.exit(0)
if not os.path.isdir(DIST):
    print('FAIL simulator: run "npm run build:test" first'); sys.exit(1)
os.makedirs(OUT, exist_ok=True)
SEED = {}  # storage values the next launch should find
FAILED = []  # walks with a failed send or no frames at all

class Files(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        path = self.path.split('?')[0].lstrip('/') or 'index.html'
        f = os.path.abspath(os.path.join(DIST, path))
        if not f.startswith(DIST) or not os.path.isfile(f): self.send_response(404); self.end_headers(); return
        data = open(f, 'rb').read()
        if f.endswith('.html'):  # answer a few storage reads so a launch can start from a chosen state
            hook = ("<script>(()=>{const seed=%s,h=window.flutter_inappwebview;if(!h)return;const f=h.callHandler.bind(h);"
                    "h.callHandler=async(n,raw)=>{const x=typeof raw==='string'?JSON.parse(raw):raw;"
                    "if(x&&x.method==='getLocalStorage'&&x.data&&x.data.key in seed){const v=seed[x.data.key];delete seed[x.data.key];return v}return f(n,raw)}})()</script>") % json.dumps(SEED)
            data = data.replace(b'<head>', b'<head>' + hook.encode(), 1)
        self.send_response(200); self.send_header('content-type', 'text/html' if f.endswith('.html') else 'text/javascript'); self.send_header('cache-control', 'no-store'); self.end_headers(); self.wfile.write(data)

def api(path, data=None):
    return urllib.request.urlopen(urllib.request.Request(f'http://127.0.0.1:{AUTO}{path}', data, {'content-type': 'application/json'} if data else {}), timeout=10).read()

class Walk:
    def __init__(self, hash, seed=None, intro=True):
        self.hash, self.seed = hash, dict(seed or {})
        if intro: self.seed['rhythm.intro.v1'] = '1'
        self.at = 0  # which Day chip is selected: it keeps its place between visits
    def __enter__(self):
        SEED.clear(); SEED.update(self.seed)
        self.home = tempfile.mkdtemp()
        env = {k: v for k, v in os.environ.items() if 'proxy' not in k.lower()}; env['HOME'] = self.home
        cmd = ([XVFB, '-a'] if XVFB else []) + [SIM, '--automation-port', str(AUTO), f'http://127.0.0.1:{PORT}/#{self.hash}&log=1']
        self.p = subprocess.Popen(cmd, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        for _ in range(60):
            try: api('/api/ping'); time.sleep(10); return self
            except Exception: time.sleep(0.5)
        raise RuntimeError('simulator did not start')
    def __exit__(self, *a):
        try: self.report()
        finally:
            os.killpg(self.p.pid, signal.SIGKILL); self.p.wait(); time.sleep(0.7); shutil.rmtree(self.home, ignore_errors=True)
    def report(self):
        if getattr(self, 'reported', False): return
        self.reported = True
        entries = json.loads(api('/api/console'))['entries']
        frames = [e['message'] for e in entries if e['message'].startswith('frame ')]
        last = json.loads(frames[-1][frames[-1].index('{'):]) if frames else {}
        if not frames or last.get('failed'): FAILED.append(self.hash)
        print(f'stats images={last.get("images")} failed={last.get("failed")} results={last.get("results")} minGap={last.get("minGap")} texts={last.get("texts")}')
        for e in entries:
            if e['level'] in ('error', 'warn'): print('console', e['level'], e['message'][:200])
    def go(self, *actions, wait=1.6):
        for x in actions: api('/api/input', json.dumps({'action': x}).encode()); time.sleep(1.2 + wait)
    def shot(self, name):
        path = os.path.join(OUT, name + '.png'); open(path, 'wb').write(api('/api/screenshot/glasses')); print(name, flush=True)

def chips(w, target):  # 0 morning, 1 focus, 2 break, 3 habits, 4 evening, 5 insights
    for _ in range((target - w.at) % 6): w.go('down', wait=0.3)
    w.at = target; w.go('click', wait=4)

def intro():
    with Walk('now=2026-12-27T10:10:00', intro=False) as w:
        w.shot('00-intro-1'); w.go('click', wait=3); w.shot('00-intro-2'); w.go('click', wait=3); w.shot('00-intro-3'); w.go('click', wait=5); w.shot('01-day-first-run')
        chips(w, 5); w.shot('02-insights-empty'); w.go('click', wait=4); chips(w, 4); w.shot('03-evening-empty')
def morning():
    with Walk('now=2026-12-27T07:06:00&demo=1') as w:
        time.sleep(6); w.shot('10-day-morning'); w.go('click', wait=4); w.shot('11-morning-ready'); w.go('click', wait=4); w.shot('12-morning-late')
        w.go('click', wait=4); w.go('long_press', wait=4); w.shot('13-morning-skipped'); w.go('up', wait=4); w.shot('14-morning-undo')
        w.go('long_press', 'click', 'click', 'click', wait=2.5); time.sleep(3); w.shot('15-morning-done')
        w.go('click', wait=4); w.go('long_press', wait=4); w.shot('16-day-block-skipped'); w.go('context_menu', wait=2.5); w.shot('17-menu-day')
def focus():
    with Walk('now=2026-12-27T10:10:00&demo=1') as w:
        w.go('down', wait=0.3); w.go('click', wait=4); w.shot('20-focus-idle'); w.go('down', wait=3); w.shot('21-focus-preset'); w.go('up')
        w.go('click', wait=5); w.shot('22-focus-running'); w.go('click', wait=5); w.shot('23-focus-paused'); w.go('context_menu', wait=2.5); w.shot('24-menu-focus'); w.go('click', wait=5)
        w.go('long_press', wait=4); w.shot('25-focus-done'); w.go('click', wait=4); w.shot('26-break-after-focus')
def breaks():
    with Walk('now=2026-12-27T11:05:00&demo=1') as w:
        chips(w, 2); w.go('click', wait=2); w.shot('31-stretch-guided'); time.sleep(7); w.shot('32-stretch-auto-advanced')
        w.go('click', 'click', wait=0.5); time.sleep(3); w.shot('33-stretch-done')
        w.go('long_press', wait=3); w.go('click', wait=4); w.shot('34-eyes'); time.sleep(22); w.shot('35-eyes-done')
        w.go('long_press', wait=3); w.shot('36-breathe-idle'); w.go('click', wait=1); w.shot('37-breathe-running'); w.go('down', wait=3); w.shot('38-breathe-no-mic-in-simulator'); w.go('up', wait=2)
def extra():
    with Walk('now=2026-12-27T14:30:00&demo=1') as w:
        w.go('up', wait=2); w.shot('40-day-insights-chip'); w.go('click', wait=4); w.shot('41-insights-trends'); w.go('down', wait=4); w.shot('42-insights-habits')
        w.go('double_click', wait=3); w.go('context_menu', wait=3); w.go('down', 'click', wait=5); w.shot('43-menu-start-focus')
        w.go('double_click', wait=3); w.go('up', 'up', wait=0.3); w.go('click', wait=4); w.go('down', 'down', 'click', 'down', 'click', wait=1); w.go('down', wait=0.6); w.go('click', wait=0.3); w.shot('44-celebrate'); time.sleep(4); w.shot('45-all-done')
def habits():
    with Walk('now=2026-12-27T21:40:00&demo=1') as w:
        time.sleep(6); w.shot('50-day-evening'); chips(w, 3); w.shot('51-habits-list'); w.go('down', 'down', 'click', wait=2.5); w.shot('52-habits-ticked'); w.go('long_press', wait=4); w.shot('53-habits-calendar')
        w.go('click', wait=3); w.go('double_click', wait=2); w.go('down', wait=0.5); w.go('click', wait=4); w.shot('54-evening-today')
        w.go('down', wait=4); w.shot('55-evening-tomorrow'); w.go('down', 'click', wait=2.5); w.shot('56-evening-closed'); w.go('double_click', wait=4); w.shot('57-day-back')
        w.report(); w.go('double_click', wait=3)  # the system exit prompt is not drawn by the simulator, so no shot

def max_config():
    w14 = 'WWWWWWWWWWWWWW'
    settings = {'blocks': [{'id': f'b{i}', 'time': f'{6 + i:02d}:00', 'label': w14 if i % 3 == 0 else f'Block number {i}', 'mins': 45} for i in range(16)],
                'steps': [{'id': f's{i}', 'label': w14 if i % 2 == 0 else f'Morning step {i}', 'mins': 90, 'icon': 'plan'} for i in range(8)],
                'habits': [{'id': f'h{i}', 'label': w14 if i % 2 == 0 else f'Habit number {i}'} for i in range(8)],
                'presets': [{'focus': 180, 'rest': 60}, {'focus': 150, 'rest': 45}, {'focus': 120, 'rest': 30}, {'focus': 180, 'rest': 60}], 'demo': True, 'sessionGoal': 12}
    seed = {'rhythm.settings.v1': json.dumps(settings)}
    with Walk('now=2026-12-27T12:10:00', seed) as w:
        time.sleep(6); w.shot('60-max-day'); chips(w, 0); w.shot('61-max-morning'); w.go('double_click', wait=2); chips(w, 1); w.shot('62-max-focus'); w.go('double_click', wait=2)
        chips(w, 3); w.shot('63-max-habits'); w.go('long_press', wait=4); w.shot('64-max-calendar'); w.go('double_click', wait=2); chips(w, 4); w.go('down', wait=4); w.shot('65-max-tomorrow')
        w.go('double_click', wait=2); chips(w, 5); w.go('down', wait=4); w.shot('66-max-insights')

PARTS = {'intro': intro, 'morning': morning, 'focus': focus, 'break': breaks, 'extra': extra, 'habits': habits, 'max': max_config}
if __name__ == '__main__':
    server = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), Files); threading.Thread(target=server.serve_forever, daemon=True).start()
    wanted = sys.argv[1:] or ['all']
    for name in (PARTS if wanted == ['all'] else wanted):
        print('==', name, flush=True); PARTS[name]()
    if FAILED: print('FAIL simulator: failed sends in', len(FAILED), 'walk(s)'); sys.exit(1)
    print('PASS simulator: no failed sends')
