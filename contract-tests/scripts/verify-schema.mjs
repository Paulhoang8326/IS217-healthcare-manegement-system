import path from 'node:path';
import assert from 'node:assert/strict';
import {connect,prepare} from './fixtures.mjs';
import {root,runtime,readJson,writeJson} from './common.mjs';
const secrets=prepare();const java=await connect('java',secrets);let oracle;
try {
  const versions=await java.query('SELECT "version" FROM "flyway_schema_history" WHERE "success" = 1 ORDER BY "installed_rank" DESC FETCH FIRST 1 ROWS ONLY');
  const count=await java.query('SELECT COUNT(*) FROM "flyway_schema_history" WHERE "success" = 1 AND "type" = \'SQL\'');
  assert.equal(versions.rows[0][0],'32');assert.equal(count.rows[0][0],31);oracle={version:versions.rows[0][0],migrations:count.rows[0][0]};
}finally{await java.close();}
const local=await connect('local',secrets);let mysql;
try{const migrations=await local.query('SELECT migration FROM migrations ORDER BY id DESC LIMIT 1');const isolation=await local.query('SELECT @@transaction_isolation AS isolation_level');assert.ok(migrations[0].migration.endsWith('use_binary_collation'));assert.equal(isolation[0].isolation_level,'READ-COMMITTED');mysql={lastMigration:migrations[0].migration,isolation:isolation[0].isolation_level};}finally{await local.close();}
writeJson(path.join(root,'reports','fresh-setup.json'),{source:'live-setup-and-database-query',setup:readJson(path.join(runtime,'setup-state.json')),oracle,mysql,build:readJson(path.join(runtime,'build-provenance.json')),pass:true});
console.log('Live Oracle V32/31 migrations and MySQL migration/isolation verified.');
