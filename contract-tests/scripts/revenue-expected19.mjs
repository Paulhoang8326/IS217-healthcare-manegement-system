import {scenario} from '../fixtures/scenario.mjs';
import {scenarioRevenue19} from '../fixtures/revenue19.mjs';
// Independent fixture ledger in integer cents, never copied from an HTTP/DB report.
// Hand-calculated month/boundary/group totals in tests pin this reference model.
export function cents19(value){
  const text=String(value);if(!/^-?\d+(?:\.\d{1,2})?$/.test(text))throw new Error('Fixture amount must have at most two decimals');
  const sign=text.startsWith('-')?-1n:1n,[whole,fraction='']=text.replace(/^-/,'').split('.');return sign*(BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0')));
}
export function expectedRevenue19(query={},today,quantity=10){
  if(!/^\d{4}-\d\d-\d\d$/.test(today))throw new Error('Explicit UTC today anchor required');
  const toDate=query.toDate||today,fromDate=query.fromDate||`${toDate.slice(0,7)}-01`;
  if(fromDate>toDate)throw new Error('Reversed expected interval');
  const rows=[...scenario('<bcrypt>'),...scenarioRevenue19()],invoices=new Map(rows.filter(r=>r.table==='payment_record').map(r=>[r.alias,r.values]));
  const owner=invoice=>{if(!invoice)throw new Error('Missing fixture invoice');if(invoice.appointment_id)return 'APPOINTMENT';if(invoice.prescription_id)return 'PRESCRIPTION';return 'MEDICAL_RECORD';};
  const gateway=query.gateway?.trim()||null;
  const ledger=rows.filter(r=>r.table==='payment_transaction').map(r=>({date:r.values.transaction_date.timestamp,amount:cents19(r.values.transfer_amount),gateway:r.values.gateway,owner:owner(invoices.get(r.values.payment_record_id.ref)),status:r.values.process_status}));
  const selected=ledger.filter(t=>t.status==='SUCCESS'&&t.date.slice(0,10)>=fromDate&&t.date.slice(0,10)<=toDate&&(!gateway||t.gateway.toUpperCase()===gateway.toUpperCase())&&(!query.ownerType||t.owner===query.ownerType)).sort((a,b)=>a.date.localeCompare(b.date));
  const total=selected.reduce((n,t)=>n+t.amount,0n);
  const expense=rows.filter(r=>r.table==='medicine_lot'&&r.values.import_date.date>=fromDate&&r.values.import_date.date<=toDate).reduce((n,r)=>r.values.import_price===null?n:n+cents19(r.values.import_price)*BigInt(r.alias==='rLot_reduced'?quantity:r.values.quantity),0n);
  function groups(key){const result=new Map();for(const t of selected){const k=key(t),g=result.get(k)??{amount:0n,count:0};g.amount+=t.amount;g.count++;result.set(k,g);}return [...result].map(([key,g])=>({key,totalAmount:Number(g.amount)/100,transactionCount:g.count}));}
  return {fromDate,toDate,totalRevenue:Number(total)/100,totalExpense:Number(expense)/100,netProfit:Number(total-expense)/100,transactionCount:selected.length,revenueByDate:groups(t=>t.date.slice(0,10)),revenueByGateway:groups(t=>t.gateway?.trim()?t.gateway.toUpperCase():'UNKNOWN'),revenueByOwnerType:groups(t=>t.owner)};
}
