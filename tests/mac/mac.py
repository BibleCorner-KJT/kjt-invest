# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
"""On a Mac whose own data does not matter (a build machine): the test build as a Mac app. Usage: mac.py TESTAPP REALAPP DATABASE.sqlite OUTDIR"""
import os, shutil, sqlite3, stat, subprocess, sys, time
APP, REAL, DATA, OUT = map(os.path.abspath, sys.argv[1:5]); HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(OUT, exist_ok=True); bad = []; P = None
D = os.path.expanduser('~/Library/Application Support/kjt-invest'); DB = D + '/portfolio.sqlite'
if not os.environ.get('GITHUB_ACTIONS'): sys.exit('Only for a build machine: it replaces the data of KJT Finance.')
def ck(n, c, i=''): print('PASS' if c else 'FAIL', n, i, flush=True); None if c else bad.append(n)
def osa(s): r = subprocess.run(['osascript', '-e', s], capture_output=True, text=True, timeout=60); return (r.stdout + r.stderr).strip()
def shot(n): subprocess.run(['screencapture', '-x', f'{OUT}/{n}.png'])
def gone(secs=12):
    for _ in range(secs * 5):
        if P.poll() is not None: return True
        time.sleep(.2)
    return False
def stop():
    if P and P.poll() is None: P.kill(); P.wait()
def go(js=None, app=APP, wait=10, sync=None):
    global P; stop(); ans = f'{OUT}/answer.txt'; env = dict(os.environ)
    if os.path.exists(ans): os.remove(ans)
    if js: open(f'{OUT}/run.js', 'w').write(js); env.update(KJT_TEST=f'{OUT}/run.js', KJT_TEST_OUT=ans)
    if sync: env['KJT_TEST_SYNC'] = sync
    P = subprocess.Popen([app + '/Contents/MacOS/KJT Finance'], env=env, stdout=subprocess.DEVNULL, stderr=open(f'{OUT}/err.txt', 'a'))
    if not js: time.sleep(wait); return ''
    end = time.time() + 120
    while time.time() < end and not os.path.exists(ans) and P.poll() is None: time.sleep(.3)
    time.sleep(.2); return open(ans).read() if os.path.exists(ans) else f'FAIL no answer {P.poll()}'
def rows(p):
    c = sqlite3.connect(p); r = {}
    for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
        if t not in ('settings', 'fx', 'fx_history', 'prices', 'price_history', 'journal', 'postings'): r[t] = sorted(map(repr, c.execute(f'SELECT * FROM "{t}"')))
    c.close(); return r
READY = "for (let i=0;i<80 && !APP_READY;i++) await new Promise(r=>setTimeout(r,500)); const W=ms=>new Promise(r=>setTimeout(r,ms)); "
go(app=REAL, wait=15); shot('01-first-start'); ck('the real app starts and makes its data file', P.poll() is None and os.path.exists(DB) and open(DB, 'rb').read(6) == b'SQLite')
stop(); shutil.copy(DATA, DB); go(READY + "await W(3000); return 'ok'"); a = rows(DB); src = rows(DATA); ck('every record of the older app is there', not [t for t in src if len(a.get(t, [])) < len(src[t])] and sum(map(len, src.values())) >= 60)
r = go(open(HERE + '/inside.js').read()); print(r, flush=True); bad += [x for x in r.split('\n') if x.startswith('FAIL')]; stop(); b = rows(DB); ck('…and unchanged after all that', a == b, [t for t in a if a[t] != b.get(t)])
M = [oct(stat.S_IMODE(os.stat(p).st_mode)) for p in (D, DB, D + '/portfolio.backup.sqlite')]; ck('only your own user can read the files', M == ['0o700', '0o600', '0o600'], M)
for n, js in [('overview', "state.tab='overview';render();"), ('assets', "document.querySelector('[data-tab=assetsgroup]').click();"), ('settings', "state.tab='more';render();"), ('new-entry', "txForm();")]: go(READY + js + " await W(1200); return 'ok'"); shot(f'02-{n}')
def left(how, name):
    go(READY + f"const a=q('SELECT id FROM accounts WHERE sealed IS NULL OR sealed=0 ORDER BY id LIMIT 1')[0].id; run(\"INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(?,?,'out',1.5,'{name}',1)\",[a,today()]); BALC={{}}; save(); return 'ok'")
    m = osa(how); g = gone(); stop(); c = sqlite3.connect(DB); n = c.execute('SELECT COUNT(*) FROM transactions WHERE payee=?', [name]).fetchone()[0]; c.close(); ck(f'{name}: the app closes and the last entry is saved', g and n == 1, [m, g, n])
left('tell application id "today.knowingjesus.invest" to quit', 'Quit at once')
left('tell application "System Events" to tell process "KJT Finance" to click button 1 of window 1', 'Window closed at once')
for n, js in [('import', "native('importDb',{});"), ('export', "native('exportDb',{b64:bytesToB64(db.export()),name:'kjt-finance-backup.sqlite'});"), ('print', "0; document.getElementById('print').innerHTML='<h1>Test report</h1>'; native('print',{title:'Test'});")]:
    r = go(READY + "let back=null; const N=native; const G=(c,a)=>N(c,a).then(x=>{back=x;}); " + js.replace("native(", "G(", 1) + " await W(4000); return JSON.stringify({back})"); shot(f'03-{n}'); ck(f'the window opens: {n}', '"back":null' in r or r.startswith('FAIL no answer None'), r[:200])
S = OUT + '/Sync'; os.makedirs(S, exist_ok=True)
r = go(READY + "await syncInit(); await syncNow(); await W(4000); const w=await native('syncWrite',{name:'x.txt',b64:'QUJD'}), g=await native('syncRead',{name:'x.txt'}); await native('syncDelete',{name:'x.txt'}); const gone=await native('syncRead',{name:'x.txt'}); return JSON.stringify({w,g,gone})", sync=S); ck('sync folder', '"b64":"QUJD"' in r and '"missing":true' in r and 'KJT Finance data.kjtf' in os.listdir(S), r)
r = go(READY + "const i=await native('syncInfo',{}); await native('syncForget',{}); return JSON.stringify(i)"); ck('the folder is remembered', '"set":true' in r, r)
r = go(READY + "return JSON.stringify([await native('bioAvailable',{}), await native('captureReceipt',{})])"); ck('Touch ID and the camera are not offered by an unsigned app', '"available":false' in r and 'Could not open the camera' in r, r)
stop(); os.rename(DB, DB + '.keep'); os.mkdir(DB); go(wait=8); shot('04-unreadable'); stop(); ck('a data file that cannot be read is not replaced', os.path.isdir(DB)); os.rmdir(DB); os.rename(DB + '.keep', DB)
go(READY + "newPasscodeFlow=async()=>'4826153907'; await securityAction('pin-on'); await saveNow(); return 'ok'"); time.sleep(1); stop()
E = {f: open(os.path.join(q, f), 'rb').read(6) for q, _, fs in os.walk(D) for f in fs if not f.endswith(('.json', '.bookmark', '.txt'))}; ck('passcode on: the data and every copy are encrypted', len(E) >= 2 and all(v == b'ITENC1' for v in E.values()), E)
go(app=REAL, wait=10); shot('05-passcode'); stop()
print('RESULT', 'FAILED ' + str(bad) if bad else 'all passed')
