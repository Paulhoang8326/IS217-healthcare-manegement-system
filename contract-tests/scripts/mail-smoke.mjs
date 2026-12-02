import net from 'node:net';
import path from 'node:path';
import {root,writeJson} from './common.mjs';
let delivered=0;const sockets=new Set();
const server=net.createServer(socket=>{
  sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.write('220 localhost contract18 test sink\r\n');
  let buffer='',dataMode=false;
  socket.on('data',chunk=>{
    buffer+=chunk.toString('utf8');
    while(buffer.includes('\r\n')) {
      const end=buffer.indexOf('\r\n');const line=buffer.slice(0,end);buffer=buffer.slice(end+2);
      if(dataMode){if(line==='.'){delivered++;dataMode=false;socket.write('250 accepted into disposable test sink\r\n');}continue;}
      if(/^EHLO|^HELO/i.test(line))socket.write('250 localhost\r\n');
      else if(/^DATA$/i.test(line)){dataMode=true;socket.write('354 end with dot\r\n');}
      else if(/^QUIT/i.test(line)){socket.end('221 bye\r\n');}
      else socket.write('250 OK\r\n');
    }
  });
});
await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(10218,'127.0.0.1',resolve);});
try {
  const response=await fetch('http://127.0.0.1:18019/api/auth/forgot-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:'doctor@contract18.test'}),signal:AbortSignal.timeout(10000)});
  const body=await response.text();const pass=response.status===200&&delivered===1;
  writeJson(path.join(root,'reports','java-mail-smoke.json'),{source:'live-http-and-local-smtp',observedAt:new Date().toISOString(),status:response.status,body,smtpMessagesAccepted:delivered,pass,scope:'Java SMTP delivered one synthetic message to disposable loopback sink; content/tokens discarded. External provider not verified.'});
  console.log(`Controlled SMTP smoke: ${pass?'PASS':'FAIL'} (${delivered} messages, no content retained)`);if(!pass)process.exitCode=1;
}finally{for(const socket of sockets)socket.destroy();await new Promise(resolve=>server.close(resolve));}
