import {roles,ref,day,time} from './scenario.mjs';
export const admissionFixtureVersion='issue19-admission-v1';
export const admissionRoles=[...roles,'NURSE'];
export const admissionStates=['PENDING','ADMITTED','DISCHARGED','CANCELLED'];
export const admissionTransitionAllowed19=(from,to)=>from==='PENDING'?['ADMITTED','CANCELLED'].includes(to):from==='ADMITTED'&&to==='DISCHARGED';
export const admissionScenarios=[
  ...admissionStates.flatMap(from=>admissionStates.map(to=>({key:`transition_${from}_${to}`,state:from,to}))),
  {key:'flow',create:true,conclusion:null},{key:'shared',create:true,bed:'flow'},
  {key:'provided',create:true},{key:'zero',create:true,price:0},{key:'rollback',create:true},
  {key:'cancelOccupied',state:'PENDING',bedStatus:'OCCUPIED'},
  {key:'cancelMaintenance',state:'PENDING',bedStatus:'MAINTENANCE'},
  {key:'busyOccupied',state:'PENDING',bedStatus:'OCCUPIED'},
  {key:'busyMaintenance',state:'PENDING',bedStatus:'MAINTENANCE'},
  {key:'dischargeGuards',state:'ADMITTED'},{key:'oneDay',state:'ADMITTED'},
  ...admissionStates.map(state=>({key:`vitals_${state}`,state,vitals:true})),
  {key:'readNullRoom',state:'PENDING',room:'room'},
];
export function scenarioAdmission19(passwordHash='<bcrypt>'){
  const rows=[],add=(alias,table,pk,values)=>rows.push({alias,table,pk,values});
  add('aRoleNURSE','role','role_id',{role_name:'NURSE'});
  add('aAccountNURSE','account','account_id',{email:'nurse@contract18.test',password_hash:passwordHash,role_id:ref('aRoleNURSE'),is_active:1});
  add('aPatientOther','patient','patient_id',{full_name:'Admission19 other patient',is_active:1});
  add('aRoom','room','room_id',{room_type_id:ref('roomType'),branch_id:ref('branch'),room_code:'CT19-ADMISSION',position:'Admission19 north',floor:2});
  add('aBedMaintenance','bed','bed_id',{room_id:ref('aRoom'),price:1250.5,status:'MAINTENANCE'});
  for(const [i,s]of admissionScenarios.entries()){
    const key=s.key,bedStatus=s.bedStatus??(s.state==='ADMITTED'?'OCCUPIED':'AVAILABLE');
    if(!s.bed)add(`aBed_${key}`,'bed','bed_id',{room_id:ref(s.room??'aRoom'),price:s.price??1250.5,status:bedStatus});
    add(`aApt_${key}`,'appointment','appointment_id',{patient_id:ref('aPatientOther'),doctor_schedule_id:ref('schedule'),queue_num:1000+i,status:'COMPLETED',appointment_code:`APT-A19${String(i).padStart(5,'0')}`,initial_symptoms:'Synthetic admission',visit_reason:'Admission contract19',created_at:time('2026-11-01T10:00:00'),version_number:0,fee_id:ref('fee'),fee_name_snapshot:'Contract fee',fee_price_snapshot:150000,paid_at:time('2026-11-01T10:00:00')});
    add(`aMR_${key}`,'medical_record','med_record_id',{appointment_id:ref(`aApt_${key}`),patient_id:ref('aPatientOther'),doctor_id:ref('doctor'),status:'COMPLETED',conclusion_type:Object.hasOwn(s,'conclusion')?s.conclusion:'COMPLETED',initial_diagnosis:'Synthetic admission diagnosis',created_at:time('2026-11-01T10:00:00'),completed_at:time('2026-11-02T10:00:00'),total_price:0,version_number:0});
    if(!s.create){
      add(`aReq_${key}`,'admission_request','admission_id',{patient_id:ref('aPatientOther'),med_record_id:ref(`aMR_${key}`),bed_id:ref(`aBed_${s.bed??key}`),admission_date:day('2028-02-28'),discharge_date:s.state==='DISCHARGED'?day('2028-03-01'):null,status:s.state,total_price:s.state==='DISCHARGED'?2501:null});
      if(s.vitals)add(`aVitals_${key}`,'admission_record','admission_record_id',{admission_id:ref(`aReq_${key}`),blood_pressure:'120/80',heart_rate:70,temperature:36.75,record_date:time('2026-11-03T10:00:00')});
    }
  }
  return rows;
}
