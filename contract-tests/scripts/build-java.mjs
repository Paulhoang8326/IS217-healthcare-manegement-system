import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {spawnSync,execFileSync} from 'node:child_process';
import {baseline,runtime,hash,readJson,writeJson} from './common.mjs';
await import('./verify-baseline.mjs');
const provenance=readJson(path.join(runtime,'baseline-provenance.json'));
const buildDir=path.join(runtime,`build-${crypto.randomUUID()}`);fs.mkdirSync(buildDir,{recursive:true});
execFileSync('tar',['-xf',path.join(runtime,'java-baseline.tar'),'-C',buildDir]);
// The build input is freshly extracted from the verified archive, never an old source directory.
const result=process.platform==='win32'?spawnSync('cmd.exe',['/d','/s','/c','mvnw.cmd -B -DskipTests clean package'],{cwd:buildDir,stdio:'inherit'}):spawnSync('sh',['mvnw','-B','-DskipTests','clean','package'],{cwd:buildDir,stdio:'inherit'});
if(result.status!==0)throw new Error('Pinned Java clean build failed');
const jar=path.join(runtime,'java/target/healthcare-backend-0.0.1-SNAPSHOT.jar');fs.mkdirSync(path.dirname(jar),{recursive:true});fs.copyFileSync(path.join(buildDir,'target/healthcare-backend-0.0.1-SNAPSHOT.jar'),jar);
const version=spawnSync('java',['-version'],{encoding:'utf8'});
writeJson(path.join(runtime,'build-provenance.json'),{commit:baseline.commit,archiveSha256:provenance.archiveSha256,jarSha256:hash(fs.readFileSync(jar)),builtAt:new Date().toISOString(),jdk:(version.stderr||version.stdout).trim(),method:'clean Maven package from freshly extracted pinned git archive'});
console.log('Pinned clean build and JAR digest recorded.');
