export const mrFixtureVersion='issue19-medical-record-v1';
const req=(kind,status='NOT_COLLECTED',price=kind==='lab'?30000:20000)=>({kind,status,price});
export const medicalScenarios=[
  ...['detailDraft','updateDraftEmpty','completeDraftEmpty','completeAptAlreadyDone','lockDraft','patientOwned','patientOther','autoNoInvoice'].map(key=>({key,status:'DRAFT'})),
  {key:'detailCompleted',status:'COMPLETED'},{key:'detailLocked',status:'LOCKED'},
  {key:'updateProgressEmpty',status:'IN_PROGRESS'},{key:'updateCompleted',status:'COMPLETED'},
  {key:'updateLocked',status:'LOCKED'},{key:'updateOtherDoctor',status:'DRAFT',doctor:'mDoctor2'},
  {key:'updateNotes',status:'DRAFT',requests:[req('lab')]},
  {key:'completeProgressEmpty',status:'IN_PROGRESS'},
  {key:'completeCompleted',status:'COMPLETED'},{key:'completeLocked',status:'LOCKED'},
  {key:'completeLabPending',status:'DRAFT',requests:[req('lab')]},
  {key:'completeServicePending',status:'IN_PROGRESS',requests:[req('service')]},
  {key:'completeMixed',status:'DRAFT',requests:[req('lab','RESULT_AVAILABLE'),req('service')]},
  {key:'completeLabDone',status:'DRAFT',requests:[req('lab','RESULT_AVAILABLE')]},
  {key:'completeServiceDone',status:'IN_PROGRESS',requests:[req('service','RESULT_AVAILABLE')]},
  {key:'completeBothDone',status:'DRAFT',requests:[req('lab','RESULT_AVAILABLE'),req('service','RESULT_AVAILABLE')]},
  {key:'lockProgress',status:'IN_PROGRESS'},{key:'lockCompleted',status:'COMPLETED'},{key:'lockLocked',status:'LOCKED'},
  {key:'dateLower',status:'DRAFT',created:'2028-05-01T00:00:00'},
  {key:'dateLast',status:'DRAFT',created:'2028-05-01T23:59:59'},
  {key:'dateUpper',status:'DRAFT',created:'2028-05-02T00:00:00'},
  ...[['billingZero',0],['billingPartial',10000],['billingExact',50000],['billingOver',60000]].map(([key,received])=>({key,status:'DRAFT',received,total:0,preservePaidAt:true})),
  {key:'billingMissingInvoice',status:'DRAFT',noInvoice:true},
  {key:'billingMixed',status:'DRAFT',requests:[req('lab','RESULT_AVAILABLE',11000),req('service','SAMPLE_COLLECTED',22000)]},
  {key:'billingRollback',status:'DRAFT',total:999},
  {key:'billingZeroTotal',status:'IN_PROGRESS',received:50000,invoiceStatus:'PAID',preservePaidAt:true,requests:[req('lab','NOT_COLLECTED',0)]},
  {key:'billingZeroMissing',status:'DRAFT',noInvoice:true},
  ...['DRAFT','IN_PROGRESS','COMPLETED','LOCKED'].map(status=>({key:`request${status}`,status})),
  {key:'statusDraft',status:'DRAFT',requests:[req('lab')]},
  {key:'statusUnpaid',status:'IN_PROGRESS',invoiceStatus:'UNPAID',requests:[req('lab')]},
  {key:'statusPartial',status:'IN_PROGRESS',invoiceStatus:'PARTIAL',received:10000,requests:[req('lab')]},
  {key:'statusPaid',status:'IN_PROGRESS',invoiceStatus:'PAID',received:30000,requests:[req('lab')]},
  {key:'statusMissing',status:'IN_PROGRESS',noInvoice:true,requests:[req('lab')]},
  {key:'statusCompleted',status:'COMPLETED',requests:[req('lab')]},
  {key:'statusLocked',status:'LOCKED',requests:[req('lab')]},
  {key:'resultAutoLab',status:'IN_PROGRESS',invoiceStatus:'PAID',received:30000,requests:[req('lab','SAMPLE_COLLECTED')]},
  {key:'resultAutoMixed',status:'IN_PROGRESS',invoiceStatus:'PAID',received:50000,requests:[req('lab','SAMPLE_COLLECTED'),req('service','RESULT_AVAILABLE')]},
  {key:'resultStillPending',status:'IN_PROGRESS',invoiceStatus:'PAID',received:50000,requests:[req('lab','SAMPLE_COLLECTED'),req('service')]},
  {key:'resultAutoService',status:'IN_PROGRESS',invoiceStatus:'PAID',received:20000,requests:[req('service','SAMPLE_COLLECTED')]},
];
export function scenarioMedical19(passwordHash='<bcrypt>') {
  const rows=[],ref=name=>({ref:name}),time=timestamp=>({timestamp});
  const add=(alias,table,pk,values)=>rows.push({alias,table,pk,values});
  add('mAccountDoctor2','account','account_id',{email:'mdoctor2@contract18.test',password_hash:passwordHash,role_id:ref('roleDOCTOR'),is_active:1});
  add('mDoctor2','doctor','doctor_id',{account_id:ref('mAccountDoctor2'),full_name:'Medical Second Doctor',license_num:'M19-DOCTOR2',specialty_id:ref('specialtyActive'),is_active:1});
  add('mAccountPatient2','account','account_id',{email:'mpatient2@contract18.test',password_hash:passwordHash,role_id:ref('rolePATIENT'),is_active:1});
  add('mPatient2','patient','patient_id',{account_id:ref('mAccountPatient2'),full_name:'Medical Other Patient',is_active:1});
  add('mSchedule2','doctor_schedule','doctor_schedule_id',{doctor_id:ref('mDoctor2'),room_id:ref('room'),schedule_date:{date:'2032-03-01'},shift:'MORNING',max_capacity:100,current_booking_count:1,last_queue_number:1,created_at:time('2026-11-01T10:00:00'),version_number:0});
  function appointment(key,patient,doctor,index,status='IN_PROGRESS') {
    add(`mApt_${key}`,'appointment','appointment_id',{patient_id:ref(patient),doctor_schedule_id:ref(doctor==='mDoctor2'?'mSchedule2':'schedule'),queue_num:100+index,status,appointment_code:`APT-M19${String(index).padStart(5,'0')}`,initial_symptoms:'Synthetic medical symptoms',visit_reason:'Medical19 fixture',created_at:time('2026-11-01T10:00:00'),fee_id:ref('fee'),fee_name_snapshot:'Contract fee',fee_price_snapshot:150000,version_number:0,paid_at:time('2026-11-01T10:00:00')});
  }
  let index=1;
  for(const s of medicalScenarios) {
    const patient=s.key==='patientOwned'?'patient':'mPatient2',doctor=s.doctor??'doctor';
    appointment(s.key,patient,doctor,index,s.key==='completeAptAlreadyDone'||['COMPLETED','LOCKED'].includes(s.status)?'COMPLETED':'IN_PROGRESS');
    const total=s.total??(s.requests??[]).reduce((n,r)=>n+r.price,0);
    add(`mMR_${s.key}`,'medical_record','med_record_id',{appointment_id:ref(`mApt_${s.key}`),patient_id:ref(patient),doctor_id:ref(doctor),status:s.status,initial_diagnosis:'  Synthetic diagnosis  ',clinical_notes:'Original notes',treatment_plan:'Original plan',created_at:time(s.created??`2026-11-15T10:${String(Math.floor(index/60)).padStart(2,'0')}:${String(index%60).padStart(2,'0')}`),total_price:total,version_number:0,
      ...(['COMPLETED','LOCKED'].includes(s.status)?{completed_at:time('2026-11-20T10:00:00')}:{ }),...(s.status==='LOCKED'?{locked_at:time('2026-11-21T10:00:00')}:{})});
    if(!s.noInvoice&&s.key!=='autoNoInvoice')add(`mInvoice_${s.key}`,'payment_record','payment_record_id',{med_record_id:ref(`mMR_${s.key}`),request_code:{ref:`mMR_${s.key}`,requestCode:'MR'},total_price:total,received_amount:s.received??0,payment_status:s.invoiceStatus??'UNPAID',created_at:time('2026-11-01T10:00:00'),...(s.preservePaidAt?{paid_at:time('2026-11-02T10:00:00')}:{})});
    for(const r of s.requests??[]) {
      const lab=r.kind==='lab',alias=`mReq_${s.key}_${r.kind}`,fk=lab?'lab_test_request_id':'med_ser_req_id';
      add(alias,lab?'lab_test_request':'medical_service_request',fk,{med_record_id:ref(`mMR_${s.key}`),request_code:`M19-${index}-${r.kind}`,status:r.status,payment_status:s.invoiceStatus==='PAID'?'PAID':'UNPAID',total_price:r.price,created_at:time('2026-11-01T10:00:00')});
      // Composite-key rows use null pk; seeder verifies them through their two FK columns.
      add(`mItem_${s.key}_${r.kind}`,lab?'lab_test_request_item':'medical_service_request_item',null,{[fk]:ref(alias),[lab?'lab_test_id':'med_service_id']:ref(lab?'lab':'service'),snapshot_price:r.price});
      if(r.status==='RESULT_AVAILABLE')add(`mResult_${s.key}_${r.kind}`,lab?'lab_test_result':'medical_service_result',lab?'lab_test_result_id':'med_service_result_id',{[fk]:ref(alias),result_data:'Synthetic fixture result',[lab?'result_date':'created_at']:time('2026-11-03T10:00:00')});
    }
    index++;
  }
  for(const [key,doctor,status]of [['createDoctor','doctor','IN_PROGRESS'],['createAdmin','mDoctor2','IN_PROGRESS'],['createOther','mDoctor2','IN_PROGRESS'],['createConfirmed','doctor','CONFIRMED']])appointment(key,'mPatient2',doctor,index++,status);
  return rows;
}
