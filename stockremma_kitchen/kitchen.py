"""Shared cooking sessions. SQLite serializes changes. All deadlines use UTC epoch seconds."""
import sys, json, os, re, time, uuid, threading, traceback, math
from contextlib import closing
from urllib.request import Request, build_opener, HTTPRedirectHandler, ProxyHandler

def init(db):
    db.executescript("""
    CREATE TABLE IF NOT EXISTS cooks(id TEXT PRIMARY KEY, recipe TEXT, rev INTEGER, data TEXT);
    CREATE TABLE IF NOT EXISTS deliveries(id TEXT PRIMARY KEY, cook TEXT, target TEXT, msg TEXT, attempts INTEGER, due INTEGER);
    CREATE TABLE IF NOT EXISTS voice(id TEXT PRIMARY KEY);
    """)

def ensure(ok, text='Eingabe prüfen'):
    if not ok:
        raise ValueError(text)

def word(value, limit=80):
    ensure(isinstance(value,str) and 0<len(value.strip())<=limit,'Name fehlt oder ist zu lang.')
    return value.strip()

def seconds(x):
    ensure(type(x) in (float,int) and math.isfinite(x) and 1<=x<=31536000,'Zeit muss zwischen einer Sekunde und 365 Tagen liegen.')
    return round(x)

def targets(items):
    ensure(type(items)==list and len(items)<=12)
    for x in items:
        ensure(re.fullmatch(r'(ha|notify\.mobile_app_[a-z0-9_]+|assist_satellite\.[a-z0-9_]+)',x),'Unbekanntes Ziel')
    return list(dict.fromkeys(items))

def rows(db):
    for data,body,photo in db.execute("""SELECT data,body,photo FROM cooks c JOIN versions v
        ON c.recipe=v.id AND c.rev=v.rev ORDER BY c.rowid DESC"""):
        yield dict(json.loads(data),r=json.loads(body),photo=photo)

def store(db,c):
    data={k:v for k,v in c.items() if k not in ('r','photo')}
    db.execute('UPDATE cooks SET data=? WHERE id=?',(json.dumps(data),c['id']))

def queue(db,c,msg,now):
    for target in c['targets']:
        db.execute('INSERT INTO deliveries VALUES (?,?,?,?,0,?)',
            (uuid.uuid4().hex,c['id'],target,msg,now))

def tick(db,c,now):
    changed=False
    for t in c['timers']:
        if t['status']!='running' or now<t['due']:
            continue
        changed=True
        events=[]
        while now>=t['due']:
            i=t['index']
            events.append(t['phases'][i]['label'])
            if i+1==len(t['phases']):
                t['status']='done'
                break
            t['index']+=1
            t['due']+=t['phases'][i+1]['seconds']
        t['version']+=1
        t['alarm']=events[-1] if len(events)==1 else f'{len(events)} Termine verstrichen. Zuletzt: '+events[-1]
        queue(db,c,f"{c['owner']}, {c['r']['title'][:100]}. {t['name']}. {t['alarm']}",now)
    if changed:
        store(db,c)

def state(db):
    with db:
        db.execute('BEGIN')
        data=list(rows(db))
        failed=[dict(cook=c,target=t,attempts=a) for c,t,a in db.execute(
            'SELECT cook,target,max(attempts) FROM deliveries WHERE attempts>0 GROUP BY cook,target')]
    return dict(now=time.time(),cooks=data,errors=failed)

def checked(c,key):
    ensure(re.fullmatch('[0-9]+-[0-9]+',key))
    i,j=map(int,key.split('-'))
    ensure(i<len(c['r']['groups']) and j<len(c['r']['groups'][i]['ingredients']))

def move_timer(t,op,now,extra=0):
    if op=='pause' and t['status']=='running':
        t.update(left=max(1,t['due']-now),status='paused')
    elif op=='resume' and t['status']=='paused':
        t.update(due=now+t['left'],status='running')
    elif op=='extend':
        n=seconds(extra)
        if t['status']=='paused':
            t['left']+=n
        else:
            t.update(due=max(t['due'],now)+n,status='running',alarm='')
    elif op=='ack':
        t['alarm']=''
    else:
        raise ValueError('Timer hat sich geändert.')
    t['version']+=1

def apply(db,x):
    now=int(time.time())
    op=x['op']
    conflict='Auf einem anderen Gerät geändert. Stand aktualisiert, bitte erneut prüfen.'
    with db:
        db.execute('BEGIN IMMEDIATE')
        if op=='start':
            key=uuid.uuid4().hex
            row=db.execute('SELECT body FROM versions WHERE id=? AND rev=?',(x['recipe'],x['rev'])).fetchone()
            ensure(row,'Rezeptversion fehlt')
            r=json.loads(row[0])
            n=x.get('amount')
            ensure(not r['yield'] or (type(n) in (float,int) and 0<n<=10000000),'Menge prüfen')
            c=dict(id=key,owner=word(x['owner'],40),step=0,amount=n,checks=[],timers=[],
                   targets=targets(x['targets']),started=now)
            if x.get('batch') is not None:
                batch=x['batch']
                values=batch['values']
                items=[v for g in r['groups'] for v in g['ingredients']]
                ensure(type(values)==list and len(values)==len(items),'Mengen passen nicht zum Rezept.')
                for item,v in zip(items,values):
                    ensure((v is None and item['amount'] is None) or
                           (type(v) in (float,int) and math.isfinite(v) and v>=0),'Menge prüfen')
                c['batch']=dict(label=word(batch['label'],500),values=values)
            for k in set(x['checks']):
                checked(dict(c,r=r),k)
                c['checks'].append(k)
            db.execute('INSERT INTO cooks VALUES(?,?,?,?)',(key,x['recipe'],x['rev'],json.dumps(c)))
            return key
        c=next((v for v in rows(db) if v['id']==x['id']),None)
        ensure(c,'Zubereitung schon beendet.')
        tick(db,c,now)
        if op=='step':
            ensure(c['step']==x['before'],conflict)
            ensure(type(x['value'])==int and 0<=x['value']<len(c['r']['steps']))
            c['step']=x['value']
        elif op=='check':
            k=x['key']
            checked(c,k)
            if bool(x['value'])!=(k in c['checks']):
                (c['checks'].append if x['value'] else c['checks'].remove)(k)
        elif op=='settings':
            ensure([c['owner'],c['targets']]==x['before'],conflict)
            c.update(owner=word(x['owner'],40),targets=targets(x['targets']))
        elif op=='test':
            queue(db,dict(c,targets=targets(x['targets'])),'Stockremma Kitchen. Testmeldung für '+c['owner'],now)
        elif op=='finish':
            ensure(not c['timers'],'Bitte zuerst die Timer quittieren oder entfernen.')
            ensure(x['before']==c['step'],conflict)
            db.execute('DELETE FROM cooks WHERE id=?',(c['id'],))
            return None
        elif op=='timer':
            ensure(len(c['timers'])<40 and 1<=len(x['phases'])<=100,'Maximal 40 Timer und 100 Abschnitte.')
            phases=[dict(label=word(p['label'],140),seconds=seconds(p['seconds'])) for p in x['phases']]
            ensure(x['before']==c['step'],conflict)
            c['timers'].append(dict(id=uuid.uuid4().hex,step=c['step'],name=word(x['name']),
                phases=phases,index=0,status='running',due=now+phases[0]['seconds'],alarm='',version=1))
        else:
            t=next((v for v in c['timers'] if v['id']==x['timer']),None)
            ensure(t and t['version']==x['version'],conflict)
            if op=='remove' or (op=='ack' and t['status']=='done'):
                c['timers'].remove(t)
            else:
                move_timer(t,op,now,x.get('extra'))
        store(db,c)
        return c['id']

# Never proxy arbitrary URLs, actions or service data from the browser.
class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):
        return None

def ha(path,payload=None):
    token=os.environ.get('SUPERVISOR_TOKEN')
    if not token:
        raise MissingToken('Kein HA-Zugang')
    req=Request('http://supervisor/core/api/'+path,
        None if payload is None else json.dumps(payload).encode(),
        {'Authorization':'Bearer '+token,'Content-Type':'application/json','Accept':'application/json','Accept-Encoding':'identity'})
    with build_opener(ProxyHandler({}),NoRedirect()).open(req,timeout=8) as response:
        return json.load(response)

class MissingToken(RuntimeError):
    pass

def discover(path):
    from urllib.error import HTTPError, URLError
    for attempt in range(2):
        try:
            data=ha(path)
            if path=='services' and isinstance(data,dict):
                data=[dict(domain=d,services=s) for d,s in data.items()]
            if not isinstance(data,list):
                raise ValueError()
            return data,None
        except MissingToken:
            error='Supervisor-Zugang fehlt. App neu starten.'
            break
        except HTTPError as exc:
            error=f'HTTP {exc.code}'
            if exc.code in (401,403):
                error+=' – Supervisor hat den API-Zugriff abgelehnt.'
                break
        except (URLError,TimeoutError,OSError) as exc:
            error='Zeitüberschreitung' if isinstance(getattr(exc,'reason',exc),TimeoutError) else 'Supervisor nicht erreichbar'
        except ValueError:
            error='Unbekanntes Antwortformat'
        except Exception as exc:
            error=type(exc).__name__
        if not attempt:
            time.sleep(.5)
    print(f'Gerätesuche /{path}: {error}',file=sys.stderr,flush=True)
    return [],error

def devices():
    from concurrent.futures import ThreadPoolExecutor
    items={'ha':'Home Assistant · Mitteilungen'}
    with ThreadPoolExecutor(max_workers=2) as pool:
        (services,phone_error),(states,voice_error)=pool.map(discover,['services','states'])
    errors=[]
    if phone_error:
        errors.append('Handys (/services): '+phone_error)
    if voice_error:
        errors.append('Satelliten (/states): '+voice_error)
    for domain in services:
        if not isinstance(domain,dict) or domain.get('domain')!='notify':
            continue
        names=domain.get('services')
        if not isinstance(names,(list,dict)):
            errors.append('Handys: Dienstliste nicht lesbar.')
            continue
        for service in names:
            if isinstance(service,str) and re.fullmatch('mobile_app_[a-z0-9_]+',service):
                items['notify.'+service]=service[11:].replace('_',' ').title()
    for ent in states:
        if not isinstance(ent,dict):
            continue
        key=ent.get('entity_id')
        if not isinstance(key,str) or not re.fullmatch(r'assist_satellite\.[a-z0-9_]+',key):
            continue
        attr=ent.get('attributes')
        if not isinstance(attr,dict) or ent.get('state') in ('unknown','unavailable'):
            continue
        try:
            supports=int(attr.get('supported_features') or 0)&1
        except (ValueError,TypeError,OverflowError):
            continue
        if supports:
            items[key]='Ansage · '+str(attr.get('friendly_name') or key)
    return dict(items=items,online=not errors,errors=errors)

def deliver(target,msg,key):
    targets([target])
    if target=='ha':
        return ha('services/persistent_notification/create',dict(title='Stockremma Kitchen',message=msg,notification_id='kitchen_'+key))
    if target.startswith('notify.'):
        return ha('services/notify/'+target.split('.')[1],dict(title='Stockremma Kitchen',message=msg,data={'tag':'kitchen_'+key}))
    return ha('services/assist_satellite/announce',dict(entity_id=target,message=msg))

def dispatch(db):
    row=db.execute('SELECT id,target,msg,attempts FROM deliveries WHERE due<=? AND attempts<6 ORDER BY due LIMIT 1',(time.time(),)).fetchone()
    if not row:
        return False
    key,target,msg,n=row
    try:
        deliver(target,msg,key)
    except Exception:
        with db:
            db.execute('UPDATE deliveries SET attempts=?,due=? WHERE id=?',(n+1,int(time.time())+5*2**n,key))
        print('Küchenmeldung fehlgeschlagen, Versuch',n+1,flush=True)
    else:
        with db:
            db.execute('DELETE FROM deliveries WHERE id=?',(key,))
    return True

def advance(db):
    now=int(time.time())
    with db:
        db.execute('BEGIN IMMEDIATE')
        db.execute("DELETE FROM deliveries WHERE attempts>=6 AND due<?",(now-3600,))
        for c in list(rows(db)):
            tick(db,c,now)


def voice_command(db,cmd):
    # Explicit, fresh commands only. No command picks an arbitrary cook or timer.
    if not isinstance(cmd,str) or not re.fullmatch(r'\d+\|(next|repeat|extend|time|salt)\|.{0,40}',cmd):
        return
    stamp,op,owner=cmd.split('|',2)
    if abs(time.time()-int(stamp)/1000)>15:
        return
    now=int(time.time())
    with db:
        db.execute('BEGIN IMMEDIATE')
        if not db.execute('INSERT OR IGNORE INTO voice VALUES(?)',(cmd,)).rowcount:
            return
        db.execute('DELETE FROM voice WHERE rowid<(SELECT max(rowid)-50 FROM voice)')
        selected=[c for c in rows(db) if not owner or c['owner'].casefold()==owner.casefold()]
        if len(selected)!=1:
            return 'Bitte in der Küche genau eine passende Zubereitung auswählen.'
        c=selected[0]
        tick(db,c,now)
        if op in ('repeat','next'):
            if op=='next':
                if c['step']+1>=len(c['r']['steps']):
                    return 'Du bist schon beim letzten Schritt.'
                c['step']+=1
                store(db,c)
            return f"Schritt {c['step']+1}. "+c['r']['steps'][c['step']]['text'][:600]
        if op=='salt':
            factor=c['amount']/c['r']['yield']['amount'] if c['r']['yield'] else 1
            amounts=[]
            for idx,(g,i) in enumerate((g,i) for g in c['r']['groups'] for i in g['ingredients']):
                if i['name'].lower()=='salz' and i['amount'] and i['scale']!='manual':
                    n=c['batch']['values'][idx] if c.get('batch') else i['amount']*(factor if i['scale']=='linear' else 1)
                    amounts.append(str(round(n,3)).replace('.',',')+' '+(i['unit'] or '')+' für '+g['name'])
            return 'Salz: '+', '.join(amounts) if amounts else 'Keine eindeutige Salzmenge hinterlegt.'
        timers=[t for t in c['timers'] if t['status']=='running']
        if not timers:
            return 'Kein Timer läuft.'
        if op=='extend':
            if len(timers)!=1:
                return 'Mehrere Timer laufen. Bitte in der App verlängern.'
            move_timer(timers[0],'extend',now,600)
            store(db,c)
            return 'Timer um zehn Minuten verlängert.'
        return '. '.join(f"{t['name']}: noch {max(1,math.ceil((t['due']-now)/60))} Minuten" for t in timers)

def dashboard(db):
    result=[]
    for c in rows(db):
        result.append(dict(owner=c['owner'],title=c['r']['title'][:100],step=c['step']+1,
            timers=[dict(name=t['name'],status=t['status'],due=t['due'] if t['status']=='running' else None,
                         alarm=t['alarm']) for t in c['timers']]))
    return dict(state=str(len(result)),attributes=dict(friendly_name='Stockremma Kitchen',icon='mdi:chef-hat',active=result))

def start_workers(connect,voice):
    def loop(fn,delay):
        with closing(connect()) as db:
            while True:
                try:
                    more=fn(db)
                except Exception:
                    db.rollback()
                    traceback.print_exc()
                    more=False
                time.sleep(.1 if more else delay)
    def sync(db):
        last=None
        refresh=0
        while True:
            try:
                payload=dashboard(db)
                if last!=payload or time.time()>refresh:
                    ha('states/sensor.stockremma_kitchen',payload)
                    last=payload
                    refresh=time.time()+60
                if voice:
                    cmd=ha('states/input_text.stockremma_befehl')['state']
                    answer=voice_command(db,cmd)
                    if answer:
                        ha('states/sensor.stockremma_antwort',dict(state=cmd.split('|')[0],attributes={'text':answer}))
                time.sleep(2)
            except Exception:
                time.sleep(10)
    def sync_loop():
        with closing(connect()) as db:
            sync(db)
    for fn,delay in [(advance,1),(dispatch,1)]:
        threading.Thread(target=loop,args=(fn,delay),daemon=True).start()
    if os.environ.get('SUPERVISOR_TOKEN'):
        threading.Thread(target=sync_loop,daemon=True).start()
