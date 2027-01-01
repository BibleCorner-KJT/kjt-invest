# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
"""On a Mac: the test build on a simulated iPhone or iPad. Usage: phone.py DEVICE_UDID APP DATABASE.sqlite OUTDIR"""
import os, shutil, sqlite3, subprocess, sys, time
U, APP, DATA, OUT = sys.argv[1:5]; ID = 'today.knowingjesus.invest'; HERE = os.path.dirname(os.path.abspath(__file__)); bad = []; os.makedirs(OUT, exist_ok=True); OUT = os.path.abspath(OUT)
def sim(*a, env=None, ok=True):
    r = subprocess.run(['xcrun', 'simctl', *a], capture_output=True, text=True, timeout=300, env={**os.environ, **(env or {})})
    if r.returncode and ok: print('simctl', a, r.stderr[-500:])
    return r.stdout.strip()
def ck(n, c, i=''): print('PASS' if c else 'FAIL', n, i, flush=True); None if c else bad.append(n)
def shot(n): sim('io', U, 'screenshot', f'{OUT}/{n}.png')
def stop(): sim('terminate', U, ID, ok=False); time.sleep(1)
def go(js=None, wait=0, during=None, sync=None):
    """opens the app; js runs inside it; returns what it answers"""
    stop(); ans = f'{OUT}/answer.txt'; env = {}
    if os.path.exists(ans): os.remove(ans)
    if js:
        open(f'{OUT}/run.js', 'w').write(js); env = {'SIMCTL_CHILD_KJT_TEST': f'{OUT}/run.js', 'SIMCTL_CHILD_KJT_TEST_OUT': ans}
        if sync: env['SIMCTL_CHILD_KJT_TEST_SYNC'] = sync
    sim('launch', U, ID, env=env); end = time.time() + 150
    if during: during()
    if not js: time.sleep(wait or 12); return ''
    while time.time() < end and not os.path.exists(ans): time.sleep(1)
    time.sleep(1); return open(ans).read() if os.path.exists(ans) else 'FAIL no answer'
def rows(p):
    c = sqlite3.connect(p); r = {}
    for (t,) in c.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").fetchall():
        if t not in ('settings', 'fx', 'fx_history', 'prices', 'price_history', 'journal', 'postings'): r[t] = sorted(map(repr, c.execute(f'SELECT * FROM "{t}"')))
    c.close(); return r
READY = "for (let i=0;i<80 && !APP_READY;i++) await new Promise(r=>setTimeout(r,500)); const W=ms=>new Promise(r=>setTimeout(r,ms)); "
sim('install', U, APP); T0 = time.time(); go(wait=20)
D = sim('get_app_container', U, ID, 'data') + '/Library/Application Support/kjt-invest'; DB = D + '/portfolio.sqlite'
while time.time() - T0 < 180 and not os.path.exists(DB): time.sleep(1)   # a simulator that has just started can be slow
T1 = round(time.time() - T0); time.sleep(4); shot('01-first-start')
ck('a first start makes its data file', os.path.exists(DB) and open(DB, 'rb').read(6) == b'SQLite', '%d s' % T1)
stop(); shutil.copy(DATA, DB); go(READY + "return 'ok'"); time.sleep(3); a = rows(DB); src = rows(DATA)
lost = [t for t in src if t in a and len(a[t]) < len(src[t])]; ck('every record of the older app is there', not lost and sum(map(len, src.values())) >= 60, f'{sum(map(len, src.values()))} -> {sum(map(len, a.values()))} {lost}')
r = go(open(HERE + '/inside.js').read()); print(r, flush=True); bad += [x for x in r.split('\n') if x.startswith('FAIL')]; stop(); b = rows(DB); ck('…and unchanged after all that', a == b, [t for t in a if a[t] != b.get(t)])
ck('the copy of the last start is kept', os.path.exists(D + '/portfolio.backup.sqlite') and not [f for f in os.listdir(D) if f.endswith('.tmp')])
# the screens, one after the other
for i, (n, js) in enumerate([('overview', "state.tab='overview';render();"), ('assets', "document.querySelector('[data-tab=assetsgroup]').click();"), ('cash-flow', "state.tab='money';render();"), ('prices', "state.tab='markets';render();"), ('stewards', "state.tab='stewardship';render();"), ('settings', "state.tab='more';render();"), ('new-entry', "txForm();"), ('dark', "PREFS.theme='dark';applyLook();state.tab='overview';render();")]):
    go(READY + js + " await W(1500); return 'ok'"); shot(f'02-{n}')
# a change, and the app is left at once: iOS gives it a moment to save
go(READY + "PREFS.theme='light'; await savePrefs(); const a=q('SELECT id FROM accounts WHERE sealed IS NULL OR sealed=0 ORDER BY id LIMIT 1')[0].id; run(\"INSERT INTO transactions(account_id,date,kind,amount,payee,created) VALUES(?,?,'out',12.34,'Left at once',1)\",[a,today()]); BALC={}; save(); return 'ok'")
sim('launch', U, 'com.apple.Preferences'); time.sleep(6); stop(); c = sqlite3.connect(DB); ck('an entry made just before leaving the app is saved', c.execute("SELECT COUNT(*) FROM transactions WHERE payee='Left at once'").fetchone()[0] == 1); c.close()
# phone windows
for n, js in [('import', "native('importDb',{});"), ('receipt', "native('importDb',{filter:'image',title:'Choose a photo or PDF of the receipt'});"), ('export', "native('exportDb',{b64:bytesToB64(db.export()),name:'kjt-finance-backup.sqlite'});"), ('sync-folder', "native('syncPick',{});"), ('print', "0; document.getElementById('print').innerHTML='<h1>Test report</h1><table><tr><td>One</td><td>1.00</td></tr></table>'; native('print',{title:'Test'});")]:
    r = go(READY + "let back=null; const N=native; const G=(c,a)=>N(c,a).then(x=>{back=x;}); " + js.replace("native(", "G(", 1) + " await W(5000); const two = await native('exportDb',{b64:'QQ==',name:'x'}); return JSON.stringify({back, two})"); time.sleep(2); shot(f'03-{n}')
    ck(f'the window opens: {n}', '"back":null' in r and ('still open' in r or n == 'print'), r[:200])
r = go(READY + "return JSON.stringify(await native('captureReceipt',{}))"); ck('no camera: said so', 'Could not open the camera' in r, r)
# a sync folder, with another device's file in it
S = D + '/../../../Documents/Sync'; os.makedirs(S, exist_ok=True); S = os.path.realpath(S)
r = go(READY + "SYNC.on=true; await syncInit(); await syncNow(); await W(4000); const L=(await native('syncList',{})).files.map(f=>f.name); const w=await native('syncWrite',{name:'other device.txt',b64:'QUJD'}), g=await native('syncRead',{name:'other device.txt'}), x=await native('syncDelete',{name:'other device.txt'}), gone=await native('syncRead',{name:'other device.txt'}), arch=(await native('fileList',{area:'archive'})).files.map(f=>f.name), esc=await native('syncRead',{name:'../x'}); return JSON.stringify({set:(await native('syncInfo',{})),L,w,g:g.b64,x,gone,arch,esc:esc.error})", sync=S)
print(r); ck('sync folder: the app writes its copy there; write, read and delete work, and what is deleted is archived', '"set":true' in r and '"g":"QUJD"' in r and '"missing":true' in r and 'other device.txt"]' in r and '"esc":"bad file name"' in r and any(open(os.path.join(S, f), 'rb').read(6) == b'SQLite' for f in os.listdir(S)), os.listdir(S))
r = go(READY + "const i=await native('syncInfo',{}); await native('syncForget',{}); return JSON.stringify([i,await native('syncInfo',{})])"); ck('the folder is remembered, and forgotten when asked', '"set":true' in r and '"set":false' in r, r)
# a file that cannot be read is never replaced
stop(); os.rename(DB, DB + '.keep'); os.mkdir(DB); go(wait=10); shot('04-unreadable'); ck('a data file that cannot be read is not replaced', os.path.isdir(DB)); stop(); os.rmdir(DB); os.rename(DB + '.keep', DB)
# passcode
r = go(READY + "newPasscodeFlow=async()=>'4826153907'; await securityAction('pin-on'); await saveNow(); return JSON.stringify([!!CRYPT, PREFS.pinLength])"); time.sleep(2); stop()
E = {}
for root, _, fs in os.walk(D):
    for f in fs:
        if not f.endswith(('.json', '.bookmark', '.txt')): E[f] = open(os.path.join(root, f), 'rb').read(6)
ck('passcode on: the data and every copy are encrypted', len(E) >= 2 and all(v == b'ITENC1' for v in E.values()), f'{r} {E}')
UN = "const W=ms=>new Promise(r=>setTimeout(r,ms)); const L=document.getElementById('lock'); for(let i=0;i<60&&L.hidden;i++) await W(300); const asks=!L.hidden&&!APP_READY; const type=async s=>{for(const c of s){L.querySelector(`[data-k=\"${c}\"]`).click(); await W(60);} await W(4000);}; await type('1111122222'); const wrong=!APP_READY; await type('4826153907'); for(let i=0;i<40&&!APP_READY;i++) await W(300); "
r = go(UN.split("await type('1111")[0] + "return String(asks)"); shot('05-passcode'); ck('the app asks for the passcode', r == 'true', r)
r = go(UN + "return JSON.stringify({asks,wrong,open:APP_READY,n:q('SELECT COUNT(*) n FROM transactions')[0].n})"); ck('a wrong one does not open it, the right one does', '"asks":true,"wrong":true,"open":true' in r, r)
# hidden in the list of open apps
go(UN + "return 'ok'"); sim('launch', U, 'com.apple.Preferences'); time.sleep(3)
S = [os.path.join(q, f) for q, _, fs in os.walk(D.split('/Library/')[0] + '/Library/SplashBoard') for f in fs if f.endswith('.ktx')]; print('NOTE pictures kept by iOS for the list of open apps:', len(S))
# Face ID on the simulator (the simulator has no passcode of its own, so the keychain may refuse: told, not judged)
sim('spawn', U, 'notifyutil', '-s', 'com.apple.BiometricKit.enrollmentChanged', '1', ok=False); sim('spawn', U, 'notifyutil', '-p', 'com.apple.BiometricKit.enrollmentChanged', ok=False)
def face():
    for _ in range(22): time.sleep(1.5); sim('spawn', U, 'notifyutil', '-p', 'com.apple.BiometricKit_Sim.pearl.match', ok=False)
r = go(UN + "const av=await native('bioAvailable',{}), en=await native('bioEnable',{dek:'QUJD'}), un=en.ok?await native('bioUnlock',{}):null; await native('bioDisable',{}); const af=en.ok?await native('bioUnlock',{}):null; return JSON.stringify({av,en,un,af})", during=face); print('NOTE Face ID:', r); shot('06-face')
go(UN + "return 'ok'"); L = sim('spawn', U, 'log', 'show', '--last', '20m', '--style', 'compact', '--predicate', 'process == "ReportCrash" OR eventMessage CONTAINS "today.knowingjesus.invest" AND eventMessage CONTAINS[c] "crash"', ok=False); n = [f for f in os.listdir(os.path.expanduser('~/Library/Logs/DiagnosticReports')) if 'KJT' in f] if os.path.isdir(os.path.expanduser('~/Library/Logs/DiagnosticReports')) else []; ck('the app never crashed', not n, n)
print('RESULT', 'FAILED ' + str(bad) if bad else 'all passed')
