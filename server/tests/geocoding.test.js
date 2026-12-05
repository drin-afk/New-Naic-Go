const { test }=require('node:test');
const assert=require('node:assert/strict');
const { geocode }=require('../src/modules/terminals/geocoding.service');
test('address search remains manual when no geocoder is configured',async()=>{
  await assert.rejects(geocode({ q:'Synthetic street' },{ baseUrl:'' }),/not configured/);
});
test('geocoder validates coordinates and search terms before making requests',async()=>{
  const options={ baseUrl:'https://geocoder.example.test',fetchGeocode:()=>{throw Error('Must not fetch invalid inputs');} };
  await assert.rejects(geocode({ q:'x' },options),/three characters/);
  await assert.rejects(geocode({ latitude:100,longitude:120 },options),/valid map/);
});
test('submitted lookups identify NaicGo, cache results and return only usable locations',async()=>{
  let calls=0;
  const options={ baseUrl:'https://geocoder.example.test',fetchGeocode:async(url,config)=>{
    calls++;assert.ok(url.searchParams.get('q'));assert.match(config.headers['User-Agent'],/NaicGo/);
    return { ok:true,json:async()=>[{ display_name:'Synthetic public road',lat:'14.32',lon:'120.77',address:{ village:'Synthetic barangay' } },{ lat:'bad',lon:'120' }] };
  } };
  const first=await geocode({ q:'Synthetic road' },options),second=await geocode({ q:'Synthetic road' },options);
  assert.equal(calls,1);assert.deepEqual(first,second);assert.equal(first.length,1);assert.equal(first[0].barangay,'Synthetic barangay');assert.equal(first[0].latitude,14.32);
});
