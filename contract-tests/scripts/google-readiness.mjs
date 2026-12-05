import fs from 'node:fs';
import path from 'node:path';
import {root,runtime,readJson,writeJson} from './common.mjs';
const file=path.join(runtime,'google-test.json');const config=fs.existsSync(file)?readJson(file):{};const missing=[];
if(typeof config.clientId!=='string'||!config.clientId.endsWith('.apps.googleusercontent.com'))missing.push('OAuth web client ID/audience in .runtime/google-test.json');
if(config.testAccountConsentConfirmed!==true)missing.push('Dedicated test account and consent confirmation');
try{const payload=JSON.parse(Buffer.from(config.idToken.split('.')[1],'base64url').toString('utf8'));if(payload.aud!==config.clientId||!Number.isSafeInteger(payload.exp)||payload.exp<=Date.now()/1000)throw new Error();}catch{missing.push('Unexpired matching-audience Google ID token in private config (structural check only)');}
if(config.piiSafeCaptureApproved!==true)missing.push('PII-safe positive-smoke capture policy');
const status=missing.length?'blocked':'ready-not-run';
writeJson(path.join(root,'reports','google-integration-status.json'),{source:'configuration-audit',checkedAt:new Date().toISOString(),status,verified:false,negativeFixtures:['empty','malformed'],missingInputs:missing,nextAction:'Restart test backend with configured audience, then explicitly run positive provider smoke. Input readiness never verifies Google signature/login. Do not commit private config or tokens.'});
console.log(`${status.toUpperCase()}: Google positive smoke is NOT verified (${missing.length} missing prerequisites).`);process.exitCode=missing.length?2:0;
