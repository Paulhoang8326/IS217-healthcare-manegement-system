import oracle from 'oracledb';
import { prepare } from './fixtures.mjs';
import { safeError } from './common.mjs';
// Fixed loopback port + dedicated schema. No remote database reset or DROP USER.
const secrets = prepare();
let connection;
try {
  connection = await oracle.getConnection({ user: 'SYSTEM', password: secrets.password, connectString: '127.0.0.1:15218/XEPDB1' });
  const result = await connection.execute("SELECT username FROM all_users WHERE username = 'CONTRACT18'");
  if (!result.rows.length) {
    await connection.execute(`CREATE USER CONTRACT18 IDENTIFIED BY "${secrets.password}" DEFAULT TABLESPACE USERS QUOTA UNLIMITED ON USERS`);
  }
  // Idempotent even if a previous setup stopped after CREATE USER committed.
  await connection.execute('GRANT CREATE SESSION, CREATE TABLE, CREATE SEQUENCE, CREATE VIEW TO CONTRACT18');
  console.log('Dedicated Oracle schema CONTRACT18 is ready.');
} catch (error) { console.error(`Oracle schema setup failed: ${safeError(error)}`); process.exitCode = 1; }
finally { if (connection) await connection.close(); }
