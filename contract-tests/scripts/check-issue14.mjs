import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {root, writeJson, hash} from './common.mjs';

// The container must mount this checkout at /app and have a disposable,
// migrated healthcare_test database. Never run alongside another DB test suite.
const container = process.argv[2];
if (!container || !/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(container)) throw new Error('Usage: node scripts/check-issue14.mjs <test-php-container> [concurrency|modules|shared|payment|pint|phpstan|schedule]');
const dbHostOption=process.argv.slice(3).find(arg=>arg.startsWith('--db-host='));
const dbHost=dbHostOption?.slice('--db-host='.length);
if(dbHost!==undefined&&!/^[a-zA-Z0-9][a-zA-Z0-9_.-]+$/.test(dbHost))throw new Error('Invalid test DB host');
const commands = {
  concurrency:['php','vendor/bin/phpunit','-c','/app/contract-tests/issue14/phpunit.xml'],
  modules:['php','vendor/bin/phpunit','--configuration=/app/contract-tests/issue14/modules.xml'],
  shared:['php','vendor/bin/phpunit','--do-not-cache-result','--testsuite=Shared'],
  payment:['php','vendor/bin/phpunit','--do-not-cache-result','--filter=PaymentApiTest'],
  pint:['php','vendor/bin/pint','--test','app','tests','/app/contract-tests/issue14'],
  phpstan:['php','vendor/bin/phpstan','analyse','--no-progress','--memory-limit=512M','--error-format=json'],
  schedule:['php','artisan','schedule:list','--json'],
};
const selected = process.argv.slice(3).filter(arg=>arg!==dbHostOption);
if (selected.some(s=>!Object.hasOwn(commands,s))) throw new Error('Unknown check');
const out = path.join(root,'reports','issue14');
fs.mkdirSync(out,{recursive:true});
const report = {issue:14, startedAt:new Date().toISOString(), container, source:'actual-docker-exec', checks:[]};
for (const [name,args] of Object.entries(commands).filter(([n])=>!selected.length||selected.includes(n))) {
  const startedAt = new Date().toISOString();
  const argv = ['exec','-e','DB_DATABASE=healthcare_test',...(dbHost?['-e',`DB_HOST=${dbHost}`]:[]),container,...args];
  const result = await new Promise(resolve=>{
    const child = spawn('docker',argv,{cwd:root,windowsHide:true,stdio:['ignore','pipe','pipe']});
    let stdout='',stderr='';
    child.stdout.on('data',chunk=>{stdout+=chunk;});
    child.stderr.on('data',chunk=>{stderr+=chunk;});
    child.on('error',error=>resolve({code:null,stdout,stderr,error:error.code}));
    child.on('close',(code,signal)=>resolve({code,signal,stdout,stderr}));
  });
  const log = `${result.stdout}\n${result.stderr}`;
  fs.writeFileSync(path.join(out,`${name}.log`),log);
  const row = {name, command:['docker',...argv], startedAt, finishedAt:new Date().toISOString(),
    exitCode:result.code, signal:result.signal??null, error:result.error??null, pass:result.code===0, logSha256:hash(log)};
  if (name==='concurrency') {
    const cases = log.split(/\r?\n/).flatMap(line=>{
      const index=line.indexOf('EVIDENCE ');
      return index<0?[]:[JSON.parse(line.slice(index+9))];
    });
    const unique = new Set(cases.map(c=>`${c.scenario}/${c.iteration}`));
    row.cases=cases.length;
    row.expectedCases=33;
    row.pass &&= cases.length===33 && unique.size===33 && cases.every(c=>c.pass && c.barriers.length===1
      && c.barriers[0].holderConnectionId!==c.barriers[0].waiterConnectionId
      && c.observerConnectionId!==c.barriers[0].holderConnectionId && c.observerConnectionId!==c.barriers[0].waiterConnectionId);
    writeJson(path.join(out,'concurrency.json'),{...row, source:'independent-php-processes-and-mysql-readback', cases});
  }
  report.checks.push(row);
  writeJson(path.join(out,`checks${selected.length?'-'+selected.join('-'):''}.json`),report);
  console.log(`${name}: exit=${row.exitCode}, pass=${row.pass}${row.cases!==undefined?`, cases=${row.cases}/${row.expectedCases}`:''}; reports/issue14/${name}.log`);
}
report.finishedAt=new Date().toISOString();
report.pass=report.checks.every(c=>c.pass);
writeJson(path.join(out,`checks${selected.length?'-'+selected.join('-'):''}.json`),report);
if (!report.pass) process.exitCode=1;
