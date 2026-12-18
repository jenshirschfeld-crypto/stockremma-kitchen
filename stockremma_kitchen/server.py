import kitchen
import json, math, sqlite3, uuid, base64, sys, re, os, traceback
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from contextlib import closing
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
LOCAL = sys.argv[1:] == ['--local']
DATA = ROOT.parent/'test-data' if LOCAL else Path('/data')
SCHEMA = json.loads((ROOT/'schema.json').read_text('utf8'))

def require(ok, msg):
    if not ok:
        raise ValueError(msg)

# Only the keywords in the bundled recipe schema are used.
def validate(x, s=SCHEMA, p='Rezept'):
    if 'anyOf' in s:
        if x is None:
            return
        return validate(x,s['anyOf'][0],p)
    if 'const' in s or 'enum' in s:
        return require(x in s.get('enum',[s.get('const')]), p+': ungültiger Wert')
    t=s['type']
    err=p+': ungültig oder leer'
    if t=='object':
        require(type(x)==dict,err)
        require(set(s['required'])<=set(x)<=set(s['properties']),p+': Felder prüfen – '+', '.join(set(x)^set(s['properties'])))
        for k,v in x.items():
            validate(v,s['properties'][k],p+'.'+k)
    elif t=='array':
        require(type(x)==list and len(x)>=s['minItems'],err)
        for i,v in enumerate(x):
            validate(v,s['items'],f'{p}[{i+1}]')
    elif t=='string':
        require(type(x)==str and x.strip(),err)
    elif t=='integer':
        require(type(x)==int and x>=1,err)
    elif t=='number':
        require(type(x) in (float,int) and math.isfinite(x) and s.get('minimum',x)<=x<=s.get('maximum',x) and ('exclusiveMinimum' not in s or x>0),err)
    else:
        raise ValueError(err)

def check(r):
    validate(r)
    require((r['recipe_id'] is None)==(r['base_revision'] is None),'ID und Version müssen zusammen vorliegen.')
    require(len(json.dumps(r,ensure_ascii=False).encode())<=1000000,'Rezept über 1 MB')

def connect():
    return sqlite3.connect(DATA/'kitchen.db',timeout=10)

def read(db):
    result=[]
    for body,photo,deleted,stamp in db.execute("""SELECT body,photo,deleted,stamp FROM versions
      JOIN (SELECT id,max(rev) rev FROM versions GROUP BY id) USING(id,rev) ORDER BY stamp DESC"""):
        result.append(dict(r=json.loads(body),photo=photo,deleted=deleted,date=stamp))
    return result

def save(db,obj):
    r=obj['r']
    check(r)
    key,rev=r['recipe_id'],r['base_revision']
    db.execute('BEGIN IMMEDIATE')
    if key:
        last=db.execute('SELECT max(rev) FROM versions WHERE id=?',(key,)).fetchone()[0]
        require(last==rev,'Versionskonflikt. Entwurf als JSON sichern und aktuellen Stand neu laden.')
    else:
        key,rev=uuid.uuid4().hex,0
    photo=obj.get('photo')
    if photo and photo.startswith('data:image/jpeg;base64,'):
        b=base64.b64decode(photo.split(',',1)[1],validate=True)
        require(b.startswith(b'\xff\xd8') and len(b)<=3000000,'Ungültiges Foto oder über 3 MB')
        photo=uuid.uuid4().hex
        db.execute('INSERT INTO photos VALUES(?,?)',(photo,b))
    elif photo is not None:
        require(db.execute('SELECT 1 FROM photos WHERE id=?',(photo,)).fetchone(),'Foto fehlt')
    r.update(recipe_id=key,base_revision=rev+1)
    body=json.dumps(r,ensure_ascii=False)
    db.execute('INSERT INTO versions(id,rev,body,photo,deleted) VALUES(?,?,?,?,?)',
               (key,rev+1,body,photo,int(bool(obj.get('deleted')))))
    tmp=DATA/f'{key}-{rev+1}.tmp'
    tmp.write_text(body,encoding='utf8')
    tmp.replace(tmp.with_suffix('.json'))
    db.commit()
    return key

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*args): pass
    def reply(self,value,mime='application/json',code=200):
        b=value if isinstance(value,bytes) else json.dumps(value).encode()
        self.send_response(code)
        self.send_header('Content-Type',mime)
        self.send_header('Cache-Control','no-store')
        self.send_header('X-Content-Type-Options','nosniff')
        self.send_header('Content-Security-Policy',"default-src 'self'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'")
        self.send_header('Content-Length',str(len(b)))
        self.end_headers()
        self.wfile.write(b)

    def route(self):
        if self.client_address[0]!=('127.0.0.1' if LOCAL else '172.30.32.2'):
            return self.reply('Zugriff verweigert',code=403)
        p=urlsplit(self.path).path
        files={'/calculator.js':('calculator.js','text/javascript; charset=utf-8'),'/math.js':('math.js','text/javascript; charset=utf-8'),'/sessions.js':('sessions.js','text/javascript; charset=utf-8'),'/':('index.html','text/html; charset=utf-8'),'/style.css':('style.css','text/css'),'/app.js':('app.js','text/javascript; charset=utf-8')}
        try:
            if self.command=='GET' and p in files:
                name,mime=files[p]
                return self.reply((ROOT/name).read_bytes(),mime)
            with closing(connect()) as db:
                if self.command=='POST':
                    n=int(self.headers.get('Content-Length',0))
                    require(0<n<=5500000 and self.headers.get('X-Kitchen')=='1','Anfrage ungültig oder zu groß')
                    obj=json.loads(self.rfile.read(n))
                    if p=='/cook':
                        key=kitchen.apply(db,obj)
                        return self.reply(dict(kitchen.state(db),key=key))
                    if p=='/check':
                        check(obj)
                        return self.reply(True)
                    if p=='/save':
                        return self.reply(save(db,obj))
                elif p=='/sessions':
                    return self.reply(kitchen.state(db))
                elif p=='/devices':
                    return self.reply(kitchen.devices())
                elif p=='/list':
                    return self.reply(read(db))
                elif re.fullmatch('/history/[a-f0-9]{32}',p):
                    return self.reply([dict(r=json.loads(b),photo=f,date=d,deleted=t) for b,f,d,t in db.execute(
                       'SELECT body,photo,stamp,deleted FROM versions WHERE id=? ORDER BY rev DESC',(p.split('/')[-1],))])
                elif re.fullmatch('/photo/[a-f0-9]{32}',p):
                    row=db.execute('SELECT data FROM photos WHERE id=?',(p.split('/')[-1],)).fetchone()
                    if row: return self.reply(row[0],'image/jpeg')
            self.reply('Nicht gefunden',code=404)
        except (ValueError,TypeError,KeyError,AttributeError,OverflowError,RecursionError) as e:
            self.reply(str(e),code=400)
        except Exception:
            traceback.print_exc()
            self.reply('Serverfehler. Speicher und Protokoll prüfen.',code=500)
    do_GET=do_POST=route

if __name__=='__main__':
    os.umask(0o077)
    DATA.mkdir(exist_ok=True)
    with closing(connect()) as db:
        db.executescript("""CREATE TABLE IF NOT EXISTS versions(id TEXT,rev INTEGER,body TEXT,photo TEXT,
          deleted INTEGER,stamp TEXT DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(id,rev));
          CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY,data BLOB);""")
        kitchen.init(db)
        kitchen.advance(db)
    options=DATA/'options.json'
    kitchen.start_workers(connect,options.exists() and json.loads(options.read_text()).get('voice_control',False))
    ThreadingHTTPServer(('127.0.0.1' if LOCAL else '0.0.0.0',8099),Handler).serve_forever()
