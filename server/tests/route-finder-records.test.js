/** Read-only acceptance tests against existing application transportation records. Never seeds services. */
process.env.NODE_ENV='test';
const { test: nodeTest, after }=require('node:test');
// These acceptance cases depend on staff-managed records, which must never be
// bundled as seed data. The normal suite uses disposable synthetic fixtures.
const test=(name,run)=>nodeTest(name,{skip:process.env.NAICGO_LIVE_ACCEPTANCE!=='true'},run);
const assert=require('node:assert/strict');
const request=require('supertest');
const app=require('../src/app'),db=require('../src/config/db');
const { signSession }=require('../src/shared/utils/tokens');
const env=require('../src/config/env');
after(()=>db.pool.end());
const search=async params=>{
  const response=await request(app).get('/api/routes').query(params);
  assert.equal(response.status,200,JSON.stringify(response.body));return response.body.data;
};
test('all eligible existing database routes are discoverable by boarding terminal and destination stop IDs',async t=>{
  const routes=await require('../src/modules/routes/route.service').loadRoutes();
  if(!routes.length)return t.skip('No existing published service in this database');
  for(const r of routes){
    const a=r.stops[0],b=r.stops.at(-1);
    const found=await search({fromTerminalId:a.terminal_id,toStopId:b.id,type:r.vehicle_type});
    assert.ok(found.results.some(x=>x.id===r.id),`${r.code} should be discoverable`);
    const selected=found.results.find(x=>x.id===r.id);
    if(r.path?.segments?.length) {
      const response=await request(app).post('/api/journeys/directions').send({search:{fromStopId:a.id,toStopId:b.id},journey_id:selected.journey_id});
      assert.equal(response.status,200,JSON.stringify(response.body));assert.ok(response.body.data.roadSegments.length);
    }
  }
});
test('real Naic–Indang selection supplies IDs, coordinates and both registered endpoint stops',async t=>{
  const [{id}={}]=await db.query("SELECT id FROM terminals WHERE name LIKE '%Indang%' AND status='active' LIMIT 1");
  if(!id)return t.skip('Naic–Indang terminal absent');
  const places=await request(app).get('/api/places').query({q:'iNDaNg'});
  const terminal=places.body.data.find(p=>p.terminal_id===id);
  assert.ok(terminal);assert.ok(terminal.latitude);assert.ok(terminal.longitude);assert.ok(terminal.vehicle_types.includes('jeepney'));
  const results=await search({fromTerminalId:id,to:'Indang'});
  const r=results.results.find(r=>r.vehicle_type==='jeepney');assert.ok(r);
  assert.equal(r.match.boarding_stop.terminal_id,id);assert.equal(r.match.dropoff_stop.name,'Indang');
  const reverse=await search({fromStopId:r.match.dropoff_stop.id,toTerminalId:id});
  assert.ok(!reverse.results.some(x=>x.id===r.id),'No unsupported reverse service');
});
test('existing Hillsview bus reaches Indang through an explicit walking transfer to an existing jeepney',async t=>{
  const terminals=await db.query("SELECT id,name FROM terminals WHERE name IN ('Hillsview','Naic–Indang Jeepney Terminal')");
  const hills=terminals.find(p=>p.name==='Hillsview');if(!hills || terminals.length<2)return t.skip('Required real records absent');
  const data=await search({fromTerminalId:hills.id,to:'Indang'});
  assert.ok(data.connections.some(j=>j.legs[0].vehicle_type==='bus' && j.legs.at(-1).vehicle_type==='jeepney' && j.segments.some(s=>s.kind==='walking')));
  for(const type of ['tricycle','jeepney','bus']){
    const filtered=await search({fromTerminalId:hills.id,to:'Indang',type});
    assert.ok(filtered.results.every(r=>r.vehicle_type===type));
    assert.ok(filtered.connections.every(j=>j.legs.every(l=>l.vehicle_type===type)));
  }
});
test('guest and an existing active commuter receive the same public search results',async t=>{
  const [commuter]=await db.query("SELECT id,role FROM users WHERE role='commuter' AND status='active' LIMIT 1");
  if(!commuter)return t.skip('No existing commuter account');
  const guest=await search({});
  const signed=await request(app).get('/api/routes').set('Cookie',env.cookieName+'='+signSession(commuter));
  assert.equal(signed.status,200);assert.deepEqual(signed.body.data.results.map(r=>r.id),guest.results.map(r=>r.id));
});
test('invalid input, unavailable terminal IDs and unknown locations are distinguished',async()=>{
  for(const params of [{fromTerminalId:'xyz'},{fromLat:'999',fromLng:'120'},{fromLat:'14'},{type:'airplane'},{maxFare:'-1'},{fromTerminalId:2147483647}]) {
    assert.equal((await request(app).get('/api/routes').query(params)).status,400);
  }
  const unknown=await search({from:'Nonexistent XYZ',to:'Nowhere ABC'});
  assert.equal(unknown.results.length,0);assert.equal(unknown.connections.length,0);
});
