// Canonical synthetic values. IDs are allocated independently by each database.
export const roles = ['ADMIN', 'DOCTOR', 'PATIENT', 'RECEPTIONIST', 'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT'];
export const date = '2032-01-15';
export const instant = '2026-12-01T10:20:30.123456';
export const ref = alias => ({ ref: alias });
export const day = value => ({ date: value });
export const time = value => ({ timestamp: value });
export function scenario(passwordHash) {
  const rows = [];
  const add = (alias, table, pk, values) => rows.push({ alias, table, pk, values });
  for (const role of roles) {
    add(`role${role}`, 'role', 'role_id', { role_name: role });
    add(`account${role}`, 'account', 'account_id', {
      email: `${role.toLowerCase()}@contract18.test`, password_hash: passwordHash,
      role_id: ref(`role${role}`), is_active: 1,
    });
  }
  // ADMIN deliberately has no patient profile: QUIRK-01 runtime probe.
  add('accountVerify', 'account', 'account_id', {email:'verify@contract18.test',password_hash:passwordHash,role_id:ref('rolePATIENT'),is_active:0});
  for (const [role, table, pk] of [
    ['ADMIN', 'administrator', 'administrator_id'], ['RECEPTIONIST', 'receptionist', 'receptionist_id'],
    ['TECHNICIAN', 'technician', 'technician_id'], ['PHARMACIST', 'pharmacist', 'pharmacist_id'],
    ['ACCOUNTANT', 'accountant', 'accountant_id'],
  ]) add(`profile${role}`, table, pk, { account_id: ref(`account${role}`), full_name: `Contract ${role}`,
    ...(role === 'PHARMACIST' ? { license_num: 'CT18-PHARMA' } : {}) });
  add('specialtyActive', 'specialty', 'specialty_id', { specialty_name: 'Contract specialty', specialty_code: 'CT18', is_active: 1, created_at:time(instant) });
  add('specialtyInactive', 'specialty', 'specialty_id', { specialty_name: 'Contract inactive', specialty_code: 'CT18-OFF', is_active: 0, created_at:time(instant) });
  add('doctor', 'doctor', 'doctor_id', { account_id: ref('accountDOCTOR'), full_name: 'Contract Doctor', license_num: 'CT18-DOCTOR',
    specialty_id: ref('specialtyActive'), experience: 'Three years', is_active: 1 });
  add('inactiveAccount', 'account', 'account_id', { email: 'inactive@contract18.test', password_hash: passwordHash, role_id: ref('roleDOCTOR'), is_active: 0 });
  add('doctorInactive', 'doctor', 'doctor_id', { account_id: ref('inactiveAccount'), full_name: 'Contract Inactive Doctor', license_num: 'CT18-INACTIVE', specialty_id: ref('specialtyActive'), is_active: 0 });
  add('patient', 'patient', 'patient_id', { account_id: ref('accountPATIENT'), full_name: 'Contract Patient', is_active: 1 });
  add('patientWalkIn', 'patient', 'patient_id', { full_name: 'Contract Walk In', is_active: 1 });
  add('patientInactive', 'patient', 'patient_id', { full_name: 'Contract Inactive Patient', is_active: 0 });
  add('insurance', 'patient_insurance', 'patient_insurance_id', { patient_id: ref('patient'), insurance_num: 'CT18-INS', status: 'ACTIVE', expiry_date: day('2033-01-01'), coverage_percent: 80 });
  add('branch', 'branch', 'branch_id', { branch_name: 'Contract Branch', branch_address: 'Synthetic test address' });
  add('roomType', 'room_type', 'room_type_id', { room_type_name: 'Phòng khám' });
  add('room', 'room', 'room_id', { room_type_id: ref('roomType'), branch_id: ref('branch'), room_code: 'CT18-ROOM', specialty_id: ref('specialtyActive') });
  add('bed', 'bed', 'bed_id', { room_id: ref('room'), price: 200000, status: 'OCCUPIED' });
  for (const active of [1, 0]) add(active ? 'fee' : 'feeInactive', 'consultation_fee', 'fee_id', {
    fee_code: active ? 'CT18-FEE' : 'CT18-OFF', fee_name: active ? 'Contract fee' : 'Contract inactive fee',
    specialty: 'Contract specialty', specialty_id: ref('specialtyActive'), price: 150000, is_active: active, created_at: time(instant),
  });
  for (const [alias, shift, capacity, count] of [['schedule', 'MORNING', 20, 7], ['scheduleLastSlot', 'AFTERNOON', 1, 0]]) {
    add(alias, 'doctor_schedule', 'doctor_schedule_id', { doctor_id: ref('doctor'), room_id: ref('room'), schedule_date: day(date), shift,
      max_capacity: capacity, current_booking_count: count, last_queue_number: count, note: 'contract18-v2', created_at: time(instant), version_number: 0 });
  }
  const appointments = [
    ['online', 'PENDING'], ['walkIn', 'CHECKED_IN'], ['draft', 'IN_PROGRESS'],
    ['inProgress', 'IN_PROGRESS'], ['completed', 'COMPLETED'], ['locked', 'COMPLETED'], ['admission', 'COMPLETED'],
  ];
  for (let i = 0; i < appointments.length; i++) {
    const [alias, status] = appointments[i];
    const patientAlias = alias === 'online' ? 'patient' : alias === 'walkIn' ? 'patientWalkIn' : `patient${alias}`;
    if (i > 1) add(patientAlias, 'patient', 'patient_id', { full_name: `Contract ${alias}`, is_active: 1 });
    add(`appointment${alias}`, 'appointment', 'appointment_id', { patient_id: ref(patientAlias), doctor_schedule_id: ref('schedule'), queue_num: i + 1,
      status, appointment_code: `APT-CT18${String(i + 1).padStart(4, '0')}`, initial_symptoms: 'Synthetic symptoms', visit_reason: 'Contract baseline',
      created_at: time(instant), version_number: 0, fee_id: ref('fee'), fee_name_snapshot: 'Contract fee', fee_price_snapshot: 150000,
      payment_expires_at: time('2032-01-15T23:59:59'), ...(i > 0 ? { paid_at: time(instant) } : {}) });
    if (i > 1) {
      const mrStatus = ({ draft: 'DRAFT', inProgress: 'IN_PROGRESS', completed: 'COMPLETED', locked: 'LOCKED', admission: 'COMPLETED' })[alias];
      add(`record${alias}`, 'medical_record', 'med_record_id', { appointment_id: ref(`appointment${alias}`), patient_id: ref(patientAlias), doctor_id: ref('doctor'),
        status: mrStatus, conclusion_type: alias === 'admission' ? 'ADMISSION_REQUIRED' : mrStatus === 'DRAFT' ? null : 'COMPLETED',
        initial_diagnosis: 'Synthetic diagnosis', created_at: time(instant), total_price: alias === 'inProgress' ? 100000 : alias === 'completed' ? 50000 : 0, version_number: 0,
        ...(mrStatus === 'COMPLETED' || mrStatus === 'LOCKED' ? { completed_at: time(instant) } : {}),
        ...(mrStatus === 'LOCKED' ? { locked_at: time(instant) } : {}) });
    }
  }
  add('lab', 'lab_test', 'lab_test_id', { lab_test_name: 'Contract lab', price: 30000, is_active: 1 });
  add('service', 'medical_service', 'med_service_id', { medical_service_name: 'Contract service', price: 20000, is_active: 1 });
  for (const [n, status] of ['NOT_COLLECTED', 'SAMPLE_COLLECTED', 'RESULT_AVAILABLE'].entries()) {
    add(`labRequest${n}`, 'lab_test_request', 'lab_test_request_id', { med_record_id: ref(n === 2 ? 'recordcompleted' : 'recordinProgress'), request_code: `CT18-LAB-${n}`,
      status, payment_status: n ? 'PAID' : 'UNPAID', total_price: 30000, created_at: time(instant), ...(n ? {paid_at:time(instant)} : {}) });
    add(`labItem${n}`, 'lab_test_request_item', null, { lab_test_request_id: ref(`labRequest${n}`), lab_test_id: ref('lab'), snapshot_price: 30000 });
    add(`serviceRequest${n}`, 'medical_service_request', 'med_ser_req_id', { med_record_id: ref(n === 2 ? 'recordcompleted' : 'recordinProgress'), request_code: `CT18-SVC-${n}`,
      status, payment_status: n ? 'PAID' : 'UNPAID', total_price: 20000, created_at: time(instant), ...(n ? {paid_at:time(instant)} : {}) });
    add(`serviceItem${n}`, 'medical_service_request_item', null, { med_ser_req_id: ref(`serviceRequest${n}`), med_service_id: ref('service'), snapshot_price: 20000 });
  }
  add('labResult', 'lab_test_result', 'lab_test_result_id', { lab_test_request_id: ref('labRequest2'), result_data: 'Synthetic lab result', result_date: time('2026-12-01T10:20:30') });
  add('serviceResult', 'medical_service_result', 'med_service_result_id', { med_ser_req_id: ref('serviceRequest2'), result_data: 'Synthetic service result', created_at: time(instant) });
  add('medicine', 'medicine', 'medicine_id', { medicine_name: 'Contract medicine', unit: 'tablet', is_active: 1, selling_price: 1250.50 });
  for (const [n, expiry] of ['2032-02-01', '2032-03-01', '2026-01-01'].entries()) add(`lot${n}`, 'medicine_lot', 'medicine_lot_id', {
    medicine_id: ref('medicine'), lot_number: `CT18-LOT-${n}`, manufacturing_date: day('2025-01-01'), expiry_date: day(expiry), import_date: day(['2026-11-30','2026-12-01','2026-12-02'][n]), quantity: 10 + n,
    import_price: 1000, is_active: 1 });
  for (const [n, owner] of ['completed', 'locked'].entries()) {
    add(`prescription${n}`, 'prescription', 'prescription_id', { med_record_id: ref(`record${owner}`), is_active: 1, note: 'Synthetic prescription', created_at: time(instant) });
    add(`prescriptionDetail${n}`, 'prescription_detail', 'prescription_detail_id', { prescription_id: ref(`prescription${n}`), medicine_id: ref('medicine'), dosage: '1 tablet', frequency: 'Daily', duration: '2 days', quantity: 2 });
  }
  add('admission', 'admission_request', 'admission_id', { patient_id: ref('patientadmission'), med_record_id: ref('recordadmission'), bed_id: ref('bed'), admission_date: day('2026-12-01'), status: 'ADMITTED', total_price: 200000 });
  add('vitals', 'admission_record', 'admission_record_id', { admission_id: ref('admission'), blood_pressure: '120/80', heart_rate: 70, temperature: 36.75, record_date: time('2026-12-01T10:20:30') });
  const owners = [['invoiceAppointment', 'appointment_id', 'appointmentwalkIn', 150000], ['invoiceMR', 'med_record_id', 'recordcompleted', 50000], ['invoicePR', 'prescription_id', 'prescription0', 2501]];
  for (const [index, [alias, key, owner, amount]] of owners.entries()) {
    add(alias, 'payment_record', 'payment_record_id', { [key]: ref(owner), request_code: key === 'appointment_id' ? 'APT-CT180002' : {ref:owner,requestCode:key === 'med_record_id' ? 'MR' : 'PR'}, total_price: amount, received_amount: amount, payment_status: 'PAID', created_at: time(instant), paid_at: time(instant) });
    add(`transaction${alias}`, 'payment_transaction', 'transaction_id', { payment_record_id: ref(alias), transfer_type: 'in', gateway: alias === 'invoiceAppointment' ? 'CASH' : 'SEPAY',
      transfer_amount: index === 2 ? amount - 1 : amount, transaction_date: time(['2026-11-30T23:59:59.999999', '2026-12-01T00:00:00.000000', '2026-12-01T23:59:59.999999'][index]), process_status: 'SUCCESS', content: 'Synthetic contract payment', raw_data: '{}' });
  }
  add('reportAfterBoundary', 'payment_transaction', 'transaction_id', { payment_record_id: ref('invoicePR'), transfer_type: 'in', gateway: 'SEPAY', transfer_amount: 1, transaction_date: time('2026-12-02T00:00:00.000000'), process_status: 'SUCCESS', content: 'Synthetic outside date boundary', raw_data: '{}' });
  add('reportFailed', 'payment_transaction', 'transaction_id', { payment_record_id: ref('invoicePR'), transfer_type: 'in', gateway: 'SEPAY', transfer_amount: 100, transaction_date: time('2026-12-01T12:00:00.000000'), process_status: 'FAILED', content: 'Synthetic failed transaction', raw_data: '{}' });
  add('invoiceOnline', 'payment_record', 'payment_record_id', { appointment_id: ref('appointmentonline'), request_code: 'APT-CT180001', total_price: 150000, received_amount: 0, payment_status: 'UNPAID', created_at: time(instant) });
  add('invoicePRUnpaid', 'payment_record', 'payment_record_id', { prescription_id: ref('prescription1'), request_code: {ref:'prescription1',requestCode:'PR'}, total_price: 2501, received_amount: 0, payment_status: 'UNPAID', created_at: time(instant) });
  for(const name of ['draft','inProgress','locked','admission']) add(`invoiceMR${name}`, 'payment_record','payment_record_id',{
    med_record_id:ref(`record${name}`),request_code:{ref:`record${name}`,requestCode:'MR'},total_price:name==='inProgress'?100000:0,
    received_amount:name==='inProgress'?50000:0,payment_status:name==='inProgress'?'PARTIAL':'UNPAID',created_at:time(instant)
  });
  add('transactionMRPartial','payment_transaction','transaction_id',{payment_record_id:ref('invoiceMRinProgress'),transfer_type:'in',gateway:'CASH',transfer_amount:50000,transaction_date:time('2026-11-29T12:00:00.000000'),process_status:'SUCCESS',content:'Synthetic partial MR payment',raw_data:'{}'});
  // Every paid appointment created through Java owns an invoice/transaction.
  for(const name of ['draft','inProgress','completed','locked','admission']) {
    add(`invoiceAPT${name}`,'payment_record','payment_record_id',{appointment_id:ref(`appointment${name}`),request_code:`APT-CT18${String(appointments.findIndex(([n])=>n===name)+1).padStart(4,'0')}`,total_price:150000,received_amount:150000,payment_status:'PAID',created_at:time(instant),paid_at:time(instant)});
    add(`transactionAPT${name}`,'payment_transaction','transaction_id',{payment_record_id:ref(`invoiceAPT${name}`),transfer_type:'in',gateway:'CASH',transfer_amount:150000,transaction_date:time('2026-11-29T13:00:00.000000'),process_status:'SUCCESS',content:'Synthetic appointment payment',raw_data:'{}'});
  }
  return rows;
}
