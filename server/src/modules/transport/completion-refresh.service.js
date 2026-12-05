const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { loadDataset } = require('./completion-dataset');
const { isInNaic } = require('../terminals/naic-boundary');
const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));

/** Explicit, bounded research refresh. Failure retains the last good snapshot. */
async function refreshCompletion({ fetchSource=fetch,archiveDir }={}) {
  const root=path.resolve(__dirname,'../../../../database/research');
  const file=path.join(root,'transport-completion-osm.json');
  const archive=archiveDir || path.resolve(__dirname,'../../../storage/research/completion');fs.mkdirSync(archive,{ recursive:true });
  const checked_at=new Date().toISOString().slice(0,10);
  const checked=element => ({ type:element.type,id:element.id,version:element.version,timestamp:element.timestamp,checked_at,
    ...(element.lat!=null?{ lat:element.lat,lon:element.lon }:{}),...(element.tags?{ tags:element.tags }:{}),...(element.members?{ members:element.members }:{}),...(element.center?{ center:element.center }:{}) });
  const request=async(url,options={}) => {
    const response=await fetchSource(url,{ ...options,headers:{ 'User-Agent':'NaicGo municipal transportation research/1.0',Accept:'application/json',...options.headers },signal:AbortSignal.timeout(55000) });
    if(!response.ok)throw Error('OSM refresh returned HTTP '+response.status+'; last good evidence retained.');
    const raw=await response.text();if(raw.length>20000000)throw Error('OSM refresh exceeded the bounded research size.');
    const data=JSON.parse(raw);if(data.remark || !Array.isArray(data.elements))throw Error(data.remark || 'Invalid OSM response.');
    return data.elements.map(checked);
  };
  try {
    const bbox='14.2335,120.6766,14.4061,120.8613';
    const poi=await request('https://overpass-api.de/api/interpreter',{ method:'POST',headers:{ 'Content-Type':'application/x-www-form-urlencoded' },body:new URLSearchParams({ data:`[out:json][timeout:45];(node[highway=bus_stop][name](${bbox});node[amenity=bus_station][name](${bbox});node[taxi_vehicle][name](${bbox});node[public_transport][name~"Tricycle|TODA|Jeepney",i](${bbox}););out meta;` }) });
    const naic=poi.filter(n=>isInNaic(n.lat,n.lon));
    if(!naic.length || naic.length>500)throw Error('Unexpected Naic discovery size; last good evidence retained.');
    await sleep(2000);
    const relations=await request('https://overpass-api.de/api/interpreter',{ method:'POST',headers:{ 'Content-Type':'application/x-www-form-urlencoded' },body:new URLSearchParams({ data:`[out:json][timeout:45];node(id:${naic.map(n=>n.id).join(',')})->.boarding;(rel(bn.boarding)[route~"^(bus|share_taxi)$"];rel[route~"^(bus|share_taxi)$"][from~"Naic",i];rel[route~"^(bus|share_taxi)$"][to~"Naic",i];);out meta geom;` }) });
    if(!relations.length || relations.length>100)throw Error('Unexpected route discovery size; last good evidence retained.');
    const ids=[...new Set(relations.flatMap(r=>(r.members || []).filter(m=>m.type==='node' && /^(stop|platform)/.test(m.role || '')).map(m=>m.ref)))];
    if(ids.length>2000)throw Error('Stop discovery exceeded the bounded research size.');
    const nodes=new Map(poi.map(n=>[n.id,n]));
    for(let i=0;i<ids.length;i+=150) {
      await sleep(2000);
      for(const n of await request('https://www.openstreetmap.org/api/0.6/nodes.json?nodes='+ids.slice(i,i+150).join(',')))nodes.set(n.id,n);
    }
    const snapshot={ version:'naic-transport-completion-'+checked_at+'-'+Date.now(),checked_at,attribution:'© OpenStreetMap contributors',license:'ODbL 1.0',
      source:'https://overpass-api.de/api/interpreter',query_scope:'Named Naic transit POIs in a bounded municipal box, filtered against the Naic polygon; bus/jeepney relations serving those nodes or tagged from/to Naic.',nodes:[...nodes.values()],relations };
    snapshot.content_hash=crypto.createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');
    const validated=loadDataset(snapshot); // no database writes before geographic validation
    fs.copyFileSync(file,path.join(archive,'snapshot-before-'+Date.now()+'.json'));
    fs.writeFileSync(file+'.tmp',JSON.stringify(snapshot)+'\n');fs.renameSync(file+'.tmp',file);
    return { checked_at,terminals:validated.terminals.length,routes:validated.routes.length,held:validated.held.length,content_hash:snapshot.content_hash };
  } catch(error) {
    fs.writeFileSync(path.join(archive,'last-refresh-failure.json'),JSON.stringify({ checked_at,error:error.message,last_good_snapshot_preserved:true },null,2));throw error;
  }
}
module.exports={ refreshCompletion };
