'use strict';
let sessions=[],active=null,offset=0,serial=0,modal='',pending=Promise.resolve(),prefs={},offline=false;
try{prefs=JSON.parse(localStorage.getItem('kitchenDefaults')||'{}')}catch{}
function report(text){
 if(dialog.open){let e=$('#dialogError');if(!e){e=document.createElement('p');dialog.prepend(e);e.id='dialogError'}e.textContent=text;dialog.scrollTop=0}
 else message(text)
}
function popup(kind,title,html){
 modal=kind;dialog.innerHTML='<div class="row spread"><h2>'+esc(title)+'</h2>'+btn('close','Schließen','plain')+'</div>'+html;
 if(!dialog.open)dialog.showModal()
}
const current=()=>sessions.find(c=>c.id===active);
const nowSec=()=>Date.now()/1000+offset;
function duration(x){
 const n=Math.max(0,Math.ceil(x)),part=i=>String(i).padStart(2,'0');
 return (n>=3600?part(Math.floor(n/3600))+':':'')+part(Math.floor(n/60)%60)+':'+part(n%60)
}
function clock(t){
 return '<b class="readout" data-due="'+(t.status==='running'?t.due:0)+'">'+(t.status==='paused'?'Pause · '+duration(t.left):t.status==='done'?'Fertig':duration(t.due-nowSec()))+'</b>'
}
function clocks(){document.querySelectorAll('[data-due]').forEach(e=>{if(+e.dataset.due)e.textContent=duration(+e.dataset.due-nowSec())})}
setInterval(clocks,500);
function renderActive(){
 const el=$('#activeList');
 if(!el||trash)return;
 el.innerHTML=sessions.length?'<h2>Aktive Zubereitungen</h2><div class="ongoing">'+sessions.map(c=>
 '<article><div class="row spread"><strong class="owner">'+esc(c.owner)+'</strong><small>Schritt '+(c.step+1)+' von '+c.r.steps.length+'</small></div><h3>'+esc(c.r.title)+'</h3><small>'+esc(c.r.steps[c.step].text.slice(0,90))+'…</small>'+
 c.timers.map(t=>'<div class="row spread timeLine"><span>'+esc(t.name)+'</span>'+clock(t)+'</div>').join('')+btn('resumeCook:'+c.id,'Fortsetzen →','primary wide')+'</article>').join('')+'</div>':''
}
function timerRows(c){
 return c.timers.map(t=>{
 let id=':'+t.id;
 return '<div class="running"><div class="row spread"><strong>'+esc(t.name)+'</strong>'+clock(t)+'</div><small>Schritt '+(t.step+1)+' · '+(t.index+1)+'/'+t.phases.length+(t.status==='done'?'':' · Danach: '+esc(t.phases[t.index].label))+'</small>'+
 (t.alarm?'<p class="notice">'+esc(t.alarm)+'</p>':'')+'<div class="row">'+(t.alarm?btn('ack'+id,'Quittieren','primary'):'')+
 (t.status==='running'?btn('pause'+id,'Pause'):t.status==='paused'?btn('resume'+id,'Fortsetzen'):'')+
 btn('extend'+id,'+ 5 Min.')+btn('remove'+id,'Entfernen','plain')+'</div></div>'
 }).join('')
}
function showTimers(){
 popup('timers','Küchentimer',sessions.filter(c=>c.timers.length).map(c=>'<h3>'+esc(c.owner)+' · '+esc(c.r.title)+'</h3>'+timerRows(c)).join('')||'<p>Keine Timer aktiv.</p>')
}
function indicators(errors=[]){
 let timers=sessions.flatMap(c=>c.timers);
 $('#timers').textContent='◷ Timer · '+timers.length;
 let warnings=sessions.flatMap(c=>c.timers.filter(t=>t.alarm).map(t=>esc(c.owner+' · '+t.name+' · '+t.alarm)));
 if(errors.length)warnings.push('HA-Zustellung fehlgeschlagen: '+esc([...new Set(errors.map(e=>e.target))].join(', '))+(errors.some(e=>e.attempts>=6)?' · Geräte prüfen und Test senden.':' · Neuer Versuch folgt.'));
 if(offline)warnings.push('Verbindung unterbrochen. Änderungen prüfen.');
 $('#alerts').innerHTML=warnings.length?'<div class="notice">'+warnings.join('<br>')+' '+btn('timers','Anzeigen','plain')+'</div>':''
}
function accept(data){
 offset=data.now-Date.now()/1000;offline=false;
 const old=current(),changed=JSON.stringify(sessions)!==JSON.stringify(data.cooks);
 sessions=data.cooks;indicators(data.errors);
 if(!changed)return;
 renderActive();
 if(dialog.open&&modal==='timers'){const y=dialog.scrollTop;showTimers();dialog.scrollTop=y};
 if(mode!=='cook')return;
 const c=current();
 if(!c){dialog.close();active=null;lock?.release();overview();message('Zubereitung beendet.');return}
 if(old?.step!==c.step||old?.owner!==c.owner||JSON.stringify(old?.targets)!==JSON.stringify(c.targets))showCook();
 else{
 checked=new Set(c.checks);syncChecks();
 if(JSON.stringify(old.timers)!==JSON.stringify(c.timers))$('#liveTimers').innerHTML=timerRows(c)
 }
}
async function refreshSessions(){
 const n=++serial;
 try{const data=await api('sessions');if(n===serial)accept(data)}
 catch(e){if(n===serial){offline=true;indicators()}}
}
function change(data){
 const job=pending.then(async()=>{
 ++serial;
 try{const out=await api('cook',data);++serial;accept(out);return out.key}
 catch(e){await refreshSessions();if(current()){checked=new Set(current().checks);syncChecks()}throw e}
 });
 pending=job.catch(()=>{});return job
}
async function poll(){if(!document.hidden&&!busy)await refreshSessions();setTimeout(poll,2500)}
setTimeout(poll,2500);document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSessions()});
document.addEventListener('change',e=>{
 if(mode==='cook'&&e.target.dataset.check)change({op:'check',id:active,key:e.target.dataset.check,value:e.target.checked}).catch(e=>report(e.message))
});
function showCook(){
 const c=current(),r=c.r,i=c.step,v=r.steps[i];cur={r,photo:c.photo};batch=c.batch||null;calc=null;amount=c.amount;checked=new Set(c.checks);
 page('cook','<div class="sheet"><div class="row spread"><strong class="owner">'+esc(c.owner)+'</strong>'+btn('settings','Übergabe & Geräte','plain')+btn('back','Zur Übersicht')+'</div>'+
 '<h2>'+esc(r.title)+'</h2><small>Version '+r.base_revision+' · Schritt '+(i+1)+' von '+r.steps.length+'</small><progress value="'+(i+1)+'" max="'+r.steps.length+'"></progress><b>'+meta(v)+'</b><p class="step">'+esc(v.text)+'</p>'+
 '<details><summary>Zutaten'+(batch?' · '+esc(batch.label):r.yield?' · '+num(amount)+' '+esc(r.yield.unit):'')+'</summary>'+ingredients(r)+'</details>'+
 '<div class="row">'+btn('timerForm','＋ Timer'+(v.duration_min?' · '+num(v.duration_min)+' Min.':''),'grow')+btn('settings',c.targets.length?c.targets.length+' HA-Ziel(e)':'Nur in der App','plain')+'</div><div id="liveTimers">'+timerRows(c)+'</div>'+
 '<div class="row stick">'+(i?btn('prev','← Zurück'):'')+(i+1<r.steps.length?btn('next','Weiter →','primary grow'):btn('finish','Fertig','primary grow'))+'</div>'+btn('finish','Zubereitung beenden','plain')+'</div>');
 syncChecks()
}
function openCook(id){active=id;if(!current())throw Error('Zubereitung nicht mehr aktiv.');awake();showCook()}
let beforeSettings;
async function setup(c){
 const defaults=c||prefs,pre=defaults.targets||[];
 beforeSettings=c?[c.owner,c.targets]:null;
 popup('setup',c?'Übergabe & Geräte':'Zubereitung starten','<label>Wer kocht?<input id="owner" maxlength="40" placeholder="Name" value="'+esc(defaults.owner)+'"></label><p>Alle mit App-Zugriff können fortsetzen. Der Name erscheint in der Übersicht.</p><div id="devices">Geräte werden gesucht …</div><div class="row">'+btn(c?'saveSettings':'begin',c?'Übernehmen':'Starten','primary grow')+(c?btn('test','Test senden'):'')+'</div>');
 await discoverDevices(pre)
}
async function discoverDevices(pre){
 const box=$('#devices');
 box.innerHTML='Geräte werden automatisch gesucht …';
 let d;
 try{d=await api('devices')}catch{d={items:{ha:'Home Assistant · Mitteilungen'},errors:['Verbindung zur Küchen-App unterbrochen.']}}
 if(!dialog.open||box!==$('#devices'))return;
 const ids=[...new Set([...Object.keys(d.items),...pre])];
 const hint=d.errors?.length?d.errors.join(' · '):Object.keys(d.items).length===1?'HA erreichbar. Keine Handy-Dienste oder verfügbaren Assist-Satelliten mit Ansagefunktion gefunden.':'Ohne Auswahl nur in der App.';
 box.innerHTML='<b>Zusätzlich benachrichtigen</b>'+ids.map(k=>'<label class="item"><input type="checkbox" name="target" value="'+esc(k)+'" '+(pre.includes(k)?'checked':'')+'>'+esc(d.items[k]||k+' (nicht gefunden)')+'</label>').join('')+'<p><small>'+esc(hint)+'</small></p>'+btn('rescan','Erneut suchen','plain')
}
function selected(){return [...dialog.querySelectorAll('[name=target]:checked')].map(e=>e.value)}
function timerForm(){
 let c=current(),v=c.r.steps[c.step];
 const match=v.duration_min?null:v.text.match(/(\d+)\s*[–-]\s*(\d+)\s*(Minuten|Min\.|Stunden|Std\.)/i);
 const factor=match&&/^S/i.test(match[3])?60:1;
 const dur=v.duration_min||(match?Number(match[1])*factor:10);
 const upper=match?Number(match[2])*factor:dur*2;
 popup('create','Timer hinzufügen','<label>Name<input id="timerName" maxlength="80" value="'+esc(v.text.split(/[.!?]/)[0].slice(0,55))+'"></label><label>Art<select id="kind"><option value="simple">Countdown / Langzeit</option><option value="window">Zeitfenster</option><option value="interval">Intervall</option><option value="target">Zielzeit</option><option value="chain">Timerkette</option></select></label><div id="fields"></div><p>Der Timer läuft auch beim Schrittwechsel weiter.</p>'+btn('startTimer','Timer starten','primary wide'));
 function fields(){
 const kind=$('#kind').value,number=(id,label,x)=>'<label>'+label+'<input type="number" step="any" id="'+id+'" value="'+x+'"></label>';
 $('#fields').innerHTML=kind==='target'?'<label>Lokale Zielzeit<input type="datetime-local" id="when"></label>':kind==='chain'?'<label>Je Zeile Minuten und Meldung am Ende, getrennt durch |<textarea id="chain">10 | Auf 220 °C reduzieren\n15 | Auf 200 °C reduzieren\n30 | Kerntemperatur prüfen</textarea></label><small>Beispiel für Mischbrot. Abschnitte starten automatisch.</small>':
 number('minutes',kind==='window'?'Frühestens nach (Minuten)':kind==='interval'?'Alle (Minuten)':'Minuten',dur)+(kind==='window'?number('maximum','Spätestens nach (Minuten)',upper):kind==='interval'?number('cycles','Anzahl Erinnerungen',3):'')
 }
 if(match)$('#kind').value='window';
 $('#kind').onchange=fields;fields()
}
function phases(){
 const kind=$('#kind').value,minutes=Number($('#minutes')?.value),p=(m,label)=>({seconds:Math.round(m*60),label});
 if(kind==='chain')return $('#chain').value.trim().split('\n').map(line=>{const [m,label]=line.split('|');return p(Number(m.replace(',','.')),label?.trim()||'')});
 if(kind==='target')return [{seconds:Math.round(new Date($('#when').value).getTime()/1000-nowSec()),label:'Zielzeit erreicht'}];
 if(kind==='window')return [p(minutes,'Mindestzeit erreicht. Bitte prüfen.'),p(Number($('#maximum').value)-minutes,'Zeitfenster beendet.')];
 if(kind==='interval'){const n=Number($('#cycles').value);if(!Number.isInteger(n)||n<1||n>100)throw Error('1 bis 100 Erinnerungen wählen.');return Array.from({length:n},(_,i)=>p(minutes,'Erinnerung '+(i+1)+' von '+n))}
 return [p(minutes,'Zeit abgelaufen.')]
}
async function kitchenAction(a,k){
 const c=current(),id=active;
 switch(a){
 case 'cook':return setup(null);
 case 'settings':return setup(c);
 case 'rescan':return discoverDevices(selected());
 case 'test':if(!selected().length)throw Error('Wähle mindestens ein Gerät.');await change({id,op:'test',targets:selected()});return report('Test eingereiht. Bitte am Gerät prüfen.');
 case 'begin':case 'saveSettings':{
 if(!$('#devices b'))throw Error('Gerätesuche läuft noch.');
 const options={owner:$('#owner').value.trim(),targets:selected()};
 let key=await change(a==='begin'?{op:'start',...options,checks:[...checked],recipe:cur.r.recipe_id,rev:cur.r.base_revision,amount,batch}:{id,op:'settings',before:beforeSettings,...options});
 prefs=options;try{localStorage.setItem('kitchenDefaults',JSON.stringify(prefs))}catch{}
 dialog.close();openCook(key);break}
 case 'resumeCook':return openCook(k);
 case 'next':case 'prev':return change({id,op:'step',before:c.step,value:c.step+(a==='next'?1:-1)});
 case 'finish':
 if(c.timers.length)throw Error('Zuerst Timer quittieren oder entfernen. Über „Zur Übersicht“ bleibt alles aktiv.');
 if(confirm('Zubereitung abschließen? Der Fortschritt wird entfernt.'))await change({id,op:'finish',before:c.step});break;
 case 'timers':return showTimers();
 case 'timerForm':timerForm();dialog.dataset.step=c.step;break;
 case 'startTimer':await change({id,op:'timer',before:+dialog.dataset.step,name:$('#timerName').value,phases:phases()});dialog.close();break;
 case 'pause':case 'resume':case 'extend':case 'ack':case 'remove':{
 const parent=sessions.find(x=>x.timers.some(t=>t.id===k)),t=parent?.timers.find(t=>t.id===k);
 if(!t||a==='remove'&&!confirm('Diesen Timer entfernen?'))return;
 await change({id:parent.id,op:a,timer:k,version:t.version,extra:300});break}
 }
}
