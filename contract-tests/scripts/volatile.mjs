import crypto from 'node:crypto';
import {exactJson} from './snapshot.mjs';
// Explicit policy projection before secret redaction. Unknown fields/claims remain visible.
export function projectValue(value,rule,context){
  const now=context.nowSeconds??Math.floor(Date.now()/1000);
  if(rule.kind==='jwt'){
    if(typeof value!=='string')throw new Error('JWT must be a string');
    const parts=value.split('.');if(parts.length!==3)throw new Error('Malformed JWT');
    const header=JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8'));
    if(header.alg!=='HS256'||Object.hasOwn(header,'crit'))throw new Error('JWT algorithm/header not allowed');
    const signature=crypto.createHmac('sha256',crypto.createHash('sha256').update(context.jwtSecret).digest()).update(parts[0]+'.'+parts[1]).digest();
    const actual=Buffer.from(parts[2],'base64url');if(actual.length!==signature.length||!crypto.timingSafeEqual(actual,signature))throw new Error('Invalid JWT signature');
    const text=Buffer.from(parts[1],'base64url').toString('utf8');const claims=JSON.parse(text);
    if(!Number.isSafeInteger(claims.iat)||!Number.isSafeInteger(claims.exp)||claims.exp-claims.iat!==rule.ttlSeconds||Math.abs(claims.iat-now)>(rule.clockSkewSeconds??10)||claims.exp<=now)throw new Error('JWT iat/exp/TTL outside policy');
    if(Object.hasOwn(claims,'nbf')&&(!Number.isSafeInteger(claims.nbf)||claims.nbf>now))throw new Error('JWT is not yet valid');
    for(const [key,expected]of Object.entries(rule.claims??{}))if(claims[key]!==expected)throw new Error(`JWT claim mismatch: ${key}`);
    const safe=exactJson(text);
    if(rule.accountAlias){if(!Number.isSafeInteger(claims.accountId)||claims.accountId!==context.aliases[rule.accountAlias])throw new Error('JWT account alias mismatch');safe.accountId={$fixture:rule.accountAlias,type:'number'};}
    safe.iat={$time:'within-capture-window'};safe.exp={$ttlSeconds:rule.ttlSeconds};
    return {$verifiedJwt:{header,claims:safe}};
  }
  if(rule.kind==='timestampNow'){
    if(typeof value!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?$/.test(value))throw new Error('Invalid local timestamp');
    const wholeSecond=value.slice(0,19),fraction=value.split('.')[1]??'';
    const milliseconds=Date.parse(wholeSecond+'Z');
    if(!Number.isFinite(milliseconds))throw new Error('Invalid timestamp calendar date');
    // Date only validates the calendar; preserve all 1..9 fractional digits for comparisons.
    const nanoseconds=BigInt(milliseconds)*1000000n+BigInt(fraction.padEnd(9,'0'));
    const nowNanoseconds=BigInt(Math.round(now*1e6))*1000n;
    const skewNanoseconds=BigInt(Math.round((rule.clockSkewSeconds??10)*1e9));
    const delta=nanoseconds-nowNanoseconds;
    if(delta>skewNanoseconds||delta< -skewNanoseconds)throw new Error('Timestamp outside capture window');
    // Calendar round-trip catches February 30 and other JS date rollovers.
    if(new Date(milliseconds).toISOString().slice(0,19)!==value.slice(0,19))throw new Error('Invalid timestamp calendar date');
    const times=context.timeBindings??=new Map();
    if(rule.notBefore&&(!times.has(rule.notBefore)||nanoseconds<times.get(rule.notBefore)))throw new Error('Timestamp relationship/order violated');
    if(rule.binding)times.set(rule.binding,nanoseconds);
    return {$now:{fractionDigits:(value.split('.')[1]??'').length,zone:'local',...(rule.binding?{binding:rule.binding}:{})}};
  }
  if(rule.kind==='uuid'||rule.kind==='requestCode'){
    if(typeof value!=='string')throw new Error('Generated code must remain a string');
    if(rule.kind==='uuid'&&!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value))throw new Error('Invalid UUID v4');
    if(rule.kind==='requestCode'){
      if(rule.alias){if(!/^[A-Z]+$/.test(rule.prefix)||!Object.hasOwn(context.aliases,rule.alias)||!Number.isSafeInteger(context.aliases[rule.alias])||context.aliases[rule.alias]<=0||value!==`${rule.prefix}-${context.aliases[rule.alias]}`)throw new Error('Request code does not match fixture owner');return {$requestCode:{prefix:rule.prefix,alias:rule.alias}};}
      if(!/^[A-Z]+$/.test(rule.prefix)||!Number.isInteger(rule.length)||!new RegExp(`^${rule.prefix}-[A-Z0-9]{${rule.length}}$`).test(value))throw new Error('Generated request code violates whitelist format');
    }
    if(!rule.binding)throw new Error('Generated value requires explicit relationship binding');
    const bindings=context.bindings??=new Map();if(bindings.has(rule.binding)&&bindings.get(rule.binding)!==value)throw new Error('Generated-value relationship changed');bindings.set(rule.binding,value);
    return {$generated:{kind:rule.kind,binding:rule.binding}};
  }
  throw new Error('Unsupported volatile projection');
}
export function projectResponse(response,rules,context){
  const result=structuredClone(response);
  // A missing/unported endpoint must retain its actual error response, not become a fake transport failure.
  if(response.status<200||response.status>=300)return result;
  for(const rule of rules.filter(rule=>['jwt','timestampNow','uuid','requestCode'].includes(rule.kind))){
    if(!rule.path.startsWith('/body/'))throw new Error('Volatile rules require an explicit body pointer');
    const keys=rule.path.slice(1).split('/').map(x=>x.replaceAll('~1','/').replaceAll('~0','~'));let node=result;
    for(const key of keys.slice(0,-1)){if(!node||!Object.hasOwn(node,key))throw new Error('Volatile path missing');node=node[key];}
    const key=keys.at(-1);if(!node||!Object.hasOwn(node,key))throw new Error('Volatile value missing');
    node[key]=projectValue(node[key],rule,context);
  }
  return result;
}
