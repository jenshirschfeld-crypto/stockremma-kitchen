import sys, sqlite3, tempfile, time, json, unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parent.parent/'stockremma_kitchen'))
import kitchen as k

class Sessions(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.path=Path(self.temp.name)/'kitchen.db'
        self.db=sqlite3.connect(self.path)
        self.db.execute('CREATE TABLE versions(id TEXT,rev INTEGER,body TEXT,photo TEXT)')
        body={'title':'Demo','steps':[{'text':'Mischen'},{'text':'Warten'}],'groups':[{'name':'Teig','ingredients':[dict(name='Salz',scale='linear',amount=10,unit='g')]}],'yield':{'amount':2}}
        self.db.execute('INSERT INTO versions VALUES("demo",1,?,NULL)',(json.dumps(body),))
        k.init(self.db)
        self.start=dict(op='start',recipe='demo',rev=1,owner='A',amount=1,checks=[],targets=['ha'])
        self.key=k.apply(self.db,self.start)
    def tearDown(self):
        self.db.close()
        self.temp.cleanup()
    def runop(self,op,**kw):
        return k.apply(self.db,dict(op=op,id=self.key,**kw))
    def create(self):
        self.runop('timer',name='Teig',before=0,phases=[dict(label='Prüfen',seconds=30),dict(label='Ende',seconds=60)])
    def item(self):
        return k.state(self.db)['cooks'][-1]
    def test_restart(self):
        self.create()
        due=self.item()['timers'][0]['due']
        self.db.close()
        self.db=sqlite3.connect(self.path)
        k.init(self.db)
        with patch.object(k.time,'time',return_value=due+90):
            k.advance(self.db)
            k.advance(self.db)
        self.assertEqual(self.item()['timers'][0]['status'],'done')
        self.assertEqual(self.db.execute('SELECT count(*) FROM deliveries').fetchone()[0],1)
        with patch.object(k.time,'time',return_value=due+91),patch.object(k,'ha',side_effect=OSError):
            k.dispatch(self.db)
        self.assertTrue(k.state(self.db)['errors'])
        with patch.object(k.time,'time',return_value=due+500),patch.object(k,'ha') as ha:
            k.dispatch(self.db)
            self.assertTrue(ha.called)
    def test_recovery(self):
        self.create()
        t=self.item()['timers'][0]
        self.runop('pause',timer=t['id'],version=1)
        with patch.object(k.time,'time',return_value=t['due']+500):
            k.advance(self.db)
        self.assertEqual(self.item()['timers'][0]['status'],'paused')
        self.runop('resume',timer=t['id'],version=2)
        first=self.item()['timers'][0]['due']
        with patch.object(k.time,'time',return_value=first+5):
            k.advance(self.db)
            self.assertEqual(self.item()['timers'][0]['due'],first+60)
            with self.assertRaises(ValueError):
                self.runop('pause',timer=t['id'],version=3)
    def test_concurrent(self):
        self.runop('step',before=0,value=1)
        self.runop('check',key='0-0',value=True)
        with self.assertRaises(ValueError):
            self.runop('step',before=0,value=1)
        self.assertEqual(self.item()['checks'],['0-0'])
        k.apply(self.db,self.start)
        self.assertEqual(len(k.state(self.db)['cooks']),2)
    def test_ha(self):
        mock=[ [{'domain':'notify','services':{'mobile_app_test':{},'other':{}}}],
            [{'entity_id':'assist_satellite.test','state':'idle','attributes':{'supported_features':1}}]]
        with patch.object(k,'ha',side_effect=lambda path: mock[0 if path=="services" else 1]):
            self.assertEqual(set(k.devices()['items']),{'ha','assist_satellite.test','notify.mobile_app_test'})
        with patch.object(k,'ha') as ha:
            for dest in ['ha','assist_satellite.test','notify.mobile_app_test']:
                k.deliver(dest,'Test','id')
            self.assertEqual(ha.call_count,3)
            with self.assertRaises(ValueError):
                k.deliver('notify.mobile_app_../../x','Test','id')
    def test_discovery(self):
        def partial(path):
            if path=='states':
                raise k.MissingToken()
            return {'notify':{'mobile_app_test':{}}}
        with patch.object(k,'ha',side_effect=partial):
            d=k.devices()
            self.assertIn('notify.mobile_app_test',d['items'])
            self.assertIn('/states',d['errors'][0])
        attempts=[]
        def delayed(path):
            if path=='services':
                attempts.append(path)
                if len(attempts)==1:
                    raise TimeoutError()
                return []
            return [None,{'entity_id':'assist_satellite.a','attributes':{'supported_features':None}},
                    {'entity_id':'assist_satellite.b','state':'idle','attributes':{'supported_features':'1','friendly_name':None}}]
        with patch.object(k,'ha',side_effect=delayed):
            d=k.devices()
            self.assertEqual(len(attempts),2)
            self.assertTrue(d['online'])
            self.assertIn('assist_satellite.b',d['items'])
    def test_voice(self):
        self.create()
        stamp=str(int(time.time()*1000))
        def speak(op):
            return k.voice_command(self.db,stamp+'|'+op+'|A')
        self.assertIn('5,0',speak('salt'))
        self.assertIn('Minuten',speak('extend'))
        self.assertIsNone(speak('extend'))
        self.assertIn('Warten',speak('next'))
        self.assertIn('Warten',speak('repeat'))
        self.assertTrue(k.dashboard(self.db)['attributes']['active'])
if __name__=='__main__':
    unittest.main()
