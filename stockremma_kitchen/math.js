'use strict';
// Preserve base units and floating point precision until rendering.
const KitchenMath=(()=>{
 const roles={normal:'Zutat',flour:'Mehl',water:'Wasser',starter:'Anstellgut',meat:'Fleisch',finish:'Nur Finish',skip:'Weglassen'};
 const norm=s=>(s||'').trim().toLowerCase();
 const sum=(rows,fn)=>rows.reduce((n,x)=>n+fn(x),0);
 const requireValue=(ok,msg)=>{if(!ok)throw Error(msg)};
 function infer(group,item){
  const n=norm(item.name),g=norm(group);
  if(/glanzstreiche|stärkestreiche|oberfläche|zuckerhülle|dekoration|^finish|^glasur|zum bestreichen/.test(g))return 'finish';
  if(/anstellgut|^asg$/.test(n))return 'starter';
  if(/weizenmehl|roggenmehl|dinkelmehl|vetemjöl|rågmjöl|^mehl\b|^mehl$|weizenvollkornmehl|roggenvollkornmehl/.test(n))return 'flour';
  if(/^(reserve|schütt|eis)?wasser\b/.test(n))return 'water';
  if(/fleisch|schweinehack|rinderhack|schweinebauch|schweineschulter|rückenspeck|sidfläsk|^hack$/.test(n)||g==='fleisch')return 'meat';
  return 'normal'
 }
 function rows(r){
  return r.groups.flatMap((g,i)=>g.ingredients.map((v,j)=>{
   const standard=({g:1,kg:1000,mg:.001,gramm:1})[norm(v.unit)];
   const def={role:infer(g.name,v),retained:100,hydration:100,price:null,grams:typeof standard==='number'?standard:null};
   return {g:g.name,i,j,v,key:i+'-'+j,settings:{...def,...v.calc},standard:def.grams}
  }))
 }
 function calculate(r,items,opts){
  const {basis,count,goal,weight,water,hydration}=opts;
  const adjusted=hydration!=null;
  const multi=items.map(x=>({...x,...x.settings}));
  const chosen=multi.find(x=>x.key===water);
  const known=x=>x.grams>0&&x.v.amount!=null;
  const included=x=>!['finish','skip'].includes(x.role);
  const missing=multi.filter(x=>included(x)&&!known(x));
  const requireMass=()=>requireValue(!missing.length,'Gewicht fehlt für '+missing.map(x=>x.v.name).join(', ')+'. Gramm je Einheit eintragen oder Zuordnung prüfen.');
  for(const x of multi){
   requireValue(Number.isFinite(x.retained)&&x.retained>=0&&x.retained<=100,'Anteil im Teig muss zwischen 0 und 100 % liegen.');
   requireValue(x.price===null||Number.isFinite(x.price)&&x.price>=0,'Preis prüfen.');
   requireValue(x.grams===null||Number.isFinite(x.grams)&&x.grams>0,'Gramm je Einheit müssen positiv sein.');
   requireValue(Number.isFinite(x.hydration)&&x.hydration>=0&&x.hydration<=1000,'Hydration des Anstellguts prüfen.');
  }
  if(adjusted){
   requireMass();
   requireValue(chosen?.role==='water'&&chosen.v.scale==='linear'&&chosen.retained===100,'Ein vollständig enthaltenes, skalierbares Wasser wählen.');
   requireValue(Number.isFinite(hydration)&&hydration>0,'Zielhydration prüfen.');
  }
  // For a scale f all quantities are affine: fixed ingredients form the intercept.
  function evaluate(f){
   const lines=multi.map(x=>{
    const qty=x.role==='skip'?0:x.v.amount===null?null:x.v.amount*(x.v.scale==='linear'?f:1);
    const gross=qty!=null&&x.grams?qty*x.grams:0;
    const mass=included(x)?gross*x.retained/100:0;
    const flour=x.role==='flour'?mass:x.role==='starter'?mass/(1+x.hydration/100):0;
    const waterMass=x.role==='water'?mass:x.role==='starter'?mass-flour:0;
    return {...x,qty,gross,mass,flour,waterMass}
   });
   const flour=sum(lines,x=>x.flour);
   let liquid=sum(lines,x=>x.waterMass);
   if(adjusted){
    const x=lines.find(x=>x.key===water);
    x.gross=x.mass=x.waterMass=x.mass+flour*hydration/100-liquid;
    x.qty=x.mass/x.grams;
    liquid=flour*hydration/100
   }
   return {lines,flour,liquid,total:sum(lines,x=>x.mass),meat:sum(lines,x=>x.role==='meat'?x.gross:0)}
  }
  const metric=z=>{
   if(basis==='pieces'||basis==='mass')return z.total;
   if(basis==='meat'||basis==='flour')return z[basis];
   if(basis==='stockFlour')return sum(z.lines,x=>x.role==='flour'?x.gross:0);
   if(basis.startsWith('row:'))return z.lines.find(x=>x.key===basis.slice(4))?.gross;
   if(basis.startsWith('name:'))return sum(z.lines,x=>norm(x.v.name)===basis.slice(5)?x.gross:0);
   throw Error('Berechnungsart wählen.')
  };
  if(basis==='mass'||basis==='pieces'||basis==='flour')requireMass();
  const needed=multi.filter(x=>x.role!=='skip'&&(
    (basis==='stockFlour'&&x.role==='flour')||(basis==='meat'&&x.role==='meat')||
    (basis.startsWith('name:')&&norm(x.v.name)===basis.slice(5))||basis==='row:'+x.key));
  requireValue(needed.every(known),'Bitte für die gewählte Zutat die Menge und Gramm je Einheit prüfen.');
  if(basis==='pieces')requireValue(Number.isInteger(count)&&count>0&&weight>0,'Ganze Stückzahl und positives Stückgewicht angeben.');
  const target=basis==='pieces'?count*weight:goal;
  requireValue(Number.isFinite(target)&&target>0,'Bitte eine positive Zielmenge angeben.');
  let factor;
  if(basis==='yield')factor=target/(r.yield?.amount||1);
  else{
   const fixed=metric(evaluate(0)),variable=metric(evaluate(1))-fixed;
   requireValue(variable>0,'Keine passende skalierbare Menge. Zuordnung, Einheit und Auswahl prüfen.');
   factor=(target-fixed)/variable
  }
  const amount=(r.yield?.amount||1)*factor;
  requireValue(Number.isFinite(factor)&&factor>0&&amount<=1e7,'Zielmenge zu groß oder kleiner als die feste Menge.');
  const z=evaluate(factor);
  if(adjusted)requireValue(z.flour>0&&z.lines.find(x=>x.key===water).qty>=0,'Das gewählte Wasser reicht für diese Änderung nicht aus. Andere Wasserposition wählen.');
  requireValue(z.lines.every(x=>Number.isFinite(x.gross)&&Number.isFinite(x.qty??0)),'Mengen zu groß.');
  const incomplete=z.lines.filter(x=>x.role!=='skip'&&(!known(x)||x.price==null));
  const cost=sum(z.lines,x=>x.gross*(x.price||0)/1000);
  const pieces=basis==='pieces'?count:r.yield&&/stück|brote?|semmel|brötchen|portion|laib|gläser|personen|würste/i.test(r.yield.unit)?amount:null;
  return {...z,amount,factor,missing,incomplete,cost,pieces,hydration:z.flour?100*z.liquid/z.flour:null}
 }
 return {rows,calculate,roles,norm,sum}
})();
if(typeof module!=='undefined')module.exports=KitchenMath;
