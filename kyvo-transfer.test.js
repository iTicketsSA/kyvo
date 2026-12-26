const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const T=require('./kyvo-transfer');
const row=(id=1,patch={})=>({id,user_id:'owner',date:'2026-12-01',merchant:'Office shop',category:'Office Supplies',amount:'12.34',receipt_url:'private/receipt',...patch});
const bundle=(rs,range)=>T.buildBundle(rs,'owner',range);
test('exact import contract contains no sensitive fields or tax inference',()=>{
 const out=bundle([row()]);
 assert.deepEqual(out.data,{format:'kyvo-expenses-v1',currency:'ZAR',expenses:[{external_id:'1',date:'2026-12-01',merchant:'Office shop',category:'Office Supplies',amount_cents:1234}]});
 assert.equal(out.total_cents,1234);assert.deepEqual(JSON.parse(out.json),out.data);
});
test('calendar dates and explicit range validated',()=>{
 assert.equal(T.validDate('2024-02-29'),true);
 for(const date of ['2026-02-29','2026-12-32','2026-1-1','2026-11-31','not a date'])assert.throws(()=>bundle([row(1,{date})]));
 assert.throws(()=>bundle([row()],{from:'2026-12-02'}));
 assert.throws(()=>bundle([row()],{from:'2026-12-02',to:'2026-12-01'}));
});
test('currency, ownership, malformed and duplicate rows fail closed',()=>{
 for(const patch of [{user_id:'other'},{id:''},{id:'invalid/id'},{merchant:' '},{merchant:'x'.repeat(161)},{category:'x'.repeat(121)},{currency:'USD'}])assert.throws(()=>bundle([row(1,patch)]));
 assert.throws(()=>bundle([row(),row()]));assert.throws(()=>bundle([]));
});
test('money converted to cents exactly; invalid amounts rejected',()=>{
 for(const value of ['0','-1','1.234','NaN','1e2','1,000',Infinity,null,'1000000000.01'])assert.throws(()=>T.integerCents(value));
 assert.equal(T.integerCents('0.01'),1);assert.equal(T.integerCents(10.1),1010);
 assert.equal(T.integerCents('1000000000.00'),100000000000);
});
test('size and row cap never silently truncate',()=>{
 assert.throws(()=>bundle(Array.from({length:5001},(_,i)=>row(i))));
 assert.throws(()=>bundle(Array.from({length:5000},(_,i)=>row(i,{merchant:'界'.repeat(160),category:'界'.repeat(120)}))),/1.9 MB/);
});
test('CSV escapes formula injection, quotes, commas and line endings',()=>{
 const csv=T.csv([row(1,{merchant:'=HYPERLINK("x")',category:'  +cmd'})]);
 assert.ok(csv.includes('"\'=HYPERLINK(""x"")"'));assert.ok(csv.includes('"\'  +cmd"'));
 assert.ok(csv.includes('"12.34"'));assert.ok(csv.includes('\r\n'));
});
function fake(rows,{pageSize=100,forceOther=false,repeat=false,error=false}={}){
 const calls=[];
 return {calls,from(table){
   const filters={};let cap;
   const query={select(){return this},eq(k,v){filters[k]=v;return this},order(k){assert.equal(k,'id');return this},limit(n){cap=n;return this},gte(k,v){filters.from=v;return this},lte(k,v){filters.to=v;return this},gt(k,v){assert.equal(k,'id');filters.after=v;return this},then(resolve,reject){
     calls.push({table,...filters}); let data=rows.filter(r=>(forceOther||r.user_id===filters.user_id)&&(!filters.from||r.date>=filters.from)&&(!filters.to||r.date<=filters.to)&&(repeat||filters.after==null||r.id>filters.after)).slice(0,Math.min(cap,pageSize));
     return Promise.resolve({data,error:error?{message:'network error'}:null}).then(resolve,reject);
   }};return query;
 }};
}
test('keyset pagination continues through short server pages and filters owner/dates',async()=>{
 const rows=Array.from({length:251},(_,i)=>row(i+1));rows.push(row(252,{user_id:'other'}),row(253,{date:'2026-11-01'}));
 const sb=fake(rows);
 const got=await T.fetchOwnedExpenses(sb,'owner',{from:'2026-12-01',to:'2026-12-01'});
 assert.equal(got.length,251);assert.equal(sb.calls.length,4);assert.ok(sb.calls.every(c=>c.user_id==='owner'&&c.table==='expenses'));
});
test('fetch stops on cap, wrong ownership, cursor repetition or server failure',async()=>{
 await assert.rejects(T.fetchOwnedExpenses(fake([row(1),row(2)]),'owner',{maxRows:1}),/Too many/);
 await assert.rejects(T.fetchOwnedExpenses(fake([row(1,{user_id:'other'})],{forceOther:true}),'owner'),/ownership/);
 await assert.rejects(T.fetchOwnedExpenses(fake([row(1)],{repeat:true}),'owner'),/pagination/);
 await assert.rejects(T.fetchOwnedExpenses(fake([row(1)],{error:true}),'owner'),/network error/);
});
test('HTML inline scripts compile; checkout has no raw card form; helper is loaded',()=>{
 const html=fs.readFileSync(__dirname+'/index.html','utf8');
 for(const m of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g))new vm.Script(m[1]);
 assert.match(html,/src="\.\/kyvo-transfer\.js"/);
 const checkout=html.slice(html.indexOf('function pageCheckout()'),html.indexOf('function initCheckout()'));
 assert.match(checkout,/will not collect card details/);assert.doesNotMatch(checkout,/<form|<input/i);
 assert.match(html,/Nothing has been sent by Kyvo/);
});
