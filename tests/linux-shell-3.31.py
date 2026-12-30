import sys,types,os,base64,tempfile
home=tempfile.mkdtemp(); os.environ['XDG_DATA_HOME']=home
class M(types.ModuleType):
    def __getattr__(s,n):
        if n.startswith('__'): raise AttributeError(n)
        return type(n,(),{})
gi=M('gi'); gi.require_version=lambda *a:None; rep=M('gi.repository'); sys.modules['gi']=gi; sys.modules['gi.repository']=rep
for n in('Gtk','GLib','Gio','WebKit'): setattr(rep,n,M(n))
import importlib.util
sp=importlib.util.spec_from_file_location('k',sys.argv[1]); k=importlib.util.module_from_spec(sp); sp.loader.exec_module(k)
t=k.Tracker.__new__(k.Tracker); got={}; t.reply=lambda i,d:got.__setitem__(i,d)
import json
class V:
    def __init__(s,o): s.o=o
    def to_string(s): return json.dumps(s.o)
def call(cmd,**a): got.clear(); t.on_message(None,V({'id':'1','cmd':cmd,'args':a})); return got.get('1')
os.makedirs(k.DATA_DIR,exist_ok=True); d=b'SQLite format 3\0'+b'x'*500; b=lambda x:base64.b64encode(x).decode()
print('save',call('saveDb',b64=b(d)))
real=k.write_private
def full(p,x): 
    if 'backup' in p: raise OSError(28,'No space left on device')
    return real(p,x)
k.write_private=full; r=call('loadDb'); print('disk full: data still opens:', r.get('b64')==b(d), r.get('error')); k.write_private=real
call('loadDb'); open(k.DB,'wb').write(b'garbage'*20); call('loadDb'); print('damaged file does not replace good copy:', open(os.path.join(k.DATA_DIR,'portfolio.backup.sqlite'),'rb').read()==d)
print('archive', call('fileWrite',name='20261201-101010-KJT Finance data.sync-conflict-1.kjtf',area='archive',b64=b(d)), len(call('fileList',prefix='',area='archive')['files']), call('fileList',prefix='')['files'])
print('escape refused', call('fileRead',name='../x',area='archive'), call('fileRead',name='..',area='archive'))
