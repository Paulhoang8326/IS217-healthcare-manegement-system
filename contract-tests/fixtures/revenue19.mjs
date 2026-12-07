import {ref,day,time} from './scenario.mjs';
export const revenueFixtureVersion='issue19-revenue-v1';
// Deliberately not inserted in timestamp order; unique timestamps expose group encounter order.
// QUIRK-NEW: Oracle CHK_PAYTXN_AMOUNT enforces transfer_amount > 0; zero/null amount branches cannot be seeded without weakening schema.
export const revenueTransactions19=[
  {key:'last',date:'2030-05-31T23:59:59.999999',invoice:'invoiceMR',amount:4.56,gateway:'alpha'},
  {key:'first',date:'2030-05-01T00:00:00.000000',invoice:'invoicePR',amount:0.10,gateway:'zeta'},
  {key:'before',date:'2030-04-30T23:59:59.999999',invoice:'invoiceOnline',amount:8888.88,gateway:'alpha'},
  {key:'cashCase',date:'2030-05-01T01:00:00.000000',invoice:'invoiceOnline',amount:0.20,gateway:'caSh'},
  {key:'blank',date:'2030-05-01T23:59:59.000000',invoice:'invoiceMR',amount:10.01,gateway:'   '},
  {key:'storedPadded',date:'2030-05-02T00:00:00.000000',invoice:'invoiceOnline',amount:20.02,gateway:' cash '},
  {key:'out',date:'2030-05-15T12:00:00.000000',invoice:'invoicePRUnpaid',amount:7.77,gateway:'zeta',transferType:'out'},
  {key:'cashAgain',date:'2030-05-15T13:00:00.000000',invoice:'invoiceMR',amount:30.03,gateway:'caSh'},
  {key:'lastDayStart',date:'2030-05-31T00:00:00.000000',invoice:'invoiceOnline',amount:40.04,gateway:'alpha'},
  {key:'nextDay',date:'2030-06-01T00:00:00.000000',invoice:'invoicePR',amount:999.99,gateway:'alpha'},
  {key:'failed',date:'2030-05-10T00:00:00.000000',invoice:'invoiceMR',amount:5000,gateway:'caSh',status:'FAILED'},
  {key:'pending',date:'2030-05-10T01:00:00.000000',invoice:'invoiceOnline',amount:6000,gateway:'zeta',status:'PENDING'},
];
export const revenueLots19=[
  {key:'first',date:'2030-05-01',quantity:2,price:10.01},
  {key:'expiredInactive',date:'2030-05-31',quantity:3,price:20.02,active:0,expiry:'2020-01-01'},
  {key:'reduced',date:'2030-05-15',quantity:10,price:12.5},
  {key:'nullPrice',date:'2030-05-10',quantity:99,price:null},
  {key:'zeroPrice',date:'2030-05-02',quantity:100,price:0,active:0},
  {key:'zeroQuantity',date:'2030-05-20',quantity:0,price:99.99,active:0},
  {key:'expenseOnly',date:'2030-05-14',quantity:1,price:2.25},
  {key:'before',date:'2030-04-30',quantity:8,price:1},
  {key:'after',date:'2030-06-01',quantity:9,price:1},
];
export function scenarioRevenue19(){
  const rows=[];
  for(const t of revenueTransactions19)rows.push({alias:`rTxn_${t.key}`,table:'payment_transaction',pk:'transaction_id',values:{payment_record_id:ref(t.invoice),transfer_type:t.transferType??'in',gateway:t.gateway,transfer_amount:t.amount,transaction_date:time(t.date),process_status:t.status??'SUCCESS',content:'Synthetic report19',raw_data:'{}'}});
  for(const l of revenueLots19)rows.push({alias:`rLot_${l.key}`,table:'medicine_lot',pk:'medicine_lot_id',values:{medicine_id:ref('medicine'),lot_number:`CT19-REPORT-${l.key}`,manufacturing_date:day('2019-01-01'),expiry_date:day(l.expiry??'2040-01-01'),quantity:l.quantity,import_price:l.price,is_active:l.active??1,import_date:day(l.date)}});
  return rows;
}
