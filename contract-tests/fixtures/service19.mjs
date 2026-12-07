export const serviceFixtureVersion='issue19-medical-service-pdf-v1';
export const servicePdfIDs={sPdfUnknown:2140021001,sPdfMissing:2140021002,sPdfEmpty:2140021003,sPdfRole:2140021004,sPdfBinary:2140021005};
const request=(status,payment='PAID',price=20000)=>({status,payment,price});
export const serviceScenarios=[
  {key:'page',state:'DRAFT',requests:['NOT_COLLECTED','SAMPLE_COLLECTED','RESULT_AVAILABLE'].flatMap(status=>['UNPAID','PAID'].map(payment=>request(status,payment,11000)))},
  {key:'snapshot',state:'DRAFT',requests:[{...request('NOT_COLLECTED','UNPAID',11005.25),items:[['service',11000],['sServiceSecond',5.25]]}]},
  {key:'create',state:'DRAFT',requests:[]},{key:'rollback',state:'DRAFT',requests:[]},
  {key:'flow',state:'IN_PROGRESS',paid:true,labPending:true,requests:[request('NOT_COLLECTED')]},
  {key:'auto',state:'IN_PROGRESS',paid:true,requests:[request('SAMPLE_COLLECTED')]},
  {key:'duplicate',state:'IN_PROGRESS',paid:true,labPending:true,requests:[request('RESULT_AVAILABLE')]},
  {key:'missingResult',state:'IN_PROGRESS',paid:true,requests:[request('SAMPLE_COLLECTED')]},
  {key:'editDraft',state:'DRAFT',labPending:true,requests:[request('RESULT_AVAILABLE','UNPAID')]},
  {key:'editUnpaid',state:'IN_PROGRESS',labPending:true,requests:[request('RESULT_AVAILABLE','UNPAID')]},
  {key:'editPartial',state:'IN_PROGRESS',labPending:true,received:10000,invoiceStatus:'PARTIAL',requests:[request('RESULT_AVAILABLE','UNPAID')]},
  {key:'editMissing',state:'IN_PROGRESS',labPending:true,noInvoice:true,requests:[request('RESULT_AVAILABLE','UNPAID')]},
  {key:'editLocked',state:'LOCKED',paid:true,requests:[request('RESULT_AVAILABLE')]},
  {key:'guardDraft',state:'DRAFT',requests:[request('NOT_COLLECTED','UNPAID')]},
  {key:'guardUnpaid',state:'IN_PROGRESS',requests:[request('NOT_COLLECTED','UNPAID')]},
  {key:'guardPartial',state:'IN_PROGRESS',received:10000,invoiceStatus:'PARTIAL',requests:[request('NOT_COLLECTED','UNPAID')]},
  {key:'guardMissing',state:'IN_PROGRESS',noInvoice:true,requests:[request('NOT_COLLECTED','UNPAID')]},
  {key:'guardCompleted',state:'COMPLETED',requests:[request('NOT_COLLECTED','UNPAID')]},
  {key:'guardLocked',state:'LOCKED',requests:[request('NOT_COLLECTED','UNPAID')]},
];
export function scenarioService19(){
  const rows=[],ref=name=>({ref:name}),time=timestamp=>({timestamp}),add=(alias,table,pk,values)=>rows.push({alias,table,pk,values});
  for(const [alias,name,price,active]of [['sServiceInactive','Service19 inactive',12.5,0],['sServiceZero','Service19 zero',0,1],['sServiceSecond','Service19 second',1250.5,1]])add(alias,'medical_service','med_service_id',{medical_service_name:name,price,is_active:active});
  let index=1;
  for(const s of serviceScenarios){
    const total=s.requests.reduce((n,r)=>n+r.price,0)+(s.labPending?30000:0);
    add(`sApt_${s.key}`,'appointment','appointment_id',{patient_id:ref('mPatient2'),doctor_schedule_id:ref('schedule'),queue_num:800+index,status:['COMPLETED','LOCKED'].includes(s.state)?'COMPLETED':'IN_PROGRESS',appointment_code:`APT-S19${String(index).padStart(5,'0')}`,initial_symptoms:'Synthetic Service19',visit_reason:'Service19 fixture',created_at:time('2026-11-01T10:00:00'),fee_id:ref('fee'),fee_name_snapshot:'Contract fee',fee_price_snapshot:150000,version_number:0});
    add(`sMR_${s.key}`,'medical_record','med_record_id',{appointment_id:ref(`sApt_${s.key}`),patient_id:ref('mPatient2'),doctor_id:ref('doctor'),status:s.state,initial_diagnosis:'Synthetic Service19 diagnosis',total_price:total,created_at:time('2026-11-01T10:00:00'),version_number:0});
    if(!s.noInvoice)add(`sInvoice_${s.key}`,'payment_record','payment_record_id',{med_record_id:ref(`sMR_${s.key}`),request_code:{ref:`sMR_${s.key}`,requestCode:'MR'},total_price:total,received_amount:s.received??(s.paid?total:0),payment_status:s.invoiceStatus??(s.paid?'PAID':'UNPAID'),created_at:time('2026-11-01T10:00:00')});
    for(const [i,r]of s.requests.entries()){
      const alias=`sReq_${s.key}_${i}`;
      add(alias,'medical_service_request','med_ser_req_id',{med_record_id:ref(`sMR_${s.key}`),request_code:`SVC19-${s.key}-${i}`,status:r.status,payment_status:r.payment,total_price:r.price,currency:'VND',note:null,created_at:time(`2026-11-01T10:00:${String(i).padStart(2,'0')}`),confirmed_at:null,cancelled_at:null,...(r.payment==='PAID'?{paid_at:time('2026-11-02T10:00:00')}:{})});
      for(const [service,price]of r.items??[['service',r.price]])add(`sItem_${s.key}_${i}_${service}`,'medical_service_request_item',null,{med_ser_req_id:ref(alias),med_service_id:ref(service),snapshot_price:price});
      if(r.status==='RESULT_AVAILABLE')add(`sResult_${s.key}_${i}`,'medical_service_result','med_service_result_id',{med_ser_req_id:ref(alias),result_data:'Synthetic existing service result',created_at:time('2026-11-03T10:00:00')});
    }
    if(s.labPending){add(`sLab_${s.key}`,'lab_test_request','lab_test_request_id',{med_record_id:ref(`sMR_${s.key}`),request_code:`SVC19-LAB-${s.key}`,status:'NOT_COLLECTED',payment_status:'PAID',total_price:30000,created_at:time('2026-11-01T10:00:00')});add(`sLabItem_${s.key}`,'lab_test_request_item',null,{lab_test_request_id:ref(`sLab_${s.key}`),lab_test_id:ref('lab'),snapshot_price:30000});}
    index++;
  }
  return rows;
}
