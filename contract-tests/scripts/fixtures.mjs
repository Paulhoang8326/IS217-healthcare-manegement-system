import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { baseline, runtime, root, readJson, writeJson, signToken, safeError } from './common.mjs';
import { roles, scenario, date } from '../fixtures/scenario.mjs';

export function prepare() {
  fs.mkdirSync(runtime, { recursive: true });
  const secretFile = path.join(runtime, 'secrets.json');
  if (!fs.existsSync(secretFile)) writeJson(secretFile, {
    password: `Ct18${crypto.randomBytes(12).toString('hex')}`,
    jwt: crypto.randomBytes(32).toString('hex'), sepay: crypto.randomBytes(24).toString('hex'),
    loginPassword: crypto.randomBytes(20).toString('hex'),
  });
  const secrets = readJson(secretFile);
  const googleFile=path.join(runtime,'google-test.json');
  const google=fs.existsSync(googleFile)?readJson(googleFile):{};
  const googleClientId=typeof google.clientId==='string'&&google.clientId.endsWith('.apps.googleusercontent.com')?google.clientId:'contract18.invalid';
  const repo = path.resolve(root, '../../..');
  const repoRoot = fs.existsSync(path.join(repo, 'backend/composer.json')) ? repo : path.resolve(root, '..');
  fs.writeFileSync(path.join(runtime, 'compose.env'), `CONTRACT_REPO_ROOT=${repoRoot.replaceAll('\\', '/')}\nCONTRACT_DB_PASSWORD=${secrets.password}\nCONTRACT_JWT_SECRET=${secrets.jwt}\nCONTRACT_SEPAY_SECRET=${secrets.sepay}\nCONTRACT_GOOGLE_CLIENT_ID=${googleClientId}\n`);
  for (const directory of ['php/cache', 'php/vendor', 'php/storage/app/private', 'php/storage/app/public', 'php/storage/framework/cache/data', 'php/storage/framework/sessions', 'php/storage/framework/views', 'php/storage/logs'])
    fs.mkdirSync(path.join(runtime, directory), { recursive: true });
  // Never load the Java source's example config: all connections are isolated loopback test services.
  const config = {
    'server.port': 18019, 'server.address': '127.0.0.1',
    'spring.datasource.url': 'jdbc:oracle:thin:@//127.0.0.1:15218/XEPDB1',
    'spring.datasource.username': 'CONTRACT18', 'spring.datasource.password': secrets.password,
    'spring.datasource.driver-class-name': 'oracle.jdbc.OracleDriver',
    'spring.jpa.hibernate.ddl-auto': 'none', 'spring.jpa.show-sql': false,
    'spring.flyway.enabled': true, 'spring.flyway.baseline-on-migrate': false,
    'spring.flyway.locations': 'classpath:db/migration', 'spring.flyway.validate-on-migrate': true,
    'spring.mail.host': '127.0.0.1', 'spring.mail.port': 10218, 'spring.mail.username': 'disabled', 'spring.mail.password': 'disabled',
    'spring.mail.from': 'noreply@contract18.test',
    'spring.mail.properties.mail.smtp.connectiontimeout': 1000, 'spring.mail.properties.mail.smtp.timeout': 1000,
    'jwt.secret': secrets.jwt, 'jwt.access-token-expiration-ms': 3600000, 'jwt.verification-token-expiration-ms': 3600000,
    'sepay.webhook-secret': secrets.sepay, 'sepay.account-number': '001800180018',
    'google.client-id': googleClientId, 'appointments.payment-expiry-scan-delay-ms': 86400000,
  };
  fs.writeFileSync(path.join(runtime, 'java.properties'), Object.entries(config).map(([key, value]) => `${key}=${value}`).join('\n') + '\n');
  return secrets;
}

// All tables in reverse foreign-key order. Reset is only available for the fixed, dedicated schemas below.
export const cleanup = ['account_permission', 'role_permission', 'payment_transaction', 'payment_record', 'prescription_detail', 'prescription',
  'admission_record', 'admission_request', 'lab_test_result', 'lab_test_request_item', 'lab_test_request',
  'medical_service_result', 'medical_service_request_item', 'medical_service_request', 'medical_record', 'appointment',
  'doctor_schedule', 'patient_insurance', 'medicine_lot', 'medicine', 'consultation_fee', 'lab_test', 'medical_service',
  'bed', 'room', 'room_type', 'branch', 'doctor', 'administrator', 'receptionist', 'technician', 'pharmacist', 'accountant', 'patient', 'account', 'permission', 'role', 'specialty'];

export async function connect(target, secrets) {
  if (target === 'local') {
    const { default: mysql } = await import('mysql2/promise');
    // Only the fixed loopback disposable test DB; no caller-supplied host/credentials.
    const connection = await mysql.createConnection({ host: '127.0.0.1', port: 13318, database: 'healthcare_contract18', user: 'contract18', password: secrets.password, timezone: 'Z', decimalNumbers: true, allowPublicKeyRetrieval: true });
    const [[identity]] = await connection.query('SELECT DATABASE() AS db');
    if (identity.db !== 'healthcare_contract18') throw new Error('Wrong test database');
    return { query: async (sql, binds = []) => (await connection.execute(sql, binds))[0], commit: () => connection.commit(), rollback: () => connection.rollback(), close: () => connection.end(), begin: () => connection.beginTransaction() };
  }
  if (target !== 'java') throw new Error('Target must be local or java');
  const { default: oracle } = await import('oracledb');
  const connection = await oracle.getConnection({ user: 'CONTRACT18', password: secrets.password, connectString: '127.0.0.1:15218/XEPDB1' });
  const identity = await connection.execute('SELECT USER FROM dual');
  if (identity.rows[0][0] !== 'CONTRACT18') throw new Error('Wrong Oracle test schema');
  return { query: (sql, binds = []) => connection.execute(sql, binds), commit: () => connection.commit(), rollback: () => connection.rollback(), close: () => connection.close(), begin: async () => {} };
}

export async function seed(target) {
  const secrets = prepare();
  const db = await connect(target, secrets);
  const aliases = {};
  const rows = scenario(bcrypt.hashSync(secrets.loginPassword, 10));
  try {
    await db.begin();
    for (const table of cleanup) await db.query(`DELETE FROM ${table}`);
    for (const row of rows) {
      const binds = [];
      const expressions = Object.values(row.values).map(value => {
        let actual = value;
        if (value && typeof value === 'object') {
          if (value.ref) {
            if (!Object.hasOwn(aliases, value.ref)) throw new Error(`Unresolved fixture alias: ${value.ref}`);
            actual = value.requestCode ? `${value.requestCode}-${aliases[value.ref]}` : aliases[value.ref];
          } else actual = value.date ?? value.timestamp;
        }
        binds.push(actual);
        const bind = target === 'java' ? `:${binds.length}` : '?';
        if (value?.date) return target === 'java' ? `TO_DATE(${bind}, 'YYYY-MM-DD')` : bind;
        if (value?.timestamp) return target === 'java' ? `TO_TIMESTAMP(${bind}, 'YYYY-MM-DD"T"HH24:MI:SS${value.timestamp.includes('.') ? '.FF' : ''}')` : `CAST(REPLACE(${bind}, 'T', ' ') AS DATETIME(6))`;
        return bind;
      });
      const sql = `INSERT INTO ${row.table} (${Object.keys(row.values).join(', ')}) VALUES (${expressions.join(', ')})`;
      let result;
      if (target === 'java' && row.pk) {
        const { default: oracle } = await import('oracledb');
        result = await db.query(`${sql} RETURNING ${row.pk} INTO :${binds.length + 1}`, [...binds, { dir: oracle.BIND_OUT, type: oracle.NUMBER }]);
        aliases[row.alias] = result.outBinds[0][0];
      } else {
        result = await db.query(sql, binds);
        if (row.pk) aliases[row.alias] = result.insertId;
      }
    }
    await db.commit();
    writeJson(path.join(runtime, `${target}.aliases.json`), aliases);
    const now = Math.floor(Date.now() / 1000);
    const claims = (role, extra = {}) => ({ sub: `${role.toLowerCase()}@contract18.test`, accountId: aliases[`account${role}`], roleName: role, iat: now, exp: now + 3600, ...extra });
    const values = { baseUrl: target === 'java' ? 'http://127.0.0.1:18019' : 'http://127.0.0.1:18018', target,
      baselineCommit: baseline.commit, fixtureVersion: baseline.fixtureVersion, fixtureReady: 'true', fixtureDate: date,
      ...aliases, fixturePassword: secrets.loginPassword, webhookSecret: secrets.sepay };
    for (const role of roles) values[`token${role}`] = signToken(secrets.jwt, claims(role));
    values.tokenDBOverridesRole = signToken(secrets.jwt, claims('DOCTOR', { roleName: 'ADMIN' }));
    const missingRole = claims('DOCTOR'); delete missingRole.roleName;
    values.tokenNoRoleDB = signToken(secrets.jwt, missingRole);
    values.tokenClaimFallback = signToken(secrets.jwt, claims('DOCTOR', { sub: 'absent@contract18.test', accountId: 2140000001 }));
    values.tokenNoRoleNoDB = signToken(secrets.jwt, { sub: 'absent@contract18.test', accountId: 2140000001, iat: now, exp: now + 3600 });
    const missingId = claims('DOCTOR'); delete missingId.accountId;
    values.tokenMissingAccountId = signToken(secrets.jwt, missingId);
    values.tokenExpired = signToken(secrets.jwt, claims('DOCTOR', { iat: now - 7200, exp: now - 3600 }));
    values.tokenVerification = signToken(secrets.jwt, {sub:'verify@contract18.test',iat:now,exp:now+3600});
    writeJson(path.join(root, 'env', `${target}.json`), { name: `Contract18 ${target} PRIVATE`, _postman_variable_scope: 'environment', values: Object.entries(values).map(([key, value]) => ({ key, value: String(value), enabled: true, type: /token|secret|password/i.test(key) ? 'secret' : 'default' })) });
    writeJson(path.join(runtime, `${target}.fixture-state.json`), { version: baseline.fixtureVersion, target, seededAt: new Date().toISOString(), rows: rows.length, aliases, date, manifestHash: crypto.createHash('sha256').update(JSON.stringify(scenario('<bcrypt>'))).digest('hex') });
    console.log(`Seeded ${rows.length} synthetic rows into ${target}; private environment written (tokens omitted).`);
  } catch (error) { await db.rollback(); throw error; } finally { await db.close(); }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.join(root, 'scripts', 'fixtures.mjs')) {
  try {
    if (process.argv[2] === 'prepare') { prepare(); console.log('Prepared isolated runtime configuration (secrets omitted).'); }
    else if (process.argv[2] === 'seed' && ['local', 'java'].includes(process.argv[3])) await seed(process.argv[3]);
    else throw new Error('Usage: node scripts/fixtures.mjs prepare | seed local|java');
  } catch (error) { console.error(`Fixture operation failed: ${safeError(error)}`); if (error.code?.startsWith('ER_') || error.errorNum) console.error(error.message.replace(/'[^']*'/g, "'<redacted>'")); process.exitCode = 1; }
}
