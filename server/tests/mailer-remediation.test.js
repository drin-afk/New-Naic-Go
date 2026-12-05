process.env.NODE_ENV='test';
const {test,before,after}=require('node:test'),assert=require('node:assert/strict'),net=require('node:net');
const env=require('../src/config/env');
let server,sendMail,rejectRecipient=false,commands=[],message='',sockets=new Set();
before(async()=>{
  server=net.createServer(socket=>{
    sockets.add(socket);socket.on('close',()=>sockets.delete(socket));socket.setEncoding('utf8');socket.write('220 synthetic.test ESMTP\r\n');
    let pending='',data=false;
    socket.on('data',chunk=>{pending+=chunk;let i;while((i=pending.indexOf('\r\n'))>=0){const line=pending.slice(0,i);pending=pending.slice(i+2);
      if(data){if(line==='.'){data=false;socket.write('250 queued synthetic message\r\n');}else message+=line+'\n';continue;}
      commands.push(line);
      if(/^EHLO/.test(line))socket.write('250-synthetic.test\r\n250 SIZE 1048576\r\n');
      else if(/^RCPT/.test(line))socket.write(rejectRecipient?'550 synthetic recipient refused\r\n':'250 accepted\r\n');
      else if(line==='DATA'){data=true;socket.write('354 end with dot\r\n');}
      else if(line==='QUIT'){socket.end('221 bye\r\n');}else socket.write('250 ok\r\n');
    }});
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  Object.assign(env.smtp,{host:'127.0.0.1',port:server.address().port,secure:false,user:'',password:'',from:'NaicGo <sender@example.test>'});
  ({sendMail}=require('../src/shared/utils/mailer'));
});
after(async()=>{for(const s of sockets)s.destroy();await new Promise(resolve=>server.close(resolve));});
test('NG-012/017 patched Nodemailer delivers expected envelope and composition to an isolated SMTP fixture',async()=>{
  assert.equal(await sendMail({to:'recipient@example.test',subject:'Synthetic verification',text:'Synthetic reset link token=DO_NOT_LOG',html:'<p>Synthetic only</p>'}),true);
  assert.ok(commands.includes('MAIL FROM:<sender@example.test>'));assert.ok(commands.includes('RCPT TO:<recipient@example.test>'));
  assert.match(message,/Subject: Synthetic verification/);assert.match(message,/Synthetic reset link token=DO_NOT_LOG/);assert.match(message,/Synthetic only/);
});
test('NG-017 SMTP rejection returns failure and logs only sanitized operational metadata',async()=>{
  rejectRecipient=true;const original=console.error,logs=[];console.error=(...args)=>logs.push(args);
  try{assert.equal(await sendMail({to:'private@example.test',subject:'Secret subject',text:'token=DO_NOT_LOG'}),false);}finally{console.error=original;rejectRecipient=false;}
  assert.match(JSON.stringify(logs),/delivery_failed/);assert.doesNotMatch(JSON.stringify(logs),/private@|Secret subject|DO_NOT_LOG/);
});
test('NG-017 missing SMTP never prints recipients, links or tokens',async()=>{
  const mod=require.resolve('../src/shared/utils/mailer');delete require.cache[mod];env.smtp.host='';
  const original=console.warn,logs=[];console.warn=(...args)=>logs.push(args);
  try{assert.equal(await require(mod).sendMail({to:'private@example.test',subject:'Secret',text:'token=DO_NOT_LOG'}),false);}finally{console.warn=original;delete require.cache[mod];}
  assert.doesNotMatch(JSON.stringify(logs),/private@|Secret|DO_NOT_LOG/);assert.match(JSON.stringify(logs),/delivery_skipped/);
});
