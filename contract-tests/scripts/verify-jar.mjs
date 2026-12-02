import fs from 'node:fs';
import path from 'node:path';
import {baseline,runtime,readJson,hash} from './common.mjs';
export function verifyJar(){
  const archive=readJson(path.join(runtime,'baseline-provenance.json'));const build=readJson(path.join(runtime,'build-provenance.json'));
  verifyArtifact(archive,build,fs.readFileSync(path.join(runtime,'java/target/healthcare-backend-0.0.1-SNAPSHOT.jar')));
  return build;
}
export function verifyArtifact(archive,build,jarBytes){
  if(archive.commit!==baseline.commit||build.commit!==baseline.commit||build.archiveSha256!==archive.archiveSha256||build.jarSha256!==hash(jarBytes))throw new Error('JAR is not bound to the verified source build; rebuild required');
}
if(process.argv[1]&&path.basename(process.argv[1])==='verify-jar.mjs'){verifyJar();console.log('Verified source/archive/JAR build chain.');}
