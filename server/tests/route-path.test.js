const {test}=require('node:test');const assert=require('node:assert/strict');
const {validatePath,suggestRoad,lineDistance}=require('../src/modules/routes/route-path.service');
const geometry={type:'LineString',coordinates:[[120.77,14.32],[120.771,14.321],[120.772,14.321]]};
const input={segments:[{type:'bus',waypoints:[geometry.coordinates[0],geometry.coordinates.at(-1)],geometry,road_reviewed:true}],evidence_reference:'Isolated test road/authorization evidence'};
test('distance is summed along the trace, not directly between endpoints',()=>{const p=validatePath(input,true);assert.ok(p.distance_km>lineDistance([geometry.coordinates[0],geometry.coordinates.at(-1)]));assert.equal(p.approved,true);});
test('unreviewed suggestions cannot be verified; incomplete drafts retain unknown distance',()=>{assert.throws(()=>validatePath({...input,segments:[{...input.segments[0],road_reviewed:false}]},true));assert.equal(validatePath({segments:[]}).distance_km,null);assert.throws(()=>validatePath({...input,evidence_reference:''},true));});
test('invalid and empty coordinates are rejected, including invalid GeoJSON',()=>{for(const p of [[null,14],[181,14],[120,91],['120',14]])assert.throws(()=>validatePath({segments:[{type:'bus',waypoints:[p]}]}));assert.throws(()=>validatePath({...input,segments:[{...input.segments[0],geometry:{type:'Point',coordinates:[120,14]}}]}));});
test('transfers require a selected terminal and continuous geometry',()=>{assert.throws(()=>validatePath({...input,segments:[input.segments[0],input.segments[0]]},true),/transfer terminal/);});
test('missing road-provider configuration fails without generating a line',async()=>{await assert.rejects(suggestRoad(input.segments[0].waypoints,{apiKey:''}),/not configured/);});
test('provider requests keep credentials server-side and return unverified geometry',async()=>{let request;const result=await suggestRoad(input.segments[0].waypoints,{apiKey:'test-secret',fetchRoute:async(url,options)=>{request={url,...options};return {ok:true,json:async()=>({features:[{geometry,properties:{summary:{distance:1000,duration:120}}}]})};}});assert.match(request.url,/driving-car\/geojson/);assert.equal(request.headers.Authorization,'test-secret');assert.equal(result.approved,false);assert.ok(!JSON.stringify(result).includes('test-secret'));});

test('missing provider distances cannot be replaced with a fabricated driving estimate',async()=>{
 const {suggestOsrm}=require('../src/modules/routes/osrm.service');
 await assert.rejects(suggestOsrm([[120.77,14.32],[120.78,14.33]],{baseUrl:'https://missing-metrics.example.test',fetchRoute:async()=>({ok:true,json:async()=>({code:'Ok',routes:[{duration:50,geometry:{type:'LineString',coordinates:[[120.77,14.32],[120.78,14.33]]},legs:[{steps:[]}]}]})})}),/no usable route/);
});
