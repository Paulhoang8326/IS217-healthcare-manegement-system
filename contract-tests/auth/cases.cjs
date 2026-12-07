// Cases are shared unchanged by Java capture and PHP replay. Expected responses come from Java.
module.exports = ({jwt, google, accounts}) => {
  const cases = [];
  const add = (id, path, body, options = {}) => cases.push({id, method: 'POST', path: '/api/auth/' + path, body, ...options});
  const token = email => jwt({sub: email});
  const active = 'active@auth29.test';
  const auth = email => ({Authorization: 'Bearer ' + jwt({sub: email, accountId: accounts.find(a => a.email === email).id, roleName: accounts.find(a => a.email === email).role})});
  add('login-active', 'login', {email: active, password: 'JavaPass123'});
  add('login-wrong', 'login', {email: active, password: 'wrong'});
  add('login-missing-account', 'login', {email: 'missing@auth29.test', password: 'wrong'});
  add('login-inactive-first', 'login', {email: 'inactive@auth29.test', password: 'wrong'});
  add('login-google-null-hash', 'login', {email: 'nullhash@auth29.test', password: 'JavaPass123'});
  for (const [path, body] of [
    ['register', {}], ['register', {email: 'bad', password: 'weak'}], ['register', {email: 'a@auth29.test', password: 'weak'}],
    ['login', {}], ['login', {email: 'bad', password: ' '}], ['forgot-password', {}], ['forgot-password', {email: ''}],
    ['forgot-password', {email: null}], ['forgot-password', {email: 'bad'}], ['google', {}], ['google', {idToken: ' '}],
    ['reset-password?token=bad', {}], ['reset-password?token=bad', {newPassword: 'weak', confirmNewPassword: 'weak'}],
    ['change-password', {}], ['change-password', {oldPassword: 'a', newPassword: 'short'}]
  ]) add('validation-' + cases.length, path, body);
  for (const path of ['register', 'login', 'google', 'forgot-password', 'reset-password?token=bad', 'change-password']) {
    for (const raw of ['{', 'null', '[]']) add('parse-' + cases.length, path, undefined, {raw});
  }
  for (const [path, body] of [['register', {email: [], password: 'JavaPass123'}], ['login', {email: active, password: []}],
    ['google', {idToken: []}], ['forgot-password', {email: []}], ['change-password', {oldPassword: [], newPassword: 'a', confirmNewPassword: 'a'}]])
    add('field-type-' + cases.length, path, body);
  add('register-post', 'register', {email: 'post@auth29.test', password: 'JavaPass123', role: 'ADMIN'});
  add('register-duplicate', 'register', {email: 'post@auth29.test', password: 'JavaPass123'});
  add('register-case-sensitive', 'register', {email: 'Post@auth29.test', password: 'JavaPass123'});
  add('verify-post', 'register/verification-email?token=' + token('post@auth29.test'));
  add('verify-again', 'register/verification-email?token=' + token('post@auth29.test'));
  add('register-get', 'register', {email: 'get@auth29.test', password: 'JavaPass123'});
  add('verify-get-html', 'register/verification-email?token=' + token('get@auth29.test'), undefined, {method: 'GET', accept: 'text/html'});
  add('verify-missing-query', 'register/verification-email', {token: token(active)});
  add('verify-empty-token', 'register/verification-email?token=');
  add('verify-invalid-token', 'register/verification-email?token=broken');
  add('verify-expired-token', 'register/verification-email?token=' + jwt({sub: active, exp: Math.floor(Date.now()/1000)-3600}));
  add('verify-missing-account', 'register/verification-email?token=' + token('missing@auth29.test'));
  add('verify-repeated', 'register/verification-email?token=' + token(active) + '&token=other');
  add('reset-required-before-body', 'reset-password', undefined, {raw: '{'});
  add('reset-wrong-confirm', 'reset-password?token=' + token(active), {newPassword: 'NewPass123', confirmNewPassword: 'OtherPass123'});
  add('reset-same-old', 'reset-password?token=' + token(active), {newPassword: 'JavaPass123', confirmNewPassword: 'JavaPass123'});
  add('reset-success', 'reset-password?token=' + token(active), {newPassword: 'NewPass123', confirmNewPassword: 'NewPass123'});
  add('reset-token-reuse', 'reset-password?token=' + token(active), {newPassword: 'AgainPass123', confirmNewPassword: 'AgainPass123'});
  add('login-after-reset', 'login', {email: active, password: 'AgainPass123'});
  add('change-no-auth', 'change-password', {oldPassword: 'AgainPass123', newPassword: 'short', confirmNewPassword: 'short'});
  add('change-invalid-token', 'change-password', {oldPassword: 'AgainPass123', newPassword: 'short', confirmNewPassword: 'short'}, {headers: {Authorization: 'Bearer broken'}});
  for (const role of ['ADMIN', 'PATIENT', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT']) {
    const email = role.toLowerCase() + '@auth29.test';
    add('change-role-' + role, 'change-password', {oldPassword: 'JavaPass123', newPassword: 'short', confirmNewPassword: 'short', email: active}, {headers: auth(email)});
  }
  add('change-old-first', 'change-password', {oldPassword: 'wrong', newPassword: 'a', confirmNewPassword: 'b'}, {headers: auth(active)});
  add('change-confirm', 'change-password', {oldPassword: 'AgainPass123', newPassword: 'a', confirmNewPassword: 'b'}, {headers: auth(active)});
  add('change-same-old', 'change-password', {oldPassword: 'AgainPass123', newPassword: 'AgainPass123', confirmNewPassword: 'AgainPass123'}, {headers: auth(active)});
  add('change-inactive-account', 'change-password', {oldPassword: 'JavaPass123', newPassword: 'a', confirmNewPassword: 'a'}, {headers: auth('inactive@auth29.test')});
  for (const accept of ['*/*', 'text/plain', 'text/html', 'application/json', 'application/vnd.api+json', 'image/png'])
    add('forgot-media-' + accept, 'forgot-password', {email: 'inactive@auth29.test'}, {accept});
  add('forgot-smtp-error-swallowed', 'forgot-password', {email: active}, {smtpFail: true});
  add('register-smtp-error-swallowed', 'register', {email: 'smtp@auth29.test', password: 'JavaPass123'}, {smtpFail: true});
  add('register-nul', 'register', {email: 'nul@auth29.test', password: 'Abc123\0tail'});
  add('verify-nul', 'register/verification-email?token=' + token('nul@auth29.test'));
  add('login-nul', 'login', {email: 'nul@auth29.test', password: 'Abc123\0tail'});
  add('login-nul-truncation-rejected', 'login', {email: 'nul@auth29.test', password: 'Abc123'});
  add('register-73-byte-password', 'register', {email: 'long@auth29.test', password: 'A1' + 'a'.repeat(71)});
  add('google-malformed', 'google', {idToken: 'broken'});
  add('google-one-separator', 'google', {idToken: 'eyJhbGciOiJSUzI1NiJ9.e30'});
  add('google-extra-separator', 'google', {idToken: 'eyJhbGciOiJSUzI1NiJ9.e30.signature.extra'});
  add('google-invalid-signature', 'google', {idToken: google({}, true)});
  for (const claims of [{aud: 'wrong-client'}, {iss: 'https://untrusted.test'}, {exp: Math.floor(Date.now()/1000)-600}, {iat: Math.floor(Date.now()/1000)+86400}])
    add('google-invalid-' + cases.length, 'google', {idToken: google(claims)});
  add('google-create', 'google', {idToken: google({sub: 'google-new', email: 'new-google@auth29.test', name: 'Google Patient'})});
  add('google-create-default-name', 'google', {idToken: google({sub: 'google-default', email: 'default-google@auth29.test'})});
  add('google-id-before-email', 'google', {idToken: google({sub: 'google-existing', email: active, name: 'Ignored'})});
  add('google-link-active-email', 'google', {idToken: google({sub: 'google-link', email: 'link@auth29.test'})});
  add('google-inactive-link-rollback', 'google', {idToken: google({sub: 'google-inactive', email: 'inactive@auth29.test'})});
  add('google-long-name-rollback', 'google', {idToken: google({sub: 'google-rollback', email: 'rollback@auth29.test', name: 'x'.repeat(201)})});
  add('google-unicode-byte-limit-rollback', 'google', {idToken: google({sub: 'google-byte-rollback', email: 'byte-rollback@auth29.test', name: 'ắ'.repeat(67)})});
  add('google-array-audience', 'google', {idToken: google({sub: 'google-array', email: 'array@auth29.test', aud: ['wrong', 'auth-contract-client']})});
  add('google-single-array-audience', 'google', {idToken: google({sub: 'google-only-audience', email: 'only-audience@auth29.test', aud: ['auth-contract-client']})});
  add('register-missing-patient-role', 'register', {email: 'role-missing@auth29.test', password: 'JavaPass123'}, {before: 'role-off', after: 'role-on'});
  add('google-missing-patient-role', 'google', {idToken: google({sub: 'google-no-role', email: 'no-role@auth29.test'})}, {before: 'role-off', after: 'role-on'});

  // Deep review: protocol edges, malformed provider payloads and corrupted stored hashes.
  add('audit-bcrypt-corrupt-rounds', 'login', {email:'bad-hash@auth29.test', password:'JavaPass123\0tail'});
  for (const [id,value] of [['space',' '],['tab','\t'],['unicode-space','\u2003']])
    add('audit-verify-'+id,'register/verification-email?token='+encodeURIComponent(value));
  add('audit-verify-no-subject','register/verification-email?token='+jwt({sub:undefined}));
  add('audit-verify-future-nbf','register/verification-email?token='+jwt({sub:active,nbf:Math.floor(Date.now()/1000)+86400}));
  add('audit-verify-future-iat','register/verification-email?token='+jwt({sub:active,iat:Math.floor(Date.now()/1000)+86400}));
  add('audit-register-brackets','register',{email:'brackets@auth29.test',password:'JavaPass123'});
  add('audit-verify-brackets','register/verification-email?token%5B%5D='+token('brackets@auth29.test'));
  add('audit-register-form','register',{email:'form@auth29.test',password:'JavaPass123'});
  add('audit-verify-urlencoded','register/verification-email',undefined,{raw:'token='+encodeURIComponent(token('form@auth29.test')),headers:{'Content-Type':'application/x-www-form-urlencoded'}});
  add('audit-register-multipart','register',{email:'multipart@auth29.test',password:'JavaPass123'});
  add('audit-verify-multipart','register/verification-email',undefined,{multipart:[['token',token('multipart@auth29.test')]]});
  for (const accept of ['text/plain; charset=UTF-8','application/json; charset=UTF-8','application/problem+json','application/*+json','application/json;q=0.9,text/plain;q=1'])
    add('audit-media-'+cases.length,'forgot-password',{email:active},{accept});
  add('audit-json-dto-unsupported-accept','login',{email:active,password:'AgainPass123'},{accept:'text/plain'});
  add('audit-register-unsupported-accept','register',{email:'media@auth29.test',password:'JavaPass123'},{accept:'image/png'});
  add('audit-register-utf8-email-storage-limit','register',{email:'ắ'.repeat(64)+'@'+'d'.repeat(60)+'.auth29.test',password:'JavaPass123'});
  for (const [id,value] of [['exp-missing',{exp:undefined}],['exp-null',{exp:null}],['iat-missing',{iat:undefined}],['iat-null',{iat:null}],
    ['future-nbf',{nbf:Math.floor(Date.now()/1000)+86400}],['aud-missing',{aud:undefined}],['aud-null',{aud:null}],['aud-empty',{aud:[]}],
    ['email-unverified',{email_verified:false}],['name-null',{name:null}],['name-empty',{name:''}],['name-number',{name:42}],['name-bool',{name:false}],['name-array',{name:['X']}],['name-object',{name:{given:'X'}}]])
    add('audit-google-'+id,'google',{idToken:google({sub:'audit-'+id,email:'audit-'+id+'@auth29.test',...value})});
  for (const [id,header] of [['unknown-kid',{kid:'another-key'}],['missing-kid',{kid:undefined}],['null-kid',{kid:null}],['hs256',{alg:'HS256'}],['none',{alg:'none'}]])
    add('audit-google-'+id,'google',{idToken:google({sub:'audit-'+id,email:'audit-'+id+'@auth29.test'},false,header)});
  add('audit-google-empty-objects','google',{idToken:'e30.e30.'});
  add('audit-google-empty-segments','google',{idToken:'..'});
  for (const [id,accept] of [['vendor','application/vnd.api+json'],['wildcard','application/*'],
    ['charset','application/json; charset=UTF-8'],['fallback','text/html,application/json;q=0.5'],['suffix','application/*+json']])
    add('audit-dto-accept-'+id,'login',{email:active,password:'AgainPass123'},{accept});
  add('audit-bcrypt-corrupt-rounds-native','login',{email:'bad-hash@auth29.test',password:'JavaPass123'});
  for (const [id,sub,email] of [['create','x'.repeat(256),'long-google-id@auth29.test'],
    ['inactive-link','y'.repeat(256),'inactive@auth29.test'],['active-link','z'.repeat(256),'active@auth29.test']])
    add('audit-google-long-id-'+id,'google',{idToken:google({sub,email})});
  add('audit-verify-multipart-array','register/verification-email',undefined,
    {multipart:[['token[]',token('multipart@auth29.test')]]});
  add('audit-verify-multipart-array-query-priority','register/verification-email?token='+token('multipart@auth29.test'),undefined,
    {multipart:[['token[]','broken']]});
  return cases;
};
