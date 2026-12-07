import {setTimeout as delay} from 'node:timers/promises';
const target=process.argv[2];if(!['java','local'].includes(target))throw new Error('Expected java|local');
const url=target==='java'?'http://127.0.0.1:18019/api/doctor-schedules':'http://127.0.0.1:18018/up';
let ready=false;
for(let attempt=0;attempt<90;attempt++) {
  try{const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(1000)});const body=await response.text();if(target==='java'?response.status===401&&body==='Missing Authorization Bearer token':response.status===200){ready=true;break;}}catch{}
  await delay(1000);
}
if(!ready)throw new Error(`${target} readiness deadline exceeded`);console.log(`${target} readiness passed`);
