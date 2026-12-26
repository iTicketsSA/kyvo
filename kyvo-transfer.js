/* Kyvo -> Smart Books v1 expense transfer. No credentials, receipt URLs, user IDs
   or tax inference in the handoff. Authorization at the backend/RLS is required
   in addition to filtering by the current signed-in owner here. */
(function(root,factory){
  const api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.KyvoTransfer=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  const MAX_EXPORT_ROWS=5000, MAX_BYTES=1900000;
  const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
  function validateRange(from,to){
    if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to))throw Error('Select a valid date range');
  }
  const integerCents=v=>{
    const s=typeof v==='number'?String(v):v;
    if(typeof s!=='string'||!/^\d+(?:\.\d{1,2})?$/.test(s))throw Error('Expense amount must have at most two decimal places');
    const [whole,fraction='']=s.split('.');
    const cents=Number(whole)*100+Number(fraction.padEnd(2,'0'));
    if(!Number.isSafeInteger(cents)||cents<=0||cents>100000000000)throw Error('Invalid expense amount');
    return cents;
  };
  function buildBundle(rows,userId,{from='',to=''}={}){
    validateRange(from,to);
    if(!userId||!Array.isArray(rows)||!rows.length||rows.length>MAX_EXPORT_ROWS)throw Error('Choose a date range with 1–5000 expenses');
    const ids=new Set();
    const expenses=rows.map((r,i)=>{
      if(!r||r.user_id!==userId)throw Error('Expense ownership could not be confirmed');
      const id=String(r.id??''),merchant=typeof r.merchant==='string'?r.merchant.trim():'',category=typeof r.category==='string'?r.category.trim():'';
      if(!/^[A-Za-z0-9_-]{1,128}$/.test(id)||ids.has(id)||!validDate(r.date)||!merchant||merchant.length>160||category.length>120||
        (from&&r.date<from)||(to&&r.date>to))throw Error('Invalid, duplicate or out-of-range expense at row '+(i+1));
      if(r.currency!=null&&r.currency!=='ZAR')throw Error('Only ZAR expenses can be transferred');
      ids.add(id);
      return {external_id:id,date:r.date,merchant,category,amount_cents:integerCents(r.amount)};
    });
    const data={format:'kyvo-expenses-v1',currency:'ZAR',expenses};
    const json=JSON.stringify(data);
    if(new TextEncoder().encode(json).length>MAX_BYTES)throw Error('Export exceeds 1.9 MB; select a smaller date range');
    return {data,json,total_cents:expenses.reduce((s,x)=>s+x.amount_cents,0)};
  }
  // Keyset pagination: do not assume a short page means the backend is finished.
  // Stops only at an empty page; aborts explicitly on cap / repeated cursor.
  async function fetchOwnedExpenses(sb,userId,{from='',to='',maxRows=MAX_EXPORT_ROWS}={}){
    validateRange(from,to);
    if(!sb||!userId)throw Error('Sign in to load your expenses');
    if(!Number.isSafeInteger(maxRows)||maxRows<1||maxRows>100000)throw Error('Invalid export limit');
    const rows=[], seen=new Set();let last=null;
    while(true){
      let q=sb.from('expenses').select('*').eq('user_id',userId).order('id',{ascending:true}).limit(500);
      if(from)q=q.gte('date',from);
      if(to)q=q.lte('date',to);
      if(last!==null)q=q.gt('id',last);
      const {data,error}=await q;
      if(error)throw Error(error.message||'Could not load expenses');
      if(!Array.isArray(data)||data.length>500)throw Error('Invalid expense response');
      if(!data.length)break;
      for(const row of data){
        if(!row||row.user_id!==userId||row.id==null||seen.has(String(row.id)))throw Error('Expense ownership or pagination could not be confirmed');
        if((from&&row.date<from)||(to&&row.date>to))throw Error('Expense outside selected date range');
        seen.add(String(row.id));rows.push(row);
        if(rows.length>maxRows)throw Error('Too many expenses for this range; choose a smaller date range');
      }
      last=data[data.length-1].id;
    }
    return rows;
  }
  function csvCell(v){
    let s=String(v??'');
    // Stop spreadsheet formula injection on user-entered merchants/categories.
    if(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;
    return '"'+s.replace(/"/g,'""')+'"';
  }
  function csv(rows){
    return [['Date','Merchant','Category','Amount (R)'],...rows.map(x=>[x.date,x.merchant,x.category,(integerCents(x.amount)/100).toFixed(2)])].map(r=>r.map(csvCell).join(',')).join('\r\n');
  }
  return {buildBundle,fetchOwnedExpenses,integerCents,validDate,validateRange,csv,MAX_EXPORT_ROWS,MAX_BYTES};
});
