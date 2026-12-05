const {test}=require('node:test');
const assert=require('node:assert/strict');
const {EventEmitter}=require('node:events');
const {terminalMutationEvents,subscribe}=require('../src/modules/terminals/terminal-events');

function observe(fn) {
  const req=new EventEmitter(),messages=[];
  subscribe(req,{set(){},flushHeaders(){},write(message){messages.push(message);}});
  try{fn(messages);}finally{req.emit('close');}
}
function finish(method,path,status=200) {
  const res=new EventEmitter();res.statusCode=status;let next=false;
  terminalMutationEvents({method,path},res,()=>{next=true;});assert.equal(next,true);res.emit('finish');
}
test('road previews and fare previews never broadcast saved transport changes',()=>observe(messages=>{
  finish('POST','/api/admin/routes/road-preview');finish('POST','/api/admin/fares/preview');
  assert.equal(messages.filter(m=>m.startsWith('event: terminals')).length,0);
}));
test('successful saved transport writes still notify open public views',()=>observe(messages=>{
  for(const path of ['/api/admin/routes/1','/api/admin/terminals','/api/admin/fares','/api/admin/obstructions/1/resolve','/api/driver/availability'])finish('POST',path);
  assert.equal(messages.filter(m=>m.startsWith('event: terminals')).length,5);
}));
test('failed writes do not announce a saved change',()=>observe(messages=>{
  finish('PUT','/api/admin/routes/1',422);finish('POST','/api/admin/terminals',503);
  assert.equal(messages.filter(m=>m.startsWith('event: terminals')).length,0);
}));
test('read-only methods never broadcast record mutations',()=>observe(messages=>{
  for(const method of ['GET','HEAD','OPTIONS'])finish(method,'/api/admin/routes/1');
  assert.equal(messages.filter(m=>m.startsWith('event: terminals')).length,0);
}));

test('NG-007 account suspension and driver eligibility changes refresh public availability',()=>observe(messages=>{
  for(const path of ['/api/admin/users/2/status','/api/admin/drivers/2/reject','/api/admin/drivers/2/approve'])finish('PATCH',path);
  assert.equal(messages.filter(m=>m.startsWith('event: terminals')).length,3);
}));
