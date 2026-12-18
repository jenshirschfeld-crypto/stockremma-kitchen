'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const M=require('../stockremma_kitchen/math.js');
const near=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,x+' != '+y);
function fixture(){
 const groups=[['Vorteig',['Roggenanstellgut',20],['Roggenmehl',90],['Wasser',90]],
  ['Hauptteig',['Weizenmehl',400],['Wasser',200],['Salz',10]],
  ['Glanzstreiche',['Wasser',20]]];
 const r={yield:{amount:10,unit:'Stück'},groups:groups.map(([name,...lines])=>({name,ingredients:lines.map(([name,amount])=>({name,amount,unit:'g',scale:'linear'}))}))};
 const a=M.rows(r);
 return {a,run:o=>M.calculate(r,a,{basis:'yield',goal:10,...o})}
}
test('Anstellgut, Mehlvorrat und Finish',()=>{
 const {run}=fixture(),z=run();
 near(z.flour,500);near(z.liquid,300);near(z.total,810);near(z.hydration,60);
 near(run({basis:'stockFlour',goal:980}).factor,2);
 near(run({basis:'flour',goal:1000}).factor,2);
 near(run({basis:'name:wasser',goal:620}).factor,2);
 near(run({basis:'row:0-2',goal:180}).factor,2)
});
test('Stückgewicht und Hydration gleichzeitig, konstante Zutat',()=>{
 const {a,run}=fixture();a[5].v.scale='fixed';
 let z=run({basis:'pieces',count:24,weight:85,hydration:65,water:'1-1'});
 near(z.total,2040);near(z.hydration,65);near(z.lines[5].mass,10);
 assert.throws(()=>run({basis:'mass',goal:5}));
 assert.throws(()=>run({hydration:10,water:'1-1'}));
});
test('Fleisch, anteilige Flüssigkeit und Kosten einschließlich Finish',()=>{
 const {a,run}=fixture();a[3].settings.role='meat';a[4].settings.retained=50;
 a[5].settings.role='skip';a.forEach(x=>x.settings.price=50);
 let z=run({basis:'meat',goal:800});
 near(z.meat,800);near(z.total,1400);near(z.cost,82);near(z.cost/z.pieces,4.1);
 a[6].settings.price=null;assert.equal(run().incomplete.length,1)
});
test('Fehlende Grammwerte, umrechenbare Einheiten und manuelle Mengen',()=>{
 const {a,run}=fixture();a[5].settings.grams=null;
 assert.throws(()=>run({basis:'mass',goal:2000}));
 assert.equal(run().missing.length,1);
 a[5].settings.grams=1;a[5].v.scale='manual';
 near(run({basis:'mass',goal:1610}).factor,2);
 a[5].v.amount=null;assert.throws(()=>run({basis:'mass',goal:1600}));
 a[5].settings.role='skip';near(run({basis:'mass',goal:1600}).factor,2)
});
