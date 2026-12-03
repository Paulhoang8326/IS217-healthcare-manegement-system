// Additive #19 scenarios. The #18 scenario and its seed/reset contract remain unchanged.
export const fixture19Version = 'issue19-scheduling-appointment-v1';
export const futureDate = '2032-02-20';
export function scenario19(passwordHash = '<bcrypt>') {
  const rows = [];
  const ref = name => ({ref:name});
  const time = timestamp => ({timestamp});
  const add = (alias, table, pk, values) => rows.push({alias,table,pk,values});
  for(const name of ['Second','Duplicate','Third'])add(`s19Account${name}`,'account','account_id',{email:`doctor${name.toLowerCase()}@contract18.test`,password_hash:passwordHash,role_id:ref('roleDOCTOR'),is_active:1});
  add('s19Doctor2','doctor','doctor_id',{account_id:ref('s19AccountSecond'),full_name:'Contract Second Doctor',license_num:'CT19-SECOND',specialty_id:ref('specialtyActive'),is_active:1});
  add('s19DoctorDuplicate','doctor','doctor_id',{account_id:ref('s19AccountDuplicate'),full_name:'Ambiguous Doctor',license_num:'CT19-DUPLICATE',specialty_id:ref('specialtyActive'),is_active:1});
  add('s19DoctorThird','doctor','doctor_id',{account_id:ref('s19AccountThird'),full_name:'Ambiguous Doctor',license_num:'CT19-THIRD',specialty_id:ref('specialtyActive'),is_active:1});
  add('s19AccountFallback','account','account_id',{email:'scheduling-fallback@contract18.test',password_hash:passwordHash,role_id:ref('roleDOCTOR'),is_active:0});
  add('s19DoctorFallback','doctor','doctor_id',{account_id:ref('s19AccountFallback'),full_name:'Contract account fallback',license_num:'CT19-FALLBACK',specialty_id:ref('specialtyActive'),is_active:0});
  add('s19Room2','room','room_id',{room_type_id:ref('roomType'),branch_id:ref('branch'),room_code:'CT19-ROOM2',specialty_id:ref('specialtyActive')});
  add('s19Fee','consultation_fee','fee_id',{fee_code:'CT19-FEE',fee_name:'Changed current fee',specialty:'Contract specialty',specialty_id:ref('specialtyInactive'),price:175000,is_active:1,created_at:time('2026-12-01T10:00:00')});
  const schedules = [
    ['s19Schedule',futureDate,'MORNING',50,17,'doctor','room'],
    ['s19SortAfternoon',futureDate,'AFTERNOON',20,0,'doctor','room'],
    ['s19SortDoctor',futureDate,'MORNING',20,0,'s19Doctor2','s19Room2'],
    ['s19Full','2032-02-21','MORNING',1,1,'doctor','room'],
    ['s19Past','2020-01-01','MORNING',20,1,'doctor','room'],
  ];
  for(const [alias,date,shift,max,count,doctor,room] of schedules) add(alias,'doctor_schedule','doctor_schedule_id',{
    doctor_id:ref(doctor),room_id:ref(room),schedule_date:{date},shift,max_capacity:max,current_booking_count:count,last_queue_number:count,note:'contract19-v1',created_at:time('2026-12-01T10:00:00'),version_number:0,
  });
  for(const name of ['free','walk','online','cancel','foreignFee','full','past','noInvoice','manual','manualExpired','webExpired','webApt','webDk','webDescription','webCode','webRawHeader','webBlankHeader','webNullId','confirmed','checked','progress','completed','cancelled','paymentExpired'])
    add(`s19Patient_${name}`,'patient','patient_id',{full_name:`Contract19 ${name}`,is_active:1});
  const statusNames = {confirmed:'CONFIRMED',checked:'CHECKED_IN',progress:'IN_PROGRESS',completed:'COMPLETED',cancelled:'CANCELLED',paymentExpired:'PAYMENT_EXPIRED'};
  const names = ['manual','manualExpired','webExpired','webApt','webDk','webDescription','webCode','webRawHeader','webBlankHeader','webNullId','confirmed','checked','progress','completed','cancelled','paymentExpired','noInvoice','past'];
  for(const [i,name] of names.entries()) {
    const status=statusNames[name]??'PENDING';
    add(`s19Apt_${name}`,'appointment','appointment_id',{
      patient_id:ref(`s19Patient_${name}`),doctor_schedule_id:ref(name==='past'?'s19Past':'s19Schedule'),queue_num:i+1,status,
      appointment_code:`APT-C19${String(i+1).padStart(5,'0')}`,initial_symptoms:'Synthetic symptoms',visit_reason:'Contract19 baseline',
      created_at:time(`2026-12-01T10:00:${String(i).padStart(2,'0')}`),version_number:0,fee_id:ref('s19Fee'),fee_name_snapshot:'Historical fee',fee_price_snapshot:150000,
      payment_expires_at:time(['manualExpired','webExpired'].includes(name)?'2020-01-01T00:00:00':'2032-02-20T23:59:59'),
      ...(['CONFIRMED','CHECKED_IN','IN_PROGRESS','COMPLETED'].includes(status)?{paid_at:time('2026-12-01T10:00:00')}:{}),
    });
    if(name!=='noInvoice') add(`s19Invoice_${name}`,'payment_record','payment_record_id',{
      appointment_id:ref(`s19Apt_${name}`),request_code:`APT-C19${String(i+1).padStart(5,'0')}`,total_price:150000,
      received_amount:['CONFIRMED','CHECKED_IN','IN_PROGRESS','COMPLETED'].includes(status)?150000:0,
      payment_status:['CONFIRMED','CHECKED_IN','IN_PROGRESS','COMPLETED'].includes(status)?'PAID':'UNPAID',created_at:time('2026-12-01T10:00:00'),
    });
  }
  add('s19Record','medical_record','med_record_id',{appointment_id:ref('s19Apt_progress'),patient_id:ref('s19Patient_progress'),doctor_id:ref('doctor'),status:'DRAFT',initial_diagnosis:'Synthetic #19 diagnosis',created_at:time('2026-12-01T10:00:00'),total_price:50000,version_number:0});
  add('s19LabRequest','lab_test_request','lab_test_request_id',{med_record_id:ref('s19Record'),request_code:'CT19-LAB',status:'NOT_COLLECTED',payment_status:'UNPAID',total_price:50000,created_at:time('2026-12-01T10:00:00')});
  add('s19InvoiceMR','payment_record','payment_record_id',{med_record_id:ref('s19Record'),request_code:{ref:'s19Record',requestCode:'MR'},total_price:50000,received_amount:0,payment_status:'UNPAID',created_at:time('2026-12-01T10:00:00')});
  return rows;
}
