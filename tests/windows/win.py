# SPDX-FileCopyrightText: 2027 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
"""On a Windows build machine whose own data does not matter. Usage: win.py TESTFOLDER SETUP.EXE DATABASE.sqlite OUTDIR   (needs pillow, openssl)"""
import base64, ctypes, hashlib, json, os, platform, shutil, sqlite3, subprocess, sys, threading, time
from ctypes import wintypes
from PIL import ImageGrab
TEST, SETUP, DATA, OUT = map(os.path.abspath, sys.argv[1:5]); HERE = os.path.dirname(os.path.abspath(__file__)); os.makedirs(OUT, exist_ok=True); bad = []; P = None; EXE = 'KJT Finance.exe'
if not os.environ.get('GITHUB_ACTIONS'): sys.exit('Only for a build machine: it replaces the data of KJT Finance.')
sys.stdout.reconfigure(encoding='utf-8')
L = os.environ['LOCALAPPDATA']; D = L + r'\kjt-invest'; DB = D + r'\portfolio.sqlite'; APP = L + r'\Programs\KJT Finance'; U = ctypes.WinDLL('user32', use_last_error=True); U.SendMessageTimeoutW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM, wintypes.UINT, wintypes.UINT, ctypes.c_void_p]; U.PostMessageW.argtypes = [wintypes.HWND, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
def ck(n, c, i=''): print('PASS' if c else 'FAIL', n, i, flush=True); None if c else bad.append(n)
def shot(n): ImageGrab.grab().save(f'{OUT}/{n}.png')
def windows(title='KJT Finance'):
    r = []; F = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)
    def f(h, _):
        b = ctypes.create_unicode_buffer(300); U.GetWindowTextW(h, b, 300)
        if U.IsWindowVisible(h) and (b.value == title if title else b.value): r.append((h, b.value))
        return True
    U.EnumWindows(F(f), 0); return r
def running(): return EXE in subprocess.run(['tasklist', '/FI', 'IMAGENAME eq ' + EXE], capture_output=True, text=True).stdout
def until(f, secs=15):
    e = time.time() + secs
    while time.time() < e:
        if f(): return True
        time.sleep(.2)
    return False
def stop(): subprocess.run(['taskkill', '/F', '/T', '/IM', EXE], capture_output=True); until(lambda: not running(), 10); time.sleep(.5)
def go(js=None, app=TEST, wait=8, env=None, args=()):
    global P; stop(); ans = f'{OUT}/answer.txt'; e = dict(os.environ, **(env or {}))
    if os.path.exists(ans): os.remove(ans)
    if js: open(f'{OUT}/run.js', 'w', encoding='utf-8').write(js); e.update(KJT_TEST=f'{OUT}/run.js', KJT_TEST_OUT=ans)
    P = subprocess.Popen([app + '\\' + EXE, *args], env=e)
    if not js: time.sleep(wait); return ''
    until(lambda: os.path.exists(ans) or P.poll() is not None, 120)
    return open(ans, encoding='utf-8').read() if os.path.exists(ans) else f'FAIL no answer {P.poll()}'
def rows(p):
    c = sqlite3.connect(p); r = {}
    for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
        if t not in ('settings', 'fx', 'fx_history', 'prices', 'price_history', 'journal', 'postings'): r[t] = sorted(map(repr, c.execute(f'SELECT * FROM "{t}"')))
    c.close(); return r
def count(name): c = sqlite3.connect(DB); n = c.execute('SELECT COUNT(*) FROM transactions WHERE payee=?', [name]).fetchone()[0]; c.close(); return n
def setup(*a): return subprocess.run([SETUP, '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/CURRENTUSER', f'/LOG={OUT}\\setup.txt', *a], timeout=180).returncode
READY = "for (let i=0;i<80 && !APP_READY;i++) await new Promise(r=>setTimeout(r,500)); const W=ms=>new Promise(r=>setTimeout(r,ms)); "
print(platform.platform(), platform.machine(), os.environ.get('PROCESSOR_ARCHITECTURE'), sys.getwindowsversion().product_type, flush=True)
# ---- the installer and the real app
ck('it installs without an administrator', setup() == 0 and os.path.exists(APP + '\\' + EXE)); ck('only what the app needs is installed', not [f for f in os.listdir(APP) if f.endswith(('.pdb', '.xml'))], sorted(os.listdir(APP)))
ck('the licences are there', all(os.path.getsize(APP + '\\' + f) > 500 for f in ('LICENSE.txt', 'WebView2-LICENSE.txt'))); ck('no test code in the real app', b'KJT_TEST' not in open(APP + '\\' + EXE, 'rb').read().replace(b'\0', b''))
SM = os.environ['APPDATA'] + r'\Microsoft\Windows\Start Menu\Programs\KJT Finance.lnk'; ck('it is in the Start menu', os.path.exists(SM))
t0 = time.time(); go(app=APP, wait=1); ok = until(lambda: os.path.exists(DB), 60); t1 = round(time.time() - t0, 1); time.sleep(5); shot('01-first-start'); ck('the real app starts and makes its data file', ok and open(DB, 'rb').read(6) == b'SQLite' and P.poll() is None, f'{t1} s')
Q = subprocess.Popen([APP + '\\' + EXE]); q = until(lambda: Q.poll() is not None, 10); ck('a second start shows the open window, never a second app', q and len(windows()) == 1, windows())
Q = subprocess.Popen([APP + '\\' + EXE, '--add']); Q.wait(10); time.sleep(3); shot('01-new-transaction')
# ---- the older app's data, and every ability
stop(); shutil.copy(DATA, DB); go(READY + "await W(3000); return 'ok'"); a = rows(DB); src = rows(DATA); ck('every record of the older app is there', not [t for t in src if len(a.get(t, [])) < len(src[t])] and sum(map(len, src.values())) >= 60)
r = go(open(HERE + '/../mac/inside.js', encoding='utf-8').read()); print(r, flush=True); bad += [x for x in r.split('\n') if x.startswith('FAIL')]; stop(); b = rows(DB); ck('…and unchanged after all that', a == b, [t for t in a if a[t] != b.get(t)])
r = go(READY + "const u=new Uint8Array(40e6); for(let i=0;i<u.length;i+=65536)crypto.getRandomValues(u.subarray(i,Math.min(i+65536,u.length))); const B=bytesToB64(u); const w=await native('fileWrite',{name:'big',b64:B}), g=await native('fileRead',{name:'big'}); await native('fileDelete',{name:'big'}); const odd=[]; for(const n of ['CON','con.txt','a.','nul']) odd.push((await native('fileWrite',{name:n,b64:'QUJD'})).error); return JSON.stringify({w,same:g.b64===B,odd})"); ck('40 MB goes out and comes back the same; names Windows reads otherwise are refused', '"same":true' in r and r.count('bad file name') == 4, r)
acl = subprocess.run(['icacls', D], capture_output=True, text=True).stdout; ck('no other user can open the data', not any(x in acl for x in ('Everyone', r'BUILTIN\Users', 'Authenticated Users')), acl.replace('\n', ' ')[:300])
for n, js in [('overview', "state.tab='overview';render();"), ('assets', "document.querySelector('[data-tab=assetsgroup]').click();"), ('cash-flow', "state.tab='money';render();"), ('stewards', "state.tab='stewardship';render();"), ('settings', "state.tab='more';render();"), ('new-entry', "txForm();")]: go(READY + js + " await W(1200); return 'ok'"); shot(f'02-{n}')
# ---- leaving the app
def away(): h = windows()[0][0]; U.ShowWindow(h, 6); time.sleep(2); U.ShowWindow(h, 9)
threading.Timer(12, away).start(); r = go(READY + "const v=[]; document.addEventListener('visibilitychange',()=>v.push(document.hidden)); await setPasscode('4826153907'); PREFS.pinLength=10; PREFS.lockAfter=0; for(let i=0;i<80&&v.length<2;i++)await W(300); await W(1500); const t=document.body.innerText; return JSON.stringify([v,/Enter your passcode/.test(t),/107,/.test(t)&&!/Enter your passcode/.test(t)])"); ck('minimised with a passcode: it is locked when it comes back', r == '[[true,false],true,false]', r); stop(); shutil.copy(DATA, DB); [os.remove(D + x) for x in ('\\prefs.json', '\\portfolio.backup.sqlite') if os.path.exists(D + x)]
ENTRY = lambda name: READY + f"const a=q('SELECT id FROM accounts WHERE sealed IS NULL OR sealed=0 ORDER BY id LIMIT 1')[0].id; run(\"INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(?,?,'out',1.5,'{name}',1)\",[a,today()]); BALC={{}}; save(); return 'ok'"
go(ENTRY('Window closed at once')); U.PostMessageW(windows()[0][0], 0x10, 0, 0); g = until(lambda: P.poll() is not None, 12); stop(); ck('Window closed at once: the last entry is saved', g and count('Window closed at once') == 1, [g])
go(ENTRY('Windows shuts down')); h = windows()[0][0]; res = ctypes.c_size_t(); t0 = time.time(); U.SendMessageTimeoutW(h, 0x11, 0, 0, 0, 20000, ctypes.byref(res)); n = count('Windows shuts down'); ck('Windows shuts down: it waits, and the last entry is saved', res.value == 1 and n == 1, [res.value, n, round(time.time() - t0, 1)]); stop()
go(ENTRY('Minimised')); U.ShowWindow(windows()[0][0], 6); ck('Minimised: the last entry is saved', until(lambda: count('Minimised') == 1, 8)); stop()
# ---- Windows' own windows
for n, js in [('import', "native('importDb',{});"), ('receipt', "native('importDb',{filter:'image',title:'Receipt'});"), ('export', "native('exportDb',{b64:bytesToB64(db.export()),name:'kjt-finance-backup.sqlite'});"), ('sync-folder', "native('syncPick',{});")]:
    r = go(READY + "let back=null; const N=native; const G=(c,a)=>N(c,a).then(x=>{back=x;}); " + js.replace("native(", "G(", 1) + " await W(3500); const two=await native('importDb',{}); return JSON.stringify({back,two})"); shot(f'03-{n}'); ck(f'the window opens: {n}', '"back":null' in r and 'Another window is still open' in r, r[:200])
go(READY + "document.getElementById('print').innerHTML='<h1>Test report</h1>'; await native('print',{title:'Test'}); await W(5000); return 'ok'"); shot('03-print')
# ---- sync folder
S = OUT + '\\Sync é'; os.makedirs(S, exist_ok=True)
r = go(READY + "await syncInit(); await syncNow(); await W(4000); const w=await native('syncWrite',{name:'x.txt',b64:'QUJD'}), g=await native('syncRead',{name:'x.txt'}); await native('syncDelete',{name:'x.txt'}); const gone=await native('syncRead',{name:'x.txt'}), arch=(await native('fileList',{area:'archive',prefix:''})).files.map(f=>f.name), esc=[]; for(const n of ['../x','..\\\\x','C:x','a/b','x:y','.x']) esc.push((await native('syncRead',{name:n})).error); return JSON.stringify({w,g,gone,arch,esc})", env={'KJT_TEST_SYNC': S})
ck('sync folder: write, read and delete work, what is deleted is archived, no other folder is reached', '"b64":"QUJD"' in r and '"missing":true' in r and '-x.txt' in r and r.count('bad file name') == 6 and os.listdir(S) != [], [r, os.listdir(S)])
r = go(READY + "const i=await native('syncInfo',{}); await native('syncForget',{}); return JSON.stringify([i,await native('syncInfo',{})])"); ck('the folder is remembered, and forgotten when asked', '"set":true' in r and '"set":false' in r, r)
# ---- updates: only signed, newer and complete ones
def ssl(*a, data=None): return subprocess.run(['openssl', *a], input=data, capture_output=True, check=True).stdout
KEY = OUT + '/test-key.pem'; ssl('genrsa', '-out', KEY, '3072'); PUB = base64.b64encode(bytes.fromhex(ssl('rsa', '-in', KEY, '-noout', '-modulus').decode().split('=')[1].strip())).decode(); sha = hashlib.sha256(open(SETUP, 'rb').read()).hexdigest()
def sig(v, s): return base64.b64encode(ssl('dgst', '-sha256', '-sign', KEY, data=f'KJT Finance windows\n{v}\n{s}\n'.encode())).decode()
UP = {'url': 'https://raw.githubusercontent.com/BibleCorner-KJT/kjt-invest/releases/x.exe', 'version': '99.1', 'sha256': sha, 'sig': sig('99.1', sha)}; E = {'KJT_TEST_KEY': PUB, 'KJT_TEST_SETUP': SETUP}
tries = [dict(UP, url='https://example.com/x.exe'), dict(UP, version='99.2'), dict(UP, version='1.0', sig=sig('1.0', sha)), dict(UP, sha256='0' * 64, sig=sig('99.1', '0' * 64)), dict(UP, sig=''), dict(UP, sig='AAAA')]
r = json.loads(go(READY + f"const o=[]; for(const a of {json.dumps(tries)}) o.push(await native('installUpdate',a)); o.push(await native('restartApp',{{}})); return JSON.stringify(o)", env=E)); ck('a false, old, changed or unsigned update is refused', len(r) == 7 and all('error' in x for x in r), [x.get('error') for x in r])
known = open(HERE + '/known-signature.txt').read().strip(); e0 = hashlib.sha256(b'').hexdigest()
r = go(READY + f"return JSON.stringify([await native('testSigned',{{version:'0.0',sha256:'{e0}',sig:'{known}'}}), await native('testSigned',{{version:'0.1',sha256:'{e0}',sig:'{known}'}})])"); ck('the real KJT key is the one in the app', r == '[{"ok":true},{"ok":false}]', r)
m0 = os.path.getmtime(APP + '\\www\\app.js'); os.remove(APP + '\\www\\app.css')   # so that it shows when the installer has put the files in place
r = go(ENTRY('Restart to update').replace("return 'ok'", f"updateInfo=Object.assign({{platform:'windows'}},{json.dumps(UP)}); await installUpdate(); const bar=document.getElementById('upd').textContent; setTimeout(()=>document.getElementById('upd-go').click(),800); return bar"), env=E); g = until(lambda: P.poll() is not None, 15); ok = until(lambda: os.path.exists(APP + '\\www\\app.css') and running() and windows(), 60); time.sleep(4); shot('06-after-update'); ck('update: downloaded, checked, the entry saved, installed by itself and opened again', g and ok and count('Restart to update') == 1 and 'Restart' in r, [r, g, ok]); stop()
ck('the update is tidied up', until(lambda: not os.path.exists(D + '\\update'), 2) or not stop(), os.listdir(D))
os.remove(APP + '\\www\\app.css'); go(READY + f"const r=await native('installUpdate',{json.dumps(UP)}); return JSON.stringify(r)", env=E); U.PostMessageW(windows()[0][0], 0x10, 0, 0); ok = until(lambda: os.path.exists(APP + '\\www\\app.css'), 60); time.sleep(3); ck('update: closing the app installs it, and it stays closed', ok and not running(), [ok, running()])
# ---- what must never go wrong
stop(); os.rename(DB, DB + '.keep'); os.mkdir(DB); go(wait=8); shot('04-unreadable'); stop(); ck('a data file that cannot be read is not replaced', os.path.isdir(DB)); os.rmdir(DB); os.rename(DB + '.keep', DB)
go(READY + "newPasscodeFlow=async()=>'4826153907'; await securityAction('pin-on'); await saveNow(); return 'ok'"); time.sleep(1); shot('05-secure-window'); stop()
def away(): h = windows()[0][0]; U.ShowWindow(h, 6); time.sleep(2); U.ShowWindow(h, 9)
E2 = {f: open(os.path.join(q, f), 'rb').read(6) for q, _, fs in os.walk(D) if 'webview' not in q for f in fs if not f.endswith(('.json', '.txt'))}; ck('passcode on: the data and every copy are encrypted', len(E2) >= 2 and all(v == b'ITENC1' for v in E2.values()), E2)
go(app=APP, wait=8); shot('05-passcode'); stop()
keep = open(DB, 'rb').read(); un = [f for f in os.listdir(APP) if f.startswith('unins') and f.endswith('.exe')][0]; subprocess.run([APP + '\\' + un, '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART']); ok = until(lambda: not os.path.exists(APP + '\\' + EXE), 40); time.sleep(1); ck('removing the app keeps your data', ok and open(DB, 'rb').read() == keep and not os.path.exists(SM), [ok, os.listdir(D)])
print('RESULT', 'FAILED ' + str(bad) if bad else 'all passed')
