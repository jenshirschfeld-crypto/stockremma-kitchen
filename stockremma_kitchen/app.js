'use strict';
const $=q=>document.querySelector(q), main=$('main'), dialog=$('dialog');
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;').replaceAll('>','&gt;');
const btn=(a,t,c='')=>'<button class="'+c+'" data-a="'+a+'">'+esc(t)+'</button>';
const logo=$('svg').outerHTML, labels={draft:'Entwurf',testing:'Im Test',tested:'Erprobt',favorite:'Hausrezept'};
const num=x=>x==null?'':Number(x.toPrecision(10)).toLocaleString('de-DE',{maximumSignificantDigits:10});
const copy=structuredClone;
let list=[],cur,draft,mode='',filter='',query='',trash=false,tab=0,amount,historyRows,toastId,step=0,lock;
function message(t){clearTimeout(toastId);$('#msg').textContent=t;$('#msg').hidden=false;toastId=setTimeout(()=>$('#msg').hidden=true,5500)}
async function api(url,obj){
 const res=await fetch(url,obj?{method:'POST',headers:{'Content-Type':'application/json','X-Kitchen':'1'},body:JSON.stringify(obj)}:{});
 if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Verbindung prüfen und Home Assistant neu öffnen.');
 const data=await res.json();if(!res.ok)throw Error(data);return data
}
function page(name,html){mode=name;main.innerHTML=html;scrollTo(0,0)}
function photo(p){return p?'<img class="picture" alt="Rezeptfoto" src="'+esc(p.startsWith('data:')?p:'photo/'+p)+'">':'<div class="picture placeholder">'+logo+'</div>'}
async function reload(){list=await api('list')}
function overview(bin=false){
 trash=bin;
 const tags=[...new Set(list.filter(x=>!x.deleted).flatMap(x=>x.r.tags))].sort();
 if(filter&&!tags.includes(filter)&&filter!==true)filter='';
 page('home','<div class="row spread"><h1>'+(bin?'Papierkorb':'Meine Rezepte')+'</h1><input class="search" type="search" placeholder="Rezepte suchen" value="'+esc(query)+'"></div>'+
 (bin?btn('home','← Meine Rezepte'):'<div class="actions">'+btn('new','＋ Neues Rezept','primary')+btn('import','↑ Importieren')+'</div><div class="filters">'+['',true,...tags].map((t,i)=>btn('filter:'+i,i===0?'Alle':i===1?'♡ Favoriten':t,t===filter?'selected':'')).join('')+'</div>')+
 '<section id="cards"></section>');
 $('.search').oninput=e=>{query=e.target.value;cards()};main.tags=tags;cards()
}
function cards(){
 const rows=list.filter(({r,deleted})=>!!deleted===trash&&(trash||!filter||(filter===true?r.status==='favorite':r.tags.includes(filter)))&&JSON.stringify([r.title,r.groups,r.notes,r.tags,r.steps]).toLowerCase().includes(query.trim().toLowerCase()));
 $('#cards').innerHTML=rows.length?'<div class="grid">'+rows.map(({r,photo:p})=>'<article class="card"><button data-a="open:'+r.recipe_id+'">'+photo(p)+'<h2>'+esc(r.title)+'</h2><small>'+esc(r.tags.join(' · ')||labels[r.status])+'</small></button>'+(!trash?btn('fav:'+r.recipe_id,r.status==='favorite'?'♥':'♡','heart'):'')+'</article>').join('')+'</div>':
 '<div class="empty">'+logo+'<h2>'+(trash?'Keine Treffer':list.some(x=>!x.deleted)?'Keine passenden Rezepte':'Dein erstes Rezept')+'</h2>'+(!trash&&!list.some(x=>!x.deleted)?'<p>Importiere eine Rezeptdatei aus ChatGPT oder schreibe dein eigenes Rezept auf.</p>'+btn('import','JSON auswählen','primary'):'')+'</div>'
}
function find(id){return list.find(x=>x.r.recipe_id===id)}
async function persist(obj){
 const id=await api('save',obj);draft=null;await reload();cur=find(id);return cur
}
function ingredients(r){
 const factor=r.yield?amount/r.yield.amount:1;
 return r.groups.map((g,i)=>'<h3>'+esc(g.name)+'</h3>'+g.ingredients.map((v,j)=>'<label class="item"><input type="checkbox" data-check="'+i+'-'+j+'"><span>'+esc(v.name)+(v.note?'<br><small>'+esc(v.note)+'</small>':'')+(v.scale!=='linear'?'<br><small>'+(v.scale==='fixed'?'Unverändert':'Manuell prüfen')+'</small>':'')+'</span><b>'+num(v.amount===null?null:v.amount*(v.scale==='linear'?factor:1))+' '+esc(v.unit)+'</b></label>').join('')).join('')
}
function meta(v){return [v.duration_min?num(v.duration_min)+' Min.':'',v.temperature_c!=null?num(v.temperature_c)+' °C':''].filter(Boolean).join(' · ')}
function steps(r){return r.steps.map((v,i)=>'<h3>Schritt '+(i+1)+'</h3><b>'+meta(v)+'</b><p class="step">'+esc(v.text)+'</p>').join('')}
function detail(reset=true){
 const {r,photo:p,deleted}=cur,y=r.yield;
 if(reset){amount=y?.amount;tab=0}
 page('detail','<div class="row spread">'+btn(deleted?'trash':'back','← Übersicht','plain')+'<div class="row">'+(deleted?btn('restore','Wiederherstellen','primary'):btn('edit','Bearbeiten'))+btn('history','Version '+r.base_revision)+'</div></div><div class="split"><div>'+photo(p)+'</div><section><small>'+esc([labels[r.status],...r.tags].join(' · '))+'</small><h1>'+esc(r.title)+'</h1>'+
 (y?'<div class="scale screen">'+btn('minus','−')+'<input id="amount" aria-label="Zielmenge" type="number" step="any" min="0" value="'+amount+'">'+esc(y.unit)+btn('plus','＋')+'</div><div class="print" id="portion"></div>':'')+
 '<div class="tabs">'+btn('ingredients','Zutaten')+btn('steps','Zubereitung')+'</div><div id="body" class="screen"></div><div class="print" id="paper"></div>'+btn('cook','Koch- & Backmodus starten →','primary wide')+
 [r.notes.join('\n'),r.source?'Quelle · '+r.source:'',r.changes.join('\n')].filter(Boolean).map(t=>'<p class="step">'+esc(t)+'</p>').join('')+'<div class="row">'+btn('export','JSON exportieren')+btn('print','Drucken')+(deleted?'':btn('delete','In den Papierkorb','plain'))+'</div></section></div>');
 if(y)$('#amount').oninput=e=>{if(e.target.valueAsNumber>0){amount=e.target.valueAsNumber;panel()}};
 panel()
}
let checked=new Set();
function panel(){
 const r=cur.r;
 if($('#portion'))$('#portion').textContent=num(amount)+' '+r.yield.unit;
 $('#body').innerHTML=tab?steps(r):ingredients(r);
 $('#paper').innerHTML=ingredients(r)+steps(r);
 document.querySelectorAll('.tabs button').forEach((el,i)=>el.classList.toggle('active',i===tab));
 syncChecks()
}
function syncChecks(){document.querySelectorAll('[data-check]').forEach(x=>x.checked=checked.has(x.dataset.check))}
document.addEventListener('change',e=>{let k=e.target.dataset.check;if(k){e.target.checked?checked.add(k):checked.delete(k);syncChecks()}});
function download(r){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));a.download=r.title.replace(/[^\p{L}\d_-]+/gu,'-')+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function pick(accept){
 return new Promise(resolve=>{let el=document.createElement('input');el.type='file';el.accept=accept;el.onchange=()=>resolve(el.files[0]);el.oncancel=()=>resolve(null);el.click()})
}
async function importFile(){
 let file=await pick('.json,application/json');if(!file)return;
 if(file.size>1000000)throw Error('Maximal 1 MB pro Rezept.');
 let r=JSON.parse(await file.text());await api('check',r);
 const match=find(r.recipe_id);
 if(match&&match.r.base_revision!==r.base_revision)throw Error('Neuere oder abweichende Version vorhanden. Bitte die aktuelle Version exportieren.');
 if(match?.deleted)throw Error('Zuerst aus dem Papierkorb wiederherstellen.');
 if(!match){
   const same=list.some(x=>x.r.title.trim().toLowerCase()===r.title.trim().toLowerCase());
   if((same||r.recipe_id)&&!confirm('Titel bereits vorhanden oder unbekannte ID. Als eigenständiges Rezept anlegen?'))return;
   r.recipe_id=r.base_revision=null
 }
 draft={r,photo:match?.photo??null,deleted:false};editor();message('Import geprüft. Bitte vor dem Speichern kontrollieren.')
}
const ingredient=()=>({name:'',amount:null,unit:null,scale:'linear',note:null});
const group=()=>({name:'Zutaten',ingredients:[ingredient()]});
const instruction=()=>({text:'',duration_min:null,temperature_c:null});
function create(){
 draft={photo:null,deleted:false,r:{format:'stockremma.recipe/1.0',recipe_id:null,base_revision:null,title:'',tags:[],status:'draft',source:null,yield:null,groups:[group()],steps:[instruction()],notes:[],changes:[]}};editor()
}
const field=(p,v,t,type='text')=>'<input aria-label="'+t+'" placeholder="'+t+'" data-path="'+p+'" type="'+type+'" step="any" value="'+esc(v)+'">';
const area=(p,v,t)=>'<label>'+t+'<textarea data-path="'+p+'">'+esc(v)+'</textarea></label>';
const select=(p,v,opts)=>'<select aria-label="'+p+'" data-path="'+p+'">'+Object.entries(opts).map(([k,t])=>'<option value="'+k+'" '+(k===v?'selected':'')+'>'+t+'</option>').join('')+'</select>';
function move(p,i,n){return (i?btn('up:'+p,'↑','plain'):'')+(i<n-1?btn('down:'+p,'↓','plain'):'')+(n>1?btn('remove:'+p,'×','plain'):'')}
function editor(keep=false){
 const r=draft.r,pos=scrollY;
 page('edit','<div class="sheet">'+btn('cancel','← Abbrechen','plain')+'<h1>'+(r.recipe_id?'Rezept bearbeiten':'Neues Rezept')+'</h1><div class="row"><div class="grow">'+photo(draft.photo)+btn('upload','Foto auswählen','plain')+(draft.photo?btn('clear','Entfernen','plain'):'')+'</div><div class="grow"><label>Rezeptname'+field('title',r.title,'Titel')+'</label><label>Status'+select('status',r.status,labels)+'</label></div></div>'+
 '<div class="row"><label class="grow">Menge'+field('yield.amount',r.yield?.amount,'z. B. 2','number')+'</label><label class="grow">Einheit'+field('yield.unit',r.yield?.unit,'Brote')+'</label></div><label>Kategorien, mit Komma trennen'+field('tags',r.tags.join(', '),'Brot, Frühstück')+'</label><h2>Zutaten</h2>'+
 r.groups.map((g,i)=>{
 let path='groups.'+i;
 return '<div class="row grouphead"><div class="grow">'+field(path+'.name',g.name,'Gruppe')+'</div>'+move(path,i,r.groups.length)+'</div>'+g.ingredients.map((v,j)=>{
 let p=path+'.ingredients.'+j;
 return '<div class="ingredient">'+field(p+'.name',v.name,'Zutat')+field(p+'.amount',v.amount,'Menge','number')+field(p+'.unit',v.unit,'Einheit')+'<div class="row">'+select(p+'.scale',v.scale,{linear:'Mitrechnen',fixed:'Fest',manual:'Manuell'})+'<div class="grow">'+field(p+'.note',v.note,'Hinweis')+'</div>'+move(p,j,g.ingredients.length)+'</div></div>'
 }).join('')+btn('add:'+path+'.ingredients','＋ Zutat','plain')
 }).join('')+btn('add:groups','＋ Gruppe','wide')+'<h2>Zubereitung</h2>'+
 r.steps.map((v,i)=>{const p='steps.'+i;return area(p+'.text',v.text,'Schritt '+(i+1))+'<div class="row"><label class="grow">Minuten'+field(p+'.duration_min',v.duration_min,'Optional','number')+'</label><label class="grow">Temperatur °C'+field(p+'.temperature_c',v.temperature_c,'Optional','number')+'</label>'+move(p,i,r.steps.length)+'</div>'}).join('')+
 btn('add:steps','＋ Schritt','wide')+area('notes',r.notes.join('\n'),'Erfahrungen')+'<label>Quelle'+field('source',r.source,'Optional')+'</label>'+area('changes',r.changes.join('\n'),'Änderungsnotiz')+'<div class="row stick">'+btn('save',r.recipe_id?'Als neue Version speichern':'Rezept speichern','primary grow')+btn('draft','JSON')+'</div></div>');
 if(keep)scrollTo(0,pos)
}
const at=(path)=>path.reduce((o,k)=>o[k],draft.r);
main.addEventListener('input',e=>{
 const el=e.target;if(!el.dataset.path)return;
 let parts=el.dataset.path.split('.'),key=parts.pop(),v=el.value;
 if(parts[0]==='yield')draft.r.yield??={amount:null,unit:null};
 if(['tags','notes','changes'].includes(key))v=v.split(key==='tags'?',':'\n').map(s=>s.trim()).filter(Boolean);
 else if(el.type==='number')v=v===''?null:Number(v);
 else if(['source','note','unit'].includes(key)&&!v.trim())v=null;
 at(parts)[key]=v;
 if(draft.r.yield&&!draft.r.yield.unit&&draft.r.yield.amount===null)draft.r.yield=null
});
function rearrange(a,path){
 let parts=path.split('.'),k=parts.pop();
 if(a==='add')at([...parts,k]).push(k==='groups'?group():k==='steps'?instruction():ingredient());
 else{
 const arr=at(parts),j=Number(k)+(a==='up'?-1:1);
 if(a==='remove'){if(!confirm('Eintrag entfernen?'))return;arr.splice(k,1)}
 else [arr[k],arr[j]]=[arr[j],arr[k]]
 }
 editor(true)
}
async function upload(){
 let file=await pick('image/jpeg,image/png,image/webp');if(!file)return;
 if(file.size>20000000)throw Error('Bild zu groß (maximal 20 MB).');
 const img=await createImageBitmap(file),c=document.createElement('canvas'),s=Math.min(1,1400/Math.max(img.width,img.height));
 c.width=img.width*s;c.height=img.height*s;c.getContext('2d').drawImage(img,0,0,c.width,c.height);img.close();
 draft.photo=c.toDataURL('image/jpeg',.84);editor(true)
}
async function historyView(){
 historyRows=await api('history/'+cur.r.recipe_id);
 dialog.innerHTML=btn('close','Schließen','plain')+'<h2>Versionsverlauf</h2>'+historyRows.map(({r,date,deleted},i)=>'<details><summary>V'+r.base_revision+' · '+esc(date)+' UTC '+(deleted?' · Papierkorb':'')+'</summary><h3>'+esc(r.title)+'</h3>'+esc(r.changes.join(' '))+btn('old:'+i,'JSON','plain')+(i?btn('revert:'+i,'Als neuen Stand übernehmen'):'')+'</details>').join('');
 dialog.showModal()
}
let end=0,remaining=0;
function tick(){
 if(mode!=='cook'||!$('.clock'))return;
 if(end){remaining=Math.max(0,Math.ceil((end-Date.now())/1000));if(!remaining){end=0;message('Zeit abgelaufen');$('#timerBtn').textContent='Erneut starten'}}
 $('.clock').textContent=String(Math.floor(remaining/60)).padStart(2,'0')+':'+String(remaining%60).padStart(2,'0')
}
setInterval(tick,250);
async function awake(){try{lock=await navigator.wakeLock.request('screen')}catch{}}
document.addEventListener('visibilitychange',()=>{if(mode==='cook'&&!document.hidden)awake()});
function cook(i){
 step=i;const r=cur.r,v=r.steps[i];end=0;remaining=Math.round(v.duration_min*60);
 page('cook','<div class="sheet"><div class="row spread"><h2>Koch- & Backmodus</h2>'+btn('exit','Schließen','plain')+'</div><small>'+esc(r.title)+'</small><progress value="'+(i+1)+'" max="'+r.steps.length+'"></progress><h2>Schritt '+(i+1)+' von '+r.steps.length+'</h2><b>'+meta(v)+'</b><p class="step">'+esc(v.text)+'</p>'+
 (remaining?'<div class="timer"><span class="clock"></span><button id="timerBtn" data-a="timer" class="primary">▷ Timer starten</button>'+btn('reset','Zurücksetzen','plain')+'</div>':'')+'<details><summary>Zutaten anzeigen'+(r.yield?' · '+num(amount)+' '+esc(r.yield.unit):'')+'</summary>'+ingredients(r)+'</details><div class="row spread">'+(i?btn('prev','← Zurück'):'')+btn('next',i===r.steps.length-1?'Fertig':'Weiter →','primary grow')+'</div></div>');
 tick();syncChecks()
}
function leave(){return mode!=='edit'||confirm('Ungespeicherten Entwurf verwerfen?')}
async function action(a,k){
 if(mode==='cook'&&['home','trash','next','prev','exit'].includes(a)){
 if(end&&!confirm('Laufenden Timer beenden?'))return;end=0;
 if(!['next','prev'].includes(a)||a==='next'&&step===cur.r.steps.length-1)lock?.release()
 }
 switch(a){
 case 'home':case 'trash':case 'back':
 if(!leave())return;draft=null;if(a!=='back'){filter=query=''}await reload();overview(a==='trash');break;
 case 'filter':filter=['',true,...main.tags][k];overview();break;
 case 'open':cur=find(k);checked.clear();detail();break;
 case 'new':create();break;
 case 'edit':draft=copy(cur);draft.r.changes=[];editor();break;
 case 'cancel':if(leave()){draft=null;overview()}break;
 case 'import':await importFile();break;
 case 'export':download(cur.r);break;
 case 'draft':await api('check',draft.r);download(draft.r);break;
 case 'print':window.print();break;
 case 'ingredients':case 'steps':tab=+(a==='steps');panel();break;
 case 'plus':case 'minus':if(a==='plus'||amount>1)amount=Number((amount+(a==='plus'?1:-1)).toPrecision(12));$('#amount').value=amount;panel();break;
 case 'add':case 'up':case 'down':case 'remove':rearrange(a,k);break;
 case 'upload':await upload();break;
 case 'clear':draft.photo=null;editor(true);break;
 case 'save':await persist(draft);checked.clear();filter=query='';detail();message('Rezept gespeichert');break;
 case 'fav':{
 const obj=copy(find(k));obj.r.status=obj.r.status==='favorite'?((await api('history/'+k)).find(x=>x.r.status!=='favorite')?.r.status??'draft'):'favorite';obj.r.changes=['Favoritenstatus geändert'];await persist(obj);cards();break}
 case 'delete':case 'restore':
 if(a==='delete'&&!confirm('Rezept in den Papierkorb legen?'))return;
 await persist({...cur,deleted:a==='delete'});overview();break;
 case 'history':await historyView();break;
 case 'close':dialog.close();break;
 case 'old':download(historyRows[k].r);break;
 case 'revert':{
 const obj=copy(historyRows[k]);obj.r.base_revision=cur.r.base_revision;obj.r.changes=['Wiederhergestellt aus Version '+historyRows[k].r.base_revision];obj.deleted=false;dialog.close();draft=obj;editor();break}
 case 'cook':awake();cook(0);break;
 case 'prev':cook(step-1);break;
 case 'next':if(step+1<cur.r.steps.length){cook(step+1);break}
 case 'exit':detail(false);break;
 case 'reset':end=0;remaining=Math.round(cur.r.steps[step].duration_min*60);$('#timerBtn').textContent='Timer starten';tick();break;
 case 'timer':if(end){tick();end=0;$('#timerBtn').textContent='Fortsetzen'}else{remaining||=Math.round(cur.r.steps[step].duration_min*60);end=Date.now()+remaining*1000;$('#timerBtn').textContent='Pause'}break
 }
}
let busy=false;
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-a]');if(!b||busy)return;
 busy=true;try{await action(...b.dataset.a.split(':'))}catch(err){message(err.message)}finally{busy=false}
});
window.addEventListener('beforeunload',e=>{if(mode==='edit'){e.preventDefault();e.returnValue=true}});
reload().then(()=>overview()).catch(e=>main.textContent=e.message);

