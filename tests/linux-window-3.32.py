# SPDX-FileCopyrightText: 2026 The KJT team, Knowing Jesus Today
# SPDX-License-Identifier: GPL-2.0-or-later
# Opens the real Linux window. Usage: python3.12 run.py APPDIR   (needs xvfb, xdotool, python3-xlib, dbus, GTK 4, WebKitGTK 6)
import os, shutil, sqlite3, subprocess, sys, tempfile, time
APP = sys.argv[1]; FIX = sys.argv[2]; SHOT = sys.argv[3]; bad = []
CLOSER = os.path.join(tempfile.mkdtemp(), 'close.py'); open(CLOSER, 'w').write('''import sys
from Xlib import X, display
from Xlib.protocol import event
d = display.Display(); w = d.create_resource_object('window', int(sys.argv[1])); P = d.intern_atom('WM_PROTOCOLS'); D = d.intern_atom('WM_DELETE_WINDOW')
w.send_event(event.ClientMessage(window=w, client_type=P, data=(32, [D, X.CurrentTime, 0, 0, 0]))); d.sync()
''')   # what a click on the window's X sends
def ck(n, c, i=''): print('PASS' if c else 'FAIL', n, i, flush=True); None if c else bad.append(n)
def session(home, app, secs=16, shot=None, quit=True):
    env = dict(os.environ, XDG_DATA_HOME=home, HOME=home, GDK_BACKEND='x11', GSK_RENDERER='cairo', LIBGL_ALWAYS_SOFTWARE='1', WEBKIT_DISABLE_DMABUF_RENDERER='1', WEBKIT_DISABLE_SANDBOX_THIS_IS_DANGEROUS='1')
    inner = f'''"{sys.executable}" "{app}/kjt_invest.py" > "{home}/out.txt" 2>&1 & P=$!; sleep {secs}; {f'import -window root "{shot}";' if shot else ''}
W=$(xdotool search --onlyvisible --name KJT | head -1); echo "W=$W"; {f'"{sys.executable}" "{CLOSER}" $W; for i in 1 2 3 4 5 6 7 8 9 10 11 12; do sleep 1; kill -0 $P 2>/dev/null || break; done;' if quit else ''} if kill -0 $P 2>/dev/null; then echo RUNNING; kill $P; else echo CLOSED; fi'''
    return subprocess.run(['xvfb-run', '-a', '-s', '-screen 0 480x860x24', 'dbus-run-session', '--', 'bash', '-c', inner], env=env, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, timeout=120).stdout
def rows(p):
    c = sqlite3.connect(p); r = {t: sorted(map(repr, c.execute(f'select * from "{t}"'))) for (t,) in c.execute("select name from sqlite_master where type='table' and name not like 'sqlite_%'") if t in ('accounts', 'transactions', 'account_balances', 'properties', 'loans', 'loan_payments', 'recurring', 'metal_holdings', 'investments', 'inv_trades')}; c.close(); return r
def home(name='h'):
    h = os.path.join(tempfile.mkdtemp(), name); os.makedirs(h + '/kjt-invest'); shutil.copy(FIX, h + '/kjt-invest/portfolio.sqlite'); return h, h + '/kjt-invest/portfolio.sqlite'
h, db = home(); session(h, APP); a = rows(db); out = session(h, APP, shot=SHOT); b = rows(db)
ck('the window opens', 'W=' in out and out.split('W=')[1][:1].isdigit(), out.strip()); ck('X closes it', 'CLOSED' in out); ck('every record is the same after closing', a == b and sum(map(len, a.values())) > 20, sum(map(len, a.values())))
ck('a safety copy is kept', os.path.exists(h + '/kjt-invest/portfolio.backup.sqlite'))
h, db = home('Zoé & Émile (home)'); app = h + '/my app #1'; shutil.copytree(APP, app); out = session(h, app); ck('a home folder with spaces, accents and signs', 'CLOSED' in out and len(rows(db)['transactions']) == len(a['transactions']) and os.path.exists(h + '/kjt-invest/portfolio.backup.sqlite'), out.strip())
h, db = home(); os.makedirs(h + '/kjt-invest/portfolio.backup.sqlite'); session(h, APP); ck('no room for the safety copy: your data still opens and stays whole', rows(db)['transactions'] == a['transactions'])
h, db = home(); os.remove(db); os.makedirs(db); session(h, APP, shot=SHOT.replace('.png', '-unreadable.png')); ck('a data file that cannot be read is not replaced', os.path.isdir(db))
print('RESULT', 'FAILED' if bad else 'all passed')
