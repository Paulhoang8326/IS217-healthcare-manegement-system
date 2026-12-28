import fs from 'node:fs';
import path from 'node:path';
import {root,baseline,writeJson} from './common.mjs';
import {roles} from '../fixtures/scenario.mjs';
import {fixture19Version} from '../fixtures/scheduling-appointment.mjs';

export const endpoints = [
  [146,'POST','/api/doctor-schedules',11,'Scheduling create'],
  [147,'POST','/api/doctor-schedules/import',11,'Scheduling import'],
  [148,'GET','/api/doctor-schedules',11,'Scheduling list'],
  [149,'GET','/api/doctor-schedules/{id}',11,'Scheduling detail'],
  [150,'PUT','/api/doctor-schedules/{id}',11,'Scheduling update'],
  [151,'DELETE','/api/doctor-schedules/{id}',11,'Scheduling delete'],
  [152,'POST','/api/appointments',12,'Appointment online'],
  [153,'POST','/api/appointments/walk-in',12,'Appointment walk-in'],
  [154,'GET','/api/appointments/{id}',12,'Appointment detail'],
  [155,'GET','/api/appointments',12,'Appointment list'],
  [156,'POST','/api/appointments/{id}/check-in',12,'Appointment check-in'],
  [157,'POST','/api/appointments/{id}/start',12,'Appointment start'],
  [158,'POST','/api/appointments/{id}/cancel',12,'Appointment cancel'],
  [159,'POST','/api/appointments/{id}/confirm-payment-manual',13,'Appointment manual payment'],
  [160,'POST','/api/appointments/sepay/webhook',13,'Appointment webhook'],
];
const scheduleKeys='doctorScheduleId scheduleDate shift shiftStartTime shiftEndTime maxCapacity currentBookingCount lastQueueNumber note createdAt updatedAt doctorId doctorName specialtyId specialtyName roomId roomCode branchId branchName'.split(' ');
const appointmentKeys='appointmentId patientId patientName doctorScheduleId doctorId doctorName feeId feeName feePrice scheduleDate shift appointmentCode queueNum status initialSymptoms visitReason createdAt updatedAt paidAt paymentExpiresAt expectedPaymentAmount receivedPaymentAmount paymentStatus sepayTransactionId paymentReferenceCode paymentContent checkedInAt cancelledAt roomCode appointmentTime'.split(' ');
const invalidBody='Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';
const denied='You do not have permission to perform this action';
const sd={doctorId:'@doctor',roomId:'@room',scheduleDate:'{{s19Date}}',shift:'MORNING',maxCapacity:50};
const apt={patientId:'@s19Patient_free',doctorScheduleId:'@s19Schedule',initialSymptoms:'Synthetic symptoms',visitReason:'Contract19 booking'};
const walk={...apt,patientId:'@s19Patient_walk',receivedAmount:150000,receiptNumber:'CT19-WALK',note:'Synthetic cash'};
const manual={receiptNumber:'CT19-MANUAL',note:'Synthetic manual'};
const webhook={id:190001,gateway:'SEPAY',transactionDate:'2026-12-01T10:20:30+07:00',accountNumber:'001800180018',content:'APT-C1900004',transferType:'in',transferAmount:150000,referenceCode:'CT19-WEB'};
const raw=body=>typeof body==='string'?body:JSON.stringify(body).replace(/"@(\w+)"/g,'{{$1}}');
const test=(name,code)=>`pm.test(${JSON.stringify(name)},function(){${code}});`;
const eq=(field,value)=>test(field,`pm.expect(pm.response.json()[${JSON.stringify(field)}]).to.eql(${JSON.stringify(value)});`);
const eqVar=(field,alias)=>test(field,`pm.expect(pm.response.json()[${JSON.stringify(field)}]).to.eql(Number(pm.environment.get('${alias}')));`);
const shape=kind=>test(`exact ${kind} DTO, nulls, numeric and date types`, String.raw`const b=pm.response.json();pm.expect(b).to.have.all.keys(${JSON.stringify(kind==='schedule'?scheduleKeys:appointmentKeys)});for(const k of ${JSON.stringify(kind==='schedule'?['doctorScheduleId','doctorId','roomId','maxCapacity','currentBookingCount','lastQueueNumber']:['appointmentId','patientId','doctorScheduleId','doctorId','feeId','feePrice','expectedPaymentAmount','receivedPaymentAmount'])})pm.expect(b[k],k).to.be.a('number');pm.expect(b.scheduleDate).to.match(/^\d{4}-\d{2}-\d{2}$/);pm.expect(b.createdAt).to.match(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/);${kind==='appointment'?"pm.expect(b.appointmentCode).to.match(/^APT-[A-Z0-9]{8}$/);pm.expect(b.appointmentTime).to.eql(b.shift==='MORNING'?'07:00 - 11:00':'13:00 - 17:00');":''}`);

export function build19(today=new Date().toISOString().slice(0,10)) {
  const suites={scheduling:[],appointment:[]}, cases=[];
  function add(ep,suffix,options={}) {
    const def=endpoints.find(x=>x[0]===ep),id=`SA19-${ep}-${suffix}`;
    const status=options.status??200,type=options.type??(status<300?'json':'text');
    const url=options.url??def[2].replace('{id}',options.id??'2140000002');
    const headers=[...(options.token===false?[]:[{key:'Authorization',value:`Bearer {{${options.token??'tokenADMIN'}}}`}]),...(options.headers??[])];
    if(options.body!==undefined)headers.push({key:'Content-Type',value:'application/json'});
    const checks=[test('HTTP status',`pm.expect(pm.response.code).to.eql(${status});`),test('Content-Type',`pm.expect(pm.response.headers.get('Content-Type')).to.match(${type==='json'?'/^application\\/json(?:;|$)/i':'/^text\\/plain(?:;|$)/i'});`)];
    if(options.text!==undefined)checks.push(test('exact Java message',`pm.expect(pm.response.text()).to.eql(pm.variables.replaceIn(${JSON.stringify(options.text)}));`));
    if(options.fields)checks.push(test('exact Java validation map',`pm.expect(pm.response.json()).to.eql(${JSON.stringify(options.fields)});`));
    if(options.prefix)checks.push(test('Java exception prefix',`pm.expect(pm.response.text()).to.match(${options.prefix});`));
    checks.push(...options.tests??[]);
    if(options.save)checks.push(test('bind generated ID for subsequent reads',`const b=pm.response.json();pm.expect(b.${options.save.field}).to.be.a('number').above(0);pm.environment.set('${options.save.alias}',String(b.${options.save.field}));${options.save.code?`pm.environment.set('${options.save.alias}Code',b.appointmentCode);`:''}`));
    const item={id,name:`${id} ${options.name??suffix}`,description:`EP-${ep}; implementation #${def[3]}; test #19. ${options.note??''}`,
      request:{method:def[1],url:`{{baseUrl}}${url}`,header:headers,...(options.body!==undefined?{body:{mode:'raw',raw:raw(options.body)}}:{}),...(options.file?{body:{mode:'formdata',formdata:[{key:'file',type:'file',src:`fixtures/import19/${options.file}`}]}}:{})},
      event:[{listen:'test',script:{type:'text/javascript',exec:checks}}]};
    const suite=options.suite??(ep<152?'scheduling':'appointment');
    suites[suite].push(item);
    cases.push({id,suite,endpoint:`EP-${ep}`,issue:def[3],method:def[1],path:def[2],expectedStatus:status,category:options.category??'business',save:options.save??null,volatile:options.volatile??[],expectedText:options.text??null,note:options.note??''});
  }
  // Non-mutating guard matrix: valid DTOs deliberately reach a missing entity.
  for(const [ep,,url] of endpoints.filter(x=>x[0]!==160)) {
    const scheduling=ep<152,read=[148,149].includes(ep),restricted=[146,147,150,151,153,159].includes(ep);
    const allowed=role=>scheduling?(read?['ADMIN','RECEPTIONIST','DOCTOR','PATIENT'].includes(role):['ADMIN','RECEPTIONIST'].includes(role)):(restricted?['ADMIN','RECEPTIONIST'].includes(role):true);
    const guardBody=ep===146||ep===150?{...sd,doctorId:2140000002}:ep===152?{...apt,patientId:2140000002}:ep===153?{...walk,patientId:2140000002}:ep===159?manual:undefined;
    for(const role of roles) {
      const ok=allowed(role),list=[148,155].includes(ep);
      add(ep,`role-${role}`,{token:`token${role}`,body:guardBody,...(ep===147?{file:'unknown-doctor.xlsx'}:{}),status:ok?(list?200:ep===147?400:404):403,
        ...(ok?(!list&&ep!==147?{text:ep<152?(ep===146?'[SCHED] Không tìm thấy bác sĩ với id: 2140000002':'Không tìm thấy lịch làm việc bác sĩ với id: 2140000002'):ep===152||ep===153?'Patient not found with id: 2140000002':'Appointment not found with id: 2140000002'}:ep===147?{text:'Không tìm thấy bác sĩ đang hoạt động với tên: Missing Doctor ở dòng 2'}:{}):{text:denied}),category:'role'});
    }
    add(ep,'anonymous',{token:false,body:guardBody,...(ep===147?{file:'unknown-doctor.xlsx'}:{}),status:401,text:'Missing Authorization Bearer token',category:'role'});
  }
  for(const ep of [146,150]) {
    const id=ep===150?'{{s19Schedule}}':undefined;
    const fields={doctorId:'Bác sĩ không được để trống',roomId:'Phòng không được để trống',scheduleDate:'Ngày làm việc không được để trống',shift:'Ca làm việc không được để trống',maxCapacity:'Sức chứa tối đa không được để trống'};
    add(ep,'required',{id,body:{},status:400,type:'json',fields,category:'validation'});
    for(const [name,body] of [['malformed','{'],['wrong-type',{...sd,doctorId:'wrong'}],['invalid-date',{...sd,scheduleDate:'2032-02-30'}],['unknown-shift',{...sd,shift:'EVENING'}]])add(ep,name,{id,body,status:400,text:invalidBody,category:'parsing'});
    for(const [name,key,value,message] of [['zero','maxCapacity',0,'Sức chứa tối đa phải lớn hơn 0'],['capacity-max','maxCapacity',100000,'Sức chứa tối đa không được vượt quá 99999'],['note-long','note','x'.repeat(501),'Ghi chú không được vượt quá 500 ký tự'],['past','scheduleDate','2020-01-01','Ngày làm việc không được ở trong quá khứ']])add(ep,name,{id,body:{...sd,[key]:value},status:400,type:'json',fields:{[key]:message},category:'validation'});
    add(ep,'doctor-conflict',{id,body:{...sd,...(ep===150?{shift:'AFTERNOON'}:{})},status:409,text:'Bác sĩ đã có lịch ở ca này trong ngày đã chọn'});
    add(ep,'room-conflict',{id,body:{...sd,doctorId:'@s19DoctorDuplicate',...(ep===150?{shift:'AFTERNOON'}:{})},status:409,text:'Phòng đã được phân công cho bác sĩ khác ở ca này trong ngày đã chọn'});
    add(ep,'missing-room',{id,body:{...sd,roomId:2140000002},status:404,text:'Không tìm thấy phòng với id: 2140000002'});
  }
  add(150,'below-booked',{id:'{{s19Schedule}}',body:{...sd,maxCapacity:15},status:400,text:'Sức chứa tối đa không được nhỏ hơn số lượng đã đặt hiện tại'});
  add(149,'detail',{id:'{{s19Schedule}}',tests:[shape('schedule'),eq('note','contract19-v1'),eq('updatedAt',null),eq('currentBookingCount',17),eq('lastQueueNumber',17)]});
  add(148,'filter-order',{url:'/api/doctor-schedules?date={{s19Date}}',tests:[test('date ASC, enum ordinal then doctor ID',`const b=pm.response.json();pm.expect(b.map(x=>x.doctorScheduleId)).to.eql(['s19Schedule','s19SortDoctor','s19SortAfternoon'].map(x=>Number(pm.environment.get(x))));`)]});
  for(const [name,query,expected] of [['doctor','doctorId={{s19Doctor2}}',['s19SortDoctor']],['room','roomId={{s19Room2}}',['s19SortDoctor']],['range','startDate={{s19Date}}&endDate={{s19Date}}',['s19Schedule','s19SortDoctor','s19SortAfternoon']],['combined','date={{s19Date}}&doctorId={{doctor}}&roomId={{room}}',['s19Schedule','s19SortAfternoon']],['contradictory','date={{s19Date}}&startDate=2032-02-21',[]],['empty','doctorId=2140000002',[]]])add(148,`filter-${name}`,{url:`/api/doctor-schedules?${query}`,tests:[test('exact filtered aliases and order',`pm.expect(pm.response.json().map(x=>x.doctorScheduleId)).to.eql(${JSON.stringify(expected)}.map(x=>Number(pm.environment.get(x))));`)]});
  for(const [ep,url] of [[148,'/api/doctor-schedules?date=no-date'],[149,'/api/doctor-schedules/not-a-number'],[155,'/api/appointments?status=pending'],[154,'/api/appointments/not-a-number']])add(ep,'parameter-parse',{url,status:500,prefix:'/^An unexpected error occurred: /',category:'parsing'});
  add(151,'delete-existing',{id:'{{s19Schedule}}',status:400,text:'Không hỗ trợ xóa lịch làm việc bác sĩ',note:'No 204 success exists in this Java service.'});
  add(149,'after-delete',{id:'{{s19Schedule}}',tests:[eq('note','contract19-v1')]});
  add(146,'create',{body:{...sd,scheduleDate:'2032-02-22',note:'CT19-created',ignored:'discard me'},status:201,tests:[shape('schedule'),eq('note','CT19-created'),eq('updatedAt',null),eq('currentBookingCount',0),eq('lastQueueNumber',0)],save:{alias:'s19CreatedSchedule',field:'doctorScheduleId'},volatile:['createdAt']});
  add(150,'update',{id:'{{s19CreatedSchedule}}',body:{...sd,scheduleDate:'2032-02-22',maxCapacity:60,note:null},tests:[shape('schedule'),eq('maxCapacity',60),eq('note',null)],volatile:['createdAt','updatedAt']});
  add(149,'updated-read',{id:'{{s19CreatedSchedule}}',tests:[shape('schedule'),eq('maxCapacity',60),eq('note',null)],volatile:['createdAt','updatedAt']});
  add(146,'today-inclusive',{body:{...sd,scheduleDate:today,note:'CT19-today'},status:201,tests:[shape('schedule'),eq('scheduleDate',today),eq('currentBookingCount',0),eq('lastQueueNumber',0),eq('updatedAt',null)],save:{alias:'s19CreatedToday',field:'doctorScheduleId'},volatile:['createdAt'],note:'Date boundary is inclusive; explicit UTC anchor matches Java -Duser.timezone=UTC.'});
  add(146,'inactive-doctor-reactivates',{body:{...sd,doctorId:'@doctorInactive',scheduleDate:'2032-02-24'},status:201,tests:[shape('schedule'),eqVar('doctorId','doctorInactive'),eq('updatedAt',null)],save:{alias:'s19CreatedInactive',field:'doctorScheduleId'},volatile:['createdAt'],note:'QN-03: real findDoctorOrThrow reactivates both doctor and linked account; DB checked.'});
  add(146,'account-id-fallback',{body:{...sd,doctorId:'@s19AccountFallback',scheduleDate:'2032-02-25'},status:201,tests:[shape('schedule'),eqVar('doctorId','s19DoctorFallback'),eq('updatedAt',null)],save:{alias:'s19CreatedFallback',field:'doctorScheduleId'},volatile:['createdAt'],note:'Account ID is verified absent as a doctor ID before HTTP; fallback and activation are not inferred from colliding IDs.'});
  add(150,'update-account-id-fallback',{id:'{{s19CreatedFallback}}',body:{...sd,doctorId:'@s19AccountFallback',scheduleDate:'2032-02-25',maxCapacity:45,note:'CT19-fallback-updated'},tests:[shape('schedule'),eqVar('doctorId','s19DoctorFallback'),eq('maxCapacity',45),eq('currentBookingCount',0),eq('lastQueueNumber',0)],volatile:['createdAt','updatedAt']});
  for(const [suffix,file,status,text,prefix] of [
    ['empty','empty.xlsx',400,'File tải lên trống'],['header-only','header-only.xlsx',201],['blank-rows','blank-rows.xlsx',201],
    ['doctor','unknown-doctor.xlsx',400,'Không tìm thấy bác sĩ đang hoạt động với tên: Missing Doctor ở dòng 2'],
    ['room','unknown-room.xlsx',400,'Không tìm thấy phòng với mã: MISSING ở dòng 2'],
    ['date','bad-date.xlsx',400,'Ngày trực không hợp lệ ở dòng 2'],
    ['shift','evening.xlsx',400,'Ca trực không hợp lệ (MORNING, AFTERNOON, EVENING, NIGHT): EVENING ở dòng 2'],
    ['duplicate-doctor','duplicate-doctor.xlsx',400,'Lỗi khi đọc file Excel: Bác sĩ đã có lịch ở ca này trong ngày đã chọn'],
    ['duplicate-room','duplicate-room.xlsx',400,'Lỗi khi đọc file Excel: Phòng đã được phân công cho bác sĩ khác ở ca này trong ngày đã chọn'],
    ['iso-capacity-zero','iso.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
    ['dmy-capacity-zero','dmy.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
    ['excel-date-capacity-zero','excel-date.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
    ['smart-date-capacity-zero','smart-date.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
    ['duplicate-name-capacity-zero','duplicate-name.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
    ['rollback','rollback.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
    ['corrupt','corrupt.xlsx',400,undefined,'/^Lỗi khi đọc file Excel: /'],
  ])add(147,`import-${suffix}`,{file,status,text,prefix,tests:status===201?[test('no imported rows',"pm.expect(pm.response.json()).to.eql({createdCount:0,schedules:[]});")]:suffix!=='corrupt'&&prefix?[test('valid Excel row reaches capacity CHECK',"pm.expect(pm.response.text()).to.include('CHK_SCHEDULE_CAPACITY');")]:[],note:status===400&&prefix?'CHECK max_capacity > 0 prevents valid data rows from succeeding; inspect DB rollback.':''});

  for(const ep of [152,153]) {
    const valid=ep===152?apt:walk;
    const fields={patientId:'Patient id must not be null',doctorScheduleId:'Doctor schedule id must not be null',initialSymptoms:'Initial symptoms must not be blank',visitReason:'Visit reason must not be blank',...(ep===153?{receivedAmount:'Received amount must not be null'}:{})};
    add(ep,'required',{body:{},status:400,type:'json',fields,category:'validation'});
    for(const [name,body] of [['malformed','{'],['wrong-type',{...valid,patientId:'no-id'}],['wrong-date-body',{...valid,doctorScheduleId:[]}]] )add(ep,name,{body,status:400,text:invalidBody,category:'parsing'});
    for(const [key,value,message] of [['initialSymptoms','x'.repeat(4001),'Initial symptoms must not exceed 4000 characters'],['visitReason','x'.repeat(501),'Visit reason must not exceed 500 characters'],['initialSymptoms','   ','Initial symptoms must not be blank']])add(ep,`validation-${key}-${value.length}`,{body:{...valid,[key]:value},status:400,type:'json',fields:{[key]:message},category:'validation'});
    for(const [name,body,status,text] of [
      ['inactive',{patientId:'@patientInactive'},404,'Patient not found with id: {{patientInactive}}'],
      ['missing-schedule',{doctorScheduleId:2140000002},404,'Doctor schedule not found with id: 2140000002'],
      ['missing-fee',{feeId:2140000002},404,'Consultation fee not found with id: 2140000002'],
      ['inactive-fee',{feeId:'@feeInactive'},400,'Consultation fee is inactive'],
      ['active-appointment',{patientId:'@patient'},400,'Patient already has an active appointment'],
      ['full',{doctorScheduleId:'@s19Full'},400,'Doctor schedule is full'],
      ['past',{doctorScheduleId:'@s19Past'},400,'Doctor schedule has expired'],
    ])add(ep,name,{body:{...valid,...body},status,text});
  }
  for(const [name,key,value,message] of [['zero','receivedAmount',0,'Received amount must be greater than zero'],['negative','receivedAmount',-1,'Received amount must be greater than zero'],['receipt-long','receiptNumber','x'.repeat(101),'Receipt number must not exceed 100 characters'],['note-long','note','x'.repeat(1001),'Note must not exceed 1000 characters']])add(153,name,{body:{...walk,[key]:value},status:400,type:'json',fields:{[key]:message},category:'validation'});
  for(const amount of [149999,150001])add(153,`amount-${amount}`,{body:{...walk,receivedAmount:amount},status:400,text:'Received amount must match consultation fee amount'});
  add(154,'snapshot',{id:'{{s19Apt_manual}}',tests:[shape('appointment'),eq('feeName','Historical fee'),eq('feePrice',150000),eqVar('feeId','s19Fee'),eq('receivedPaymentAmount',0),eq('paidAt',null),eq('checkedInAt',null),eq('cancelledAt',null),eq('paymentStatus','UNPAID')]});
  for(const [suffix,query] of [['patient','patientId={{s19Patient_manual}}'],['doctor','doctorId={{doctor}}&patientId={{s19Patient_manual}}'],['schedule','doctorScheduleId={{s19Schedule}}&patientId={{s19Patient_manual}}'],['status','patientId={{s19Patient_manual}}&status=PENDING']])add(155,`filter-${suffix}`,{url:`/api/appointments?${query}`,tests:[test('one matching appointment',"const b=pm.response.json();pm.expect(b).to.have.length(1);pm.expect(b[0].appointmentId).to.eql(Number(pm.environment.get('s19Apt_manual')));")]});
  add(155,'filter-and',{url:'/api/appointments?patientId={{s19Patient_manual}}&status=CONFIRMED',tests:[test('AND filters',"pm.expect(pm.response.json()).to.eql([]);")]});
  add(155,'descending',{url:'/api/appointments?doctorScheduleId={{s19Schedule}}',tests:[test('exact createdAt DESC',"const b=pm.response.json();pm.expect(b).to.have.length(17);pm.expect(b.map(x=>x.createdAt)).to.eql(b.map(x=>x.createdAt).slice().sort().reverse());")]});
  for(const [ep,suffix,name,message] of [[156,'pending','manual','Only confirmed appointments can be checked in'],[157,'pending','manual','Only checked-in appointments can be started'],[158,'confirmed','confirmed','Paid appointments cannot be cancelled'],[158,'checked','checked','Paid appointments cannot be cancelled'],[158,'progress','progress','Paid appointments cannot be cancelled'],[158,'completed','completed','Paid appointments cannot be cancelled'],[158,'cancelled','cancelled','Appointment is already cancelled'],[158,'expired','paymentExpired','Only pending appointments can be cancelled']])add(ep,`state-${suffix}`,{id:`{{s19Apt_${name}}}`,status:400,text:message,category:'state'});
  add(152,'online',{body:{...apt,patientId:'@s19Patient_online',ignoredField:true},status:201,tests:[shape('appointment'),eq('status','PENDING'),eq('paymentStatus','UNPAID'),eq('feePrice',150000),eq('feeName','Contract fee'),eq('queueNum',18),eq('receivedPaymentAmount',0),eq('paidAt',null),eq('checkedInAt',null),eq('cancelledAt',null),test('thirty minute reservation',"const b=pm.response.json();const delta=Date.parse(b.paymentExpiresAt+'Z')-Date.parse(b.createdAt+'Z');pm.expect(delta).to.be.within(1799000,1801000);")],save:{alias:'s19CreatedOnline',field:'appointmentId',code:true},volatile:['createdAt','paymentExpiresAt'],category:'lifecycle'});
  add(158,'cancel-online',{id:'{{s19CreatedOnline}}',tests:[shape('appointment'),eq('status','CANCELLED'),eq('paymentStatus','UNPAID')],volatile:['createdAt','paymentExpiresAt','cancelledAt'],category:'lifecycle'});
  add(158,'cancel-repeat',{id:'{{s19CreatedOnline}}',status:400,text:'Appointment is already cancelled',category:'lifecycle'});
  add(149,'cancel-releases-slot',{id:'{{s19Schedule}}',tests:[eq('currentBookingCount',17),eq('lastQueueNumber',18)],volatile:['updatedAt'],category:'lifecycle',suite:'appointment'});
  add(152,'foreign-specialty-fee',{body:{...apt,patientId:'@s19Patient_foreignFee',feeId:'@s19Fee'},status:201,tests:[shape('appointment'),eqVar('feeId','s19Fee'),eq('feePrice',175000),eq('feeName','Changed current fee')],save:{alias:'s19CreatedForeignFee',field:'appointmentId',code:true},volatile:['createdAt','paymentExpiresAt'],note:'Explicit feeId does not enforce doctor specialty.'});
  add(153,'walk-in',{body:walk,status:201,token:'tokenRECEPTIONIST',tests:[shape('appointment'),eq('status','CHECKED_IN'),eq('paymentStatus','PAID'),eq('paymentExpiresAt',null),eq('expectedPaymentAmount',150000),eq('receivedPaymentAmount',150000),test('paid and checked-in time equal',"const b=pm.response.json();pm.expect(b.paidAt).to.eql(b.checkedInAt);")],save:{alias:'s19CreatedWalk',field:'appointmentId',code:true},volatile:['createdAt','paidAt','checkedInAt'],category:'lifecycle'});
  add(157,'walk-start',{id:'{{s19CreatedWalk}}',token:'tokenPATIENT',tests:[shape('appointment'),eq('status','IN_PROGRESS')],volatile:['createdAt','paidAt','checkedInAt'],category:'lifecycle'});
  add(159,'required',{id:'{{s19Apt_manual}}',body:{},status:400,type:'json',fields:{receiptNumber:'Receipt number is required'},category:'validation'});
  add(159,'malformed',{id:'{{s19Apt_manual}}',body:'{',status:400,text:invalidBody,category:'parsing'});
  for(const [key,value,message] of [['receiptNumber','x'.repeat(101),'Receipt number must not exceed 100 characters'],['receiptNumber','   ','Receipt number is required'],['note','x'.repeat(501),'Note must not exceed 500 characters']])add(159,`validation-${key}-${value.length}`,{id:'{{s19Apt_manual}}',body:{...manual,[key]:value},status:400,type:'json',fields:{[key]:message},category:'validation'});
  for(const [suffix,name,message] of [['confirmed','confirmed','Appointment is already confirmed'],['checked','checked','Only pending appointments can be confirmed for payment'],['past','past','Doctor schedule has expired'],['no-invoice','noInvoice','Appointment payment record not found for appointment id: {{s19Apt_noInvoice}}']])add(159,suffix,{id:`{{s19Apt_${name}}}`,body:manual,status:name==='noInvoice'?404:400,text:message,category:'state'});
  for(const name of ['manual','manualExpired'])add(159,`pay-${name}`,{id:`{{s19Apt_${name}}}`,body:{...manual,receiptNumber:`CT19-${name}`,receivedAmount:1},token:'tokenRECEPTIONIST',tests:[shape('appointment'),eq('status','CONFIRMED'),eq('paymentStatus','PAID'),eq('receivedPaymentAmount',150000),eq('paymentReferenceCode',`CT19-${name}`),eq('paymentContent','Manual payment confirmed at counter'),eq('cancelledAt',null)],volatile:['paidAt'],category:'lifecycle',note:'Manual ignores receivedAmount and does not check paymentExpiresAt.'});
  add(156,'check-in',{id:'{{s19Apt_manual}}',token:'tokenPHARMACIST',tests:[shape('appointment'),eq('status','CHECKED_IN')],volatile:['paidAt','checkedInAt'],category:'lifecycle'});
  add(157,'start',{id:'{{s19Apt_manual}}',token:'tokenTECHNICIAN',tests:[shape('appointment'),eq('status','IN_PROGRESS')],volatile:['paidAt','checkedInAt'],category:'lifecycle'});
  const web=(suffix,body={},opts={})=>add(160,suffix,{token:false,headers:[{key:'X-Secret-Key',value:'{{webhookSecret}}'}],body:{...webhook,...body},...opts});
  web('anonymous-missing-secret',{}, {headers:[],status:400,text:'Invalid SePay webhook secret',category:'role'});
  web('bad-secret',{}, {headers:[{key:'X-Secret-Key',value:'wrong'}],status:400,text:'Invalid SePay webhook secret'});
  web('header-precedence',{}, {headers:[{key:'X-Secret-Key',value:'wrong'},{key:'Authorization',value:'Apikey {{webhookSecret}}'}],status:400,text:'Invalid SePay webhook secret'});
  web('lowercase-apikey',{}, {headers:[{key:'Authorization',value:'apikey {{webhookSecret}}'}],status:400,text:'Invalid SePay webhook secret'});
  for(const [suffix,body,text] of [['outgoing',{transferType:'out'},'Only incoming transfers can confirm appointments'],['missing-type',{transferType:null},'Only incoming transfers can confirm appointments'],['wrong-account',{accountNumber:'wrong'},'Webhook account number does not match configured SePay account'],['zero',{transferAmount:0},'Webhook transfer amount must be greater than zero'],['negative',{transferAmount:-1},'Webhook transfer amount must be greater than zero'],['null-amount',{transferAmount:null},'Webhook transfer amount must be greater than zero'],['no-code',{content:'nothing',description:null,code:null},'Appointment code was not found in SePay webhook payload'],['short-code',{content:'APT-ABC'},'Appointment code was not found in SePay webhook payload'],['expired',{content:'APT-C1900003'},'Appointment payment reservation has expired']])web(suffix,body,{status:400,text});
  for(const amount of [149999,150001])web(`wrong-amount-${amount}`,{transferAmount:amount},{status:400,text:'Transfer amount does not match expected appointment amount: 150000'});
  web('missing-apt',{content:'APT-ZZZZZZZZ'},{status:404,text:'Appointment not found with code: APT-ZZZZZZZZ'});
  web('missing-dk',{content:'DK2140000002'},{status:404,text:'Appointment not found with ID: 2140000002'});
  web('invalid-body',{}, {body:'{',status:400,text:invalidBody,category:'parsing'});
  const webCheck=(alias,code)=>[test('exact webhook DTO',"pm.expect(pm.response.json()).to.have.all.keys('success','appointmentId','appointmentCode');"),eq('success',true),eqVar('appointmentId',alias),eq('appointmentCode',code)];
  for(const [suffix,name,body,headers] of [
    ['apt','webApt',{},undefined],
    ['dk','webDk',{id:190002,content:'DK{{s19Apt_webDk}}',transferType:'IN'},[{key:'Authorization',value:'Apikey {{webhookSecret}}'}]],
    ['description','webDescription',{id:190003,content:'nothing',description:'apt-c1900006'},undefined],
    ['code','webCode',{id:190004,content:null,code:' apt-c1900007 '},undefined],
    ['raw-header','webRawHeader',{id:190005,content:'APT-C1900008',transactionDate:'invalid'},[{key:'Authorization',value:'{{webhookSecret}}'}]],
    ['blank-header','webBlankHeader',{id:190006,content:'APT-C1900009',gateway:'   '},[{key:'X-Secret-Key',value:' '},{key:'Authorization',value:'Apikey {{webhookSecret}}'}]],
    ['null-id','webNullId',{id:null,content:'APT-C1900010'},undefined],
  ])web(`pay-${suffix}`,body,{...(headers?{headers}:{}),tests:webCheck(`s19Apt_${name}`,`APT-C19${String(['manual','manualExpired','webExpired','webApt','webDk','webDescription','webCode','webRawHeader','webBlankHeader','webNullId'].indexOf(name)+1).padStart(5,'0')}`),category:'lifecycle'});
  web('replay',{content:'APT-UNKNOWNX',transferAmount:1}, {tests:webCheck('s19Apt_webApt','APT-C1900004'),note:'Duplicate transaction returns original appointment before owner/code/amount resolution.'});
  web('replay-invalid-transfer',{transferType:'out'},{status:400,text:'Only incoming transfers can confirm appointments'});
  for(const [owner,alias] of [['MR','recordcompleted'],['PR','prescription0']]) {
    web(`dispatch-${owner}`,{id:owner==='MR'?190101:190102,content:`${owner}-{{${alias}}}`,transferAmount:owner==='MR'?50000:2501},{tests:[test('exact owner routing',`const b=pm.response.json();pm.expect(b).to.have.all.keys('success','${owner==='MR'?'medicalRecordId':'prescriptionId'}','requestCode');pm.expect(b.success).to.eql(true);pm.expect(b.${owner==='MR'?'medicalRecordId':'prescriptionId'}).to.eql(Number(pm.environment.get('${alias}')));pm.expect(b.requestCode).to.eql('${owner}-'+pm.environment.get('${alias}'));`)],note:'Already PAID owner proves real cross-module dispatch; PHP pending #44 if Payment service absent.'});
  }
  web('dispatch-priority',{id:190103,content:'PR-{{prescription0}} MR-{{recordcompleted}} APT-C1900004'},{tests:[test('MR priority inside same field',"pm.expect(pm.response.json().medicalRecordId).to.eql(Number(pm.environment.get('recordcompleted')));")]});
  web('cross-owner-duplicate',{id:190001,content:'MR-{{recordcompleted}}'},{tests:[eq('medicalRecordId',0),eq('requestCode','APT-C1900004'),eq('success',true)],note:'Cross-owner duplicate returns appointment invoice; controller maps null MR ID to 0.'});
  for(const [owner,alias,amount,id] of [['MR','s19Record',50000,190201],['PR','prescription1',2501,190202]]) {
    const field=owner==='MR'?'medicalRecordId':'prescriptionId';
    for(const replay of [false,true])web(`dispatch-pay-${owner}${replay?'-replay':''}`,{id,content:`${owner}-{{${alias}}}`,transferAmount:amount},{tests:[test('real owner payment and replay DTO',`const b=pm.response.json();pm.expect(b).to.have.all.keys('success','${field}','requestCode');pm.expect(b.success).to.eql(true);pm.expect(b.${field}).to.eql(Number(pm.environment.get('${alias}')));pm.expect(b.requestCode).to.eql('${owner}-'+pm.environment.get('${alias}'));`)],category:'lifecycle',note:'Synthetic webhook through real Payment service, with invoice/transaction DB readback; #44 dependency on PHP.'});
  }
  web('content-before-description',{id:190001,content:'APT-C1900004',description:'MR-{{recordcompleted}}'}, {tests:webCheck('s19Apt_webApt','APT-C1900004')});
  for(const [name,items] of Object.entries(suites)) {
    const collection={info:{name:`Issue 19 ${name}`,description:`Pinned Java ${baseline.commit}; additive ${fixture19Version}; #14/#48 reuse these cases.`,schema:'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'},event:[{listen:'prerequest',script:{type:'text/javascript',exec:[
      "if(!/^http:\\/\\/(127\\.0\\.0\\.1|localhost):1801[89]$/.test(pm.environment.get('baseUrl')||''))throw new Error('Dedicated loopback contract18 origin required');",
      `if(pm.environment.get('fixtureVersion')!=='${baseline.fixtureVersion}'||pm.environment.get('s19FixtureVersion')!=='${fixture19Version}'||pm.environment.get('fixtureReady')!=='true')throw new Error('Seed #18 plus #19 fixture before running');`,
    ]}}],item:items};
    writeJson(path.join(root,'collections',`${name}.postman_collection.json`),collection);
  }
  writeJson(path.join(root,'scheduling-appointment-cases.json'),{baselineCommit:baseline.commit,fixtureExtension:fixture19Version,schedulingToday:today,scope:'15 of 49 endpoints in #19; scheduler/concurrency acceptance tracked separately in #14/#46/#48',endpoints:endpoints.map(([n,method,url,issue])=>({id:`EP-${n}`,method,path:url,implementationIssue:issue})),cases});
  const matrix=['# #19 — Scheduling / Appointment matrix','',`Java baseline: \`${baseline.commit}\`. 15 primary endpoints in this part; all-part coverage is 49/49; PHP parity/integration pending.`,'','| Endpoint | Method / path | Implementation | Cases |','|---|---|---|---|'];
  for(const [n,m,u,issue]of endpoints)matrix.push(`| EP-${n} | ${m} \`${u}\` | #${issue} | ${cases.filter(c=>c.endpoint===`EP-${n}`).map(c=>`\`${c.id}\``).join(', ')} |`);
  matrix.push('','Case definitions, expected statuses, categories and notes: [scheduling-appointment-cases.json](scheduling-appointment-cases.json).','No optimistic version field is added to DTOs. Stale version/race/expiry execution is integration acceptance in #14/#46/#48, not simulated HTTP success here.','DELETE-existing has no success path. Import with valid data reaches capacity=0 CHECK failure; header-only / blank rows can return 201 with zero imports.','');
  fs.writeFileSync(path.join(root,'SCHEDULING_APPOINTMENT_MATRIX.md'),matrix.join('\n'));
  return {suites,cases};
}
if(process.argv[1]&&path.resolve(process.argv[1])===path.join(root,'scripts','build-scheduling-appointment.mjs')) {
  const {suites,cases}=build19();console.log(`Built ${cases.length} #19 cases: ${Object.entries(suites).map(([k,v])=>`${k}=${v.length}`).join(', ')}.`);
}
