process.env.NODE_ENV = 'test';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { plan, resolve, distance, directions } = require('../src/modules/routes/journey.service');
const db = require('../src/config/db');
after(()=>db.pool.end());
// Pure algorithm fixtures only. No terminals, services or fares are inserted into any database.
const stop = (id,name,x,extra={}) => ({id,name,longitude:120+x,latitude:14,is_boarding:1,is_dropoff:1,...extra});
const route = (id,stops,extra={}) => ({id,stops,origin:stops[0].name,destination:stops.at(-1).name,vehicle_type:'jeepney',fare:{amount_min:10},...extra});
const input = (from,to) => ({from:{name:from},to:{name:to}});
const empty = {from:null,to:null};

test('three registered rides connect in order; no connection is created across a spatial gap',()=>{
  const routes=[route(1,[stop(1,'A',0),stop(2,'B',.03)]),route(2,[stop(3,'B',.03),stop(4,'C',.06)]),route(3,[stop(5,'C',.06),stop(6,'D',.09)])];
  const found=plan(routes,input('A','D'),empty);
  assert.deepEqual(found.connections[0].legs.map(l=>l.id),[1,2,3]);
  assert.equal(found.connections[0].transfer_count,2);
  routes[1].stops[0].longitude+=.02;
  assert.equal(plan(routes,input('A','D'),empty).connections.length,0);
});
test('reverse service requires explicit bidirectionality and reverses boarding/drop-off permissions',()=>{
  const r=route(1,[stop(1,'Origin',0,{is_dropoff:0}),stop(2,'Destination',.03,{is_boarding:0})]);
  assert.equal(plan([r],input('Destination','Origin'),empty).results.length,0);
  r.bidirectional=true;
  const reverse=plan([r],input('Destination','Origin'),empty).results[0];
  assert.equal(reverse.match.reverse,true);assert.equal(reverse.match.boarding,'Destination');
  assert.equal(reverse.fare,null,'An outbound fare does not imply the return fare');
});
test('terminal IDs override misleading names and coordinates; invalid IDs fail',()=>{
  const real={kind:'terminal',terminal_id:10,name:'Real terminal',latitude:14,longitude:120};
  assert.equal(resolve([real],{terminal_id:10,name:'Wrong',latitude:80,longitude:60}),real);
  assert.throws(()=>resolve([real],{terminal_id:11}),/unavailable/);
  assert.equal(distance(null,real),Infinity);
});
test('nearby access and transfer walking remain explicit and bounded',()=>{
  const a=stop(1,'A',0), b=stop(2,'B',.03), c=stop(3,'Transfer',.032),d=stop(4,'D',.06);
  const resolved={from:{name:'Home',latitude:14,longitude:120.002},to:null};
  const j=plan([route(1,[a,b]),route(2,[c,d])],input('Home','D'),resolved).connections[0];
  assert.deepEqual(j.segments.map(s=>s.kind),['walking','ride','walking','ride']);
  resolved.from.longitude=121;
  assert.equal(plan([route(1,[a,b])],input('Home','B'),resolved).results.length,0);
});
test('fare and availability constraints apply to every connecting leg; zero is a valid cap',()=>{
  const routes=[route(1,[stop(1,'A',0),stop(2,'B',.03)],{availability:{available:1}}),route(2,[stop(3,'B',.03),stop(4,'C',.06)],{availability:{available:0}})];
  assert.equal(plan(routes,input('A','C'),empty,{maxFare:15}).connections.length,0);
  assert.equal(plan(routes,input('A','C'),empty,{maxFare:20}).connections.length,1);
  assert.equal(plan(routes,input('A','C'),empty,{availableOnly:true}).connections.length,0);
  assert.equal(plan(routes,input('A','B'),empty,{maxFare:0}).results.length,0);
});
test('partial journeys use only a published fare for the selected stop pair',()=>{
  const stops=[stop(1,'A',0),stop(2,'B',.03),stop(3,'C',.06)];
  const fare={passenger_category:'regular',service_type:'standard',fare_type:'stop_to_stop',origin_stop_id:1,destination_stop_id:2,amount_min:7,label:'₱7.00'};
  const r=route(1,stops,{fares:[fare]});
  assert.equal(plan([r],input('A','B'),empty).results[0].fare.amount_min,7);
  assert.equal(plan([r],input('B','C'),empty).results[0].fare,null);
});
test('saved geometry is preferred and routing failure preserves it without fabricating missing paths',async()=>{
  const a=stop(1,'A',0),b=stop(2,'B',.03),geometry={type:'LineString',coordinates:[[120,14],[120.01,14.001],[120.03,14]]};
  const r=route(1,[a,b],{path:{segments:[{type:'jeepney',geometry,road_reviewed:true}],distance_km:3,duration_seconds:300}});
  const j=plan([r],input('A','B'),empty).results[0];
  const result=await directions(j,empty);
  assert.deepEqual(result.roadSegments[0].geometry,geometry);assert.equal(result.duration_seconds,300);
  const old=global.fetch;global.fetch=async()=>{throw Error('Provider offline');};
  try {
    const fallback=await directions(null,{from:a,to:b});
    assert.equal(fallback.suggested_navigation,true);assert.deepEqual(fallback.roadSegments,[]);assert.ok(fallback.warnings.length);assert.equal(fallback.distance_km,null);
  } finally {global.fetch=old;}
});
