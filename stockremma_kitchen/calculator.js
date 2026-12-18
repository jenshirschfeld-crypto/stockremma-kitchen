'use strict';
let batch=null,calc=null;
const rounded=(x,d=2)=>x==null?'–':x!==0&&Math.abs(x)<10**-d?num(+x.toPrecision(3)):num(+x.toFixed(d));
const qtyText=x=>x==null?'':rounded(x,x>=100?1:x>=1?2:3);
const money=x=>x.toLocaleString('de-DE',{style:'currency',currency:'SEK'});
const grams=x=>rounded(x)+' g';
const option=(k,t,selected=false)=>'<option value="'+esc(k)+'" '+(selected?'selected':'')+'>'+esc(t)+'</option>';
function numeric(id,label,value,step='any'){
 return '<label>'+esc(label)+'<input type="number" step="'+step+'" min="0" inputmode="decimal" id="'+id+'" value="'+esc(value)+'"></label>'
}
function buildCalculator(reset=false){
 const r=cur.r;
 if(!calc){
  const items=KitchenMath.rows(r);
  calc={items,basis:'yield',goal:(reset?r.yield?.amount:amount)??1,count:10,weight:80,hydration:null,water:null}
 }
 page('calc','<div class="calc"><div class="row spread">'+btn('calcCancel','← Zum Rezept','plain')+
 btn('calcReset','Zurücksetzen','plain')+'</div><small>'+esc(r.title)+'</small><h1>Rezeptkalkulator</h1>'+
 '<div class="calcGrid"><section><div class="calcBox"><label>Berechnen nach<select id="basis"></select></label><div id="target"></div>'+
 '<details id="hydr"><summary>Hydration und Teigausbeute</summary><p class="muted">Nur Wasser und Wasser im Anstellgut. Milch, Ei und andere Flüssigkeiten zählen hier nicht als Wasser.</p>'+
 '<div class="twins">'+numeric('hydration','Zielhydration (%)',calc.hydration)+numeric('ta','Ziel-TA',calc.hydration==null?null:100+calc.hydration)+'</div><label>Wasser anpassen in<select id="water"></select></label>'+
 btn('clearHydr','Originalverhältnis','plain')+'</details></div><div id="metrics" aria-live="polite"></div></section>'+
 '<section><details class="config"><summary>Zutaten zuordnen und Preise pflegen</summary><p>Die Vorschläge sind änderbar. „Nur Finish“ zählt zum Einkauf, „Weglassen“ setzt die Menge auf null. „Im Teig“ bestimmt den Gewichtsanteil nach dem Abtropfen. Bei Anstellgut bedeutet 100 % Hydration gleich viel Wasser und Mehl.</p><p>Preise in SEK pro kg. Ein leeres Feld bedeutet unbekannt, 0 bedeutet kostenlos. Ohne Gewichtsangabe kannst du Gramm pro Einheit ergänzen.</p>'+
 '<div id="configs"></div>'+btn('saveCalc','Zuordnung und Preise als Rezeptversion speichern','wide')+'</details>'+
 '<div id="results"></div></section></div><div class="stick">'+btn('applyCalc','Mengen übernehmen →','primary grow')+'<small>Nur für diese Zubereitung. Freitext und Zeiten bleiben unverändert.</small></div></div>');
 calc.items.forEach((x,i)=>{
  const s=x.settings,id=x.key;
  const input=(key,title,val)=>numeric(key+id,title,val);
  $('#configs').insertAdjacentHTML('beforeend',(x.j===0?'<h3>'+esc(x.g)+'</h3>':'')+'<div class="cfg" data-key="'+id+'"><b>'+esc(x.v.name)+'</b> · '+num(x.v.amount)+' '+esc(x.v.unit)+'<div class="twins"><label>Zuordnung<select id="role'+id+'">'+Object.entries(KitchenMath.roles).map(([k,t])=>option(k,t,s.role===k)).join('')+'</select></label>'+input('price','SEK/kg',s.price)+
  '<div class="retain">'+input('retained','Im Teig (%)',s.retained)+'</div><div class="starter">'+input('hydration','ASG-Hydration (%)',s.hydration)+'</div>'+
  (x.standard==null?input('grams','g pro Einheit',s.grams):'')+'</div></div>')
 });
 controls();targetInputs();renderCalc();
 $('.calc').oninput=e=>{
  const id=e.target.id,n=e.target.valueAsNumber,box=e.target.closest('.cfg');
  if(box){
   const key=box.dataset.key,x=calc.items.find(x=>x.key===key),field=id.slice(0,-key.length);
   x.settings[field]=field==='role'?e.target.value:e.target.value===''?null:n;
   if(field==='role'||field==='retained'||field==='grams')controls()
  }else if(id==='basis'){
   calc.basis=e.target.value;
   calc.goal=calc.basis==='yield'?cur.r.yield?.amount||1:calc.basis==='mass'?1000:calc.basis==='meat'?1000:500;
   targetInputs()
  }else if(id==='hydration'||id==='ta'){
   calc.hydration=e.target.value===''?null:n-(id==='ta'?100:0);
   $(id==='ta'?'#hydration':'#ta').value=calc.hydration==null?'':+(calc.hydration+(id==='ta'?0:100)).toFixed(6)
  }else if(id==='water')calc.water=e.target.value;
  else if(['count','weight','goal'].includes(id))calc[id]=n;
  renderCalc()
 }
}
function controls(){
 let names=new Map(),water=[],single='',opts=option('yield',cur.r.yield?'Rezeptmenge · '+cur.r.yield.unit:'Vielfaches des Rezepts')+
 option('mass','Gesamtgewicht · roh')+option('pieces','Stückzahl × Rohgewicht')+option('meat','Fleischgewicht')+
 option('stockFlour','Vorhandenes Mehl · ohne Anstellgut')+option('flour','Gesamtmehl · mit Anstellgut');
 for(const x of calc.items){
  const s=x.settings,box=$('#role'+x.key).closest('.cfg');
  box.querySelector('.starter').hidden=s.role!=='starter';
  box.querySelector('.retain').hidden=['finish','skip'].includes(s.role);
  if(s.role==='skip'||x.v.amount==null)continue;
  const name=KitchenMath.norm(x.v.name);
  names.set(name,(names.get(name)||0)+1);
  if(x.v.scale!=='linear')continue;
  single+=option('row:'+x.key,x.v.name+' · '+x.g);
  if(s.role==='water'&&s.retained===100)water.push(x)
 }
 $('#basis').innerHTML=opts+'<optgroup label="Gleiche Zutaten zusammen">'+[...names].filter(([,n])=>n>1).map(([name])=>option('name:'+name,name+' · alle Gruppen')).join('')+'</optgroup><optgroup label="Einzelne Zutat">'+single+'</optgroup>';
 $('#basis').value=calc.basis;
 if(!$('#basis').value){calc.basis='yield';$('#basis').value='yield';calc.goal=cur.r.yield?.amount||1;targetInputs()}
 $('#water').innerHTML=water.map(x=>option(x.key,x.g+' · '+x.v.name)).join('')||option('','Kein Wasser zugeordnet');
 if(!water.some(x=>x.key===calc.water))calc.water=water[water.length-1]?.key||'';
 $('#water').value=calc.water
}
function targetInputs(){
 const unit=cur.r.yield?.unit||'Rezepte';
 $('#target').innerHTML=calc.basis==='pieces'?'<div class="twins">'+numeric('count','Stückzahl',calc.count,1)+numeric('weight','g je Stück',calc.weight)+'</div>':
 numeric('goal',calc.basis==='yield'?unit:'Zielmenge (g)',calc.goal)
}
function renderCalc(){
 const m=$('#metrics'),out=$('#results');
 calc.result=null;$('[data-a=applyCalc]').disabled=true;
 let z;
 try{z=KitchenMath.calculate(cur.r,calc.items,calc)}
 catch(e){m.innerHTML='<p class="notice">'+esc(e.message)+'</p>';out.innerHTML='';return}
 calc.result=z;$('[data-a=applyCalc]').disabled=false;
 const full=!z.missing.length,metric=(title,value)=>'<div><small>'+esc(title)+'</small><b>'+esc(value)+'</b></div>';
 const pct=n=>rounded(n,2)+' %';
 const flour=z.flour&&full;
 const warnings=[];
 if(flour&&z.lines.some(x=>x.role==='normal'&&/milch|saft|whisky|eiweiß|vollei/.test(KitchenMath.norm(x.v.name))))warnings.push('Hydration und Netto-TA berücksichtigen hier nur Wasser. Milch, Ei, Saft und Alkohol sind im Rohgewicht enthalten.');
 if(calc.basis==='pieces')warnings.push('Das Stückgewicht gilt vor dem Backen oder Garen. Stückzahlen im Rezepttext bleiben auf dem ursprünglichen Stand.');
 if(!full)warnings.push('Gesamtgewicht offen. Fehlende Grammwerte: '+z.missing.map(x=>x.v.name).join(', '));
 if(z.lines.some(x=>x.role==='starter'))warnings.push('Anstellgut nach eingestellter Hydration aufgeteilt. Voreinstellung 100 %.');
 if(z.lines.some(x=>/optional|nach bedarf|höchstmenge/i.test(x.v.note||'')&&x.role!=='skip'))warnings.push('Optionale Zutaten und Reserven sind mit der angezeigten Menge eingerechnet. Bei Bedarf „Weglassen“ wählen.');
 if(z.lines.some(x=>/früchte in|mandeln in|einweich|einlegen/i.test(x.g)))warnings.push('Einweichflüssigkeit ist vor dem Abtropfen gewogen. Den verbleibenden Anteil unter „Im Teig“ anpassen.');
 if(z.lines.some(x=>x.v.scale==='manual'))warnings.push('Manuelle Mengen bleiben unverändert. Bitte prüfen.');
 if(calc.hydration!=null)warnings.push('Angepasstes Wasser: '+z.lines.find(x=>x.key===calc.water).g+'. Die Änderung kann die Teigkonsistenz beeinflussen.');
 if(z.incomplete.length)warnings.push('Kosten unvollständig. Für '+z.incomplete.length+' Position(en) fehlt ein Preis oder Gewicht.');
 m.innerHTML='<div class="facts">'+metric('Rohgewicht ohne Finish',full?grams(z.total):'–')+
 (z.pieces?metric('Stück / Portionen',rounded(z.pieces)):metric('Rezeptfaktor','× '+rounded(z.factor,4)))+
 (z.pieces&&full?metric('Rohgewicht je Stück',grams(z.total/z.pieces)):'')+
 (z.meat?metric('Fleisch',grams(z.meat)):'')+
 (flour?metric('Gesamtmehl',grams(z.flour))+metric('Wasser',grams(z.liquid))+metric('Hydration',pct(z.hydration))+metric('Netto-TA',rounded(100+z.hydration)):'')+
 metric(z.incomplete.length?'Erfasste Teilkosten':'Zutatenkosten',z.incomplete.length&&z.cost===0?'–':money(z.cost))+
 (!z.incomplete.length&&z.pieces?metric('Kosten je Stück',money(z.cost/z.pieces)):'')+
 (!z.incomplete.length&&full&&z.total>0?metric('Kosten je kg roh',money(1000*z.cost/z.total)):'')+'</div>'+
 warnings.map(t=>'<p class="tip">'+esc(t)+'</p>').join('');
 const types=new Map();
 if(flour)for(const x of z.lines.filter(x=>x.flour)){
  const name=KitchenMath.norm(x.v.name),type=/roggen|råg/.test(name)?'Roggen':/weizen|vete/.test(name)?'Weizen':name;
  types.set(type,(types.get(type)||0)+x.flour)
 }
 out.innerHTML='<h2>Deine Mengen</h2>'+(flour?'<p>'+[...types].map(([t,n])=>esc(t)+' '+pct(100*n/z.flour)).join(' · ')+'</p><small>Bäckerprozente je Zutat bezogen auf das Gesamtmehl. Beim Anstellgut steht das volle Gewicht in der Liste.</small>':'')+
 z.lines.map(x=>(x.j===0?'<h3>'+esc(x.g)+'</h3>':'')+'<div class="result"><div>'+esc(x.v.name)+
 (x.role==='finish'?'<small>Nur Finish</small>':x.role==='skip'?'<small>Weggelassen</small>':x.retained!==100?'<small>Im Teig '+grams(x.mass)+'</small>':'')+
 (x.v.scale!=='linear'?'<small>Unverändert</small>':'')+'</div><div><b>'+qtyText(x.qty)+' '+esc(x.v.unit)+'</b>'+
 (flour&&x.mass?'<small>'+pct(100*x.mass/z.flour)+'</small>':'')+
 (x.price!=null&&x.grams&&x.qty!=null?'<small>'+money(x.gross*x.price/1000)+'</small>':'')+'</div></div>').join('')
}
function useCalc(){
 const z=calc.result;if(!z)return;
 const title=calc.basis==='pieces'?num(calc.count)+' Stück à '+grams(calc.weight):cur.r.yield?rounded(z.amount,3)+' '+cur.r.yield.unit.slice(0,60):'Rezept × '+rounded(z.factor,3);
 const label=title+(z.missing.length?'':' · '+grams(z.total)+' roh')+(calc.hydration!=null?' · '+rounded(z.hydration)+' % Hydration':'');
 batch={label,values:z.lines.map(x=>x.qty)};
 amount=z.amount;tab=0;checked.clear();detail(false)
}
async function saveCalc(){
 if(!calc.result)throw Error('Bitte die Eingaben prüfen.');
 if(!confirm('Preise und Zuordnungen als neue Rezeptversion speichern? Die Zielmenge gilt nur für die aktuelle Berechnung.'))return;
 const obj=copy(cur);
 for(const x of calc.items)obj.r.groups[x.i].ingredients[x.j].calc=copy(x.settings);
 obj.r.changes=['Kalkulator · Zuordnung und Preise gespeichert'];
 await persist(obj);message('Zuordnung und Preise gespeichert. Die Grundmengen bleiben unverändert.')
}
