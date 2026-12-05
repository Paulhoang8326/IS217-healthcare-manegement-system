import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const deadline=Date.now()+300000;
while(Date.now()<deadline) {
  const result=spawnSync(process.execPath,['scripts/oracle-user.mjs'],{encoding:'utf8',timeout:10000});
  if(result.status===0){console.log('Oracle test schema ready');process.exit(0);}
  await delay(2000);
}
throw new Error('Oracle schema readiness deadline exceeded');
