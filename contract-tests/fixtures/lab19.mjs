export const labFixtureVersion='issue19-lab-pdf-v1';
export const labPdfIDs={lPdfUnknown:2140019001,lPdfMissing:2140019002,lPdfEmpty:2140019003,lPdfRole:2140019004,lPdfBinary:2140019005};
export const labScenarios=[
  {key:'page',state:'DRAFT',requests:['NOT_COLLECTED','SAMPLE_COLLECTED','RESULT_AVAILABLE'].flatMap(status=>['UNPAID','PAID'].map(payment=>({status,payment,price:11000})))},
  {key:'snapshot',state:'DRAFT',requests:[{status:'NOT_COLLECTED',payment:'UNPAID',price:11005.25,items:[['lab',11000],['lLabSecond',5.25]]}]},
  {key:'create',state:'DRAFT',requests:[]},
  {key:'rollback',state:'DRAFT',requests:[]},
  {key:'flow',state:'IN_PROGRESS',paid:true,servicePending:true,requests:[{status:'NOT_COLLECTED',payment:'PAID',price:30000}]},
  {key:'auto',state:'IN_PROGRESS',paid:true,requests:[{status:'SAMPLE_COLLECTED',payment:'PAID',price:30000}]},
  {key:'duplicate',state:'IN_PROGRESS',paid:true,servicePending:true,requests:[{status:'RESULT_AVAILABLE',payment:'PAID',price:30000}]},
  {key:'missingResult',state:'IN_PROGRESS',paid:true,requests:[{status:'SAMPLE_COLLECTED',payment:'PAID',price:30000}]},
  {key:'editUnpaid',state:'IN_PROGRESS',servicePending:true,requests:[{status:'RESULT_AVAILABLE',payment:'UNPAID',price:30000}]},
  {key:'editPartial',state:'IN_PROGRESS',servicePending:true,received:10000,invoiceStatus:'PARTIAL',requests:[{status:'RESULT_AVAILABLE',payment:'UNPAID',price:30000}]},
  {key:'editMissing',state:'IN_PROGRESS',servicePending:true,noInvoice:true,requests:[{status:'RESULT_AVAILABLE',payment:'UNPAID',price:30000}]},
  {key:'editLocked',state:'LOCKED',paid:true,requests:[{status:'RESULT_AVAILABLE',payment:'PAID',price:30000}]},
];
export function scenarioLab19(){
  const rows=[],ref=name=>({ref:name}),time=timestamp=>({timestamp});
  const add=(alias,table,pk,values)=>rows.push({alias,table,pk,values});
  for(const [alias,name,price,active]of [['lLabInactive','Lab19 inactive',12.5,0],['lLabZero','Lab19 zero',0,1],['lLabSecond','Lab19 second',1250.5,1]])add(alias,'lab_test','lab_test_id',{lab_test_name:name,price,is_active:active});
  let index=1;
  for(const s of labScenarios){
    const total=s.requests.reduce((n,r)=>n+r.price,0)+(s.servicePending?20000:0);
    add(`lApt_${s.key}`,'appointment','appointment_id',{patient_id:ref('mPatient2'),doctor_schedule_id:ref('schedule'),queue_num:500+index,status:s.state==='LOCKED'?'COMPLETED':'IN_PROGRESS',appointment_code:`APT-L19${String(index).padStart(5,'0')}`,initial_symptoms:'Synthetic Lab19',visit_reason:'Lab19 fixture',created_at:time('2026-11-01T10:00:00'),fee_id:ref('fee'),fee_name_snapshot:'Contract fee',fee_price_snapshot:150000,version_number:0});
    add(`lMR_${s.key}`,'medical_record','med_record_id',{appointment_id:ref(`lApt_${s.key}`),patient_id:ref('mPatient2'),doctor_id:ref('doctor'),status:s.state,initial_diagnosis:'Synthetic Lab19 diagnosis',total_price:total,created_at:time('2026-11-01T10:00:00'),version_number:0});
    if(!s.noInvoice)add(`lInvoice_${s.key}`,'payment_record','payment_record_id',{med_record_id:ref(`lMR_${s.key}`),request_code:{ref:`lMR_${s.key}`,requestCode:'MR'},total_price:total,received_amount:s.received??(s.paid?total:0),payment_status:s.invoiceStatus??(s.paid?'PAID':'UNPAID'),created_at:time('2026-11-01T10:00:00')});
    for(const [i,r]of s.requests.entries()){
      const alias=`lReq_${s.key}_${i}`;
      add(alias,'lab_test_request','lab_test_request_id',{med_record_id:ref(`lMR_${s.key}`),request_code:`LAB19-${s.key}-${i}`,status:r.status,payment_status:r.payment,total_price:r.price,note:null,created_at:time(`2026-11-01T10:00:${String(i).padStart(2,'0')}`),...(r.payment==='PAID'?{paid_at:time('2026-11-02T10:00:00')}:{})});
      for(const [lab,price]of r.items??[['lab',r.price]])add(`lItem_${s.key}_${i}_${lab}`,'lab_test_request_item',null,{lab_test_request_id:ref(alias),lab_test_id:ref(lab),snapshot_price:price});
      if(r.status==='RESULT_AVAILABLE')add(`lResult_${s.key}_${i}`,'lab_test_result','lab_test_result_id',{lab_test_request_id:ref(alias),result_data:'Synthetic existing lab result',result_date:time('2026-11-03T10:00:00')});
    }
    if(s.servicePending){add(`lService_${s.key}`,'medical_service_request','med_ser_req_id',{med_record_id:ref(`lMR_${s.key}`),request_code:`LAB19-SVC-${s.key}`,status:'NOT_COLLECTED',payment_status:'PAID',total_price:20000,created_at:time('2026-11-01T10:00:00')});add(`lServiceItem_${s.key}`,'medical_service_request_item',null,{med_ser_req_id:ref(`lService_${s.key}`),med_service_id:ref('service'),snapshot_price:20000});}
    index++;
  }
  return rows;
}
