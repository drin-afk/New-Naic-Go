const { isInNaic } = require('../terminals/naic-boundary');
const { distanceMetres,normalizeName } = require('../terminals/terminal.service');
const { point,lineDistance,validatePath } = require('../routes/route-path.service');

const coordinates = element => element && [element.lon ?? element.center?.lon,element.lat ?? element.center?.lat];
const same = (a,b) => a[0]===b[0] && a[1]===b[1];
const metres = (a,b) => distanceMetres({ longitude:a[0],latitude:a[1] },{ longitude:b[0],latitude:b[1] });

function alignmentIssues(stops,geometry) {
  if(!geometry)return [];
  let previous=-1;const issues=[];
  for(const stop of stops) {
    let nearest=0,distance=Infinity;
    geometry.coordinates.forEach((p,index)=>{const value=metres(p,[stop.longitude,stop.latitude]);if(value<distance){distance=value;nearest=index;}});
    if(distance>250)issues.push(`Stop order conflicts with the road trace: ${stop.name} is ${Math.round(distance)} m from the proposed alignment.`);
    if(nearest<previous)issues.push(`Stop order conflicts with the road trace near ${stop.name}; confirm travel direction before publication.`);
    previous=nearest;
  }
  return issues;
}

/** Never bridge disconnected OSM ways with invented straight-line geometry. */
function assembleWays(relation) {
  const ways=(relation.members || []).filter(m=>m.type==='way' && Array.isArray(m.geometry));
  const parts=[];let current=[];const gaps=[];
  for(const way of ways) {
    let line=way.geometry.map(coordinates);
    if(line.length<2 || !line.every(point))return { geometry:null,parts:[],issues:['An OSM way has invalid coordinates.'] };
    if(way.role==='backward')line.reverse();
    if(current.length && metres(current.at(-1),line.at(-1))<metres(current.at(-1),line[0]))line.reverse();
    if(current.length && !same(current.at(-1),line[0])) {
      gaps.push(Math.round(metres(current.at(-1),line[0])));parts.push(current);current=[];
    }
    current.push(...(current.length?line.slice(1):line));
  }
  if(current.length)parts.push(current);
  return { geometry:parts.length===1 && parts[0].length>=3?{ type:'LineString',coordinates:parts[0] }:null,
    parts,issues:gaps.length?[`Mapped road ways have ${gaps.length} gaps (largest ${Math.max(...gaps)} m); no gaps were joined.`]:[] };
}

function mappedStops(relation,nodes) {
  const found=[];
  for(const member of relation.members || []) {
    if(member.type!=='node' || !/^(stop|platform)/.test(member.role || ''))continue;
    const node=nodes.get(member.ref),p=coordinates(node || member);
    if(!point(p))continue;
    const name=node?.tags?.name;
    if(!name)continue; // Do not invent an unnamed boarding/drop-off place.
    if(found.length && normalizeName(found.at(-1).name)===normalizeName(name) && metres([found.at(-1).longitude,found.at(-1).latitude],p)<100)continue;
    found.push({ name,osm_id:member.ref,latitude:p[1],longitude:p[0],is_boarding:!member.role.includes('exit_only'),is_dropoff:!member.role.includes('entry_only') });
  }
  return found;
}

function terminalCandidate(node) {
  const p=coordinates(node),tags=node.tags || {};
  if(!point(p) || !isInNaic(p[1],p[0]) || !tags.name)return null;
  const tricycle=/tricycle|toda/i.test(tags.name) || ['auto_rickshaw','tricycle'].includes(tags.taxi_vehicle);
  const jeepney=/jeepney/i.test(tags.name) || tags.jeepney==='yes';
  const bus=!tricycle && !jeepney && (tags.bus==='yes' || tags.highway==='bus_stop');
  if(!tricycle && !jeepney && !bus)return null;
  const source=`https://www.openstreetmap.org/${node.type}/${node.id}`;
  return { key:`osm-${node.type}-${node.id}`,legacy_key:`osm-${node.id}`,name:tags.name,latitude:p[1],longitude:p[0],
    vehicle_type:tricycle?'tricycle':jeepney?'jeepney':'bus',category:tags.public_transport==='station' || tags.amenity==='bus_station'?'terminal_facility':'loading_point',
    address:[tags['addr:street'],tags['addr:subdivision'],tags['addr:barangay'],'Naic, Cavite'].filter(Boolean).join(', '),
    address_documented:Boolean(tags['addr:street']),barangay:tags['addr:barangay'] || null,operating_hours:tags.opening_hours || null,
    source_url:source,checked_at:node.checked_at,source_version:node.version,last_map_edit:node.timestamp,
    notes:'OpenStreetMap location/service tags; current boarding arrangements and operating hours require municipal confirmation.' };
}

function buildCandidates(snapshot) {
  const nodes=new Map(snapshot.nodes.map(n=>[n.id,n]));
  const terminals=snapshot.nodes.map(terminalCandidate).filter(Boolean),routes=[],held=[];
  for(const relation of snapshot.relations) {
    if(!['bus','share_taxi'].includes(relation.tags?.route))continue;
    let stops=mappedStops(relation,nodes);if(stops.length<2)continue;
    const taggedFromNaic=/\bnaic\b/i.test(relation.tags.from || '');
    const firstNaic=stops.findIndex(s=>isInNaic(s.latitude,s.longitude) && s.is_boarding);
    const source=`https://www.openstreetmap.org/relation/${relation.id}`;
    const mode=relation.tags.bus==='share_taxi' || relation.tags.route==='share_taxi'?'jeepney':'bus';
    if(firstNaic<0 || (taggedFromNaic && firstNaic!==0)) {
      held.push({ key:`osm-relation-${relation.id}`,name:relation.tags.name,vehicle_type:mode,source_url:source,
        reason:taggedFromNaic?'The claimed Naic origin is not supported by the first mapped boarding stops. No Naic route or coordinates were invented.':'No complete segment beginning at a named Naic boarding stop was found in this relation. No reverse service was inferred.',tags:relation.tags });continue;
    }
    // Through services are explicitly sliced at a mapped Naic boarding stop.
    const whole=assembleWays(relation),issues=[...whole.issues];
    if(!taggedFromNaic)stops=stops.slice(firstNaic);
    if(stops.length<2)continue;
    let geometry=whole.geometry;
    if(geometry) {
      const start=[stops[0].longitude,stops[0].latitude],end=[stops.at(-1).longitude,stops.at(-1).latitude];
      let startIndex=0,endIndex=0,bestStart=Infinity,bestEnd=Infinity;
      geometry.coordinates.forEach((p,i)=>{const a=metres(p,start),b=metres(p,end);if(a<bestStart){bestStart=a;startIndex=i;}if(b<bestEnd){bestEnd=b;endIndex=i;}});
      if(startIndex>=endIndex || bestStart>250 || bestEnd>250){issues.push('Road trace endpoints do not match the mapped Naic boarding and destination stops.');geometry=null;}
      else geometry={ type:'LineString',coordinates:geometry.coordinates.slice(startIndex,endIndex+1) };
    }
    if(/incomplete/i.test(relation.tags.note || ''))issues.push('OSM marks this relation incomplete; actual service alignment needs confirmation.');
    issues.push(...alignmentIssues(stops,geometry));
    routes.push({ key:`osm-relation-${relation.id}`,name:`Naic → ${stops.at(-1).name}`,destination:stops.at(-1).name,vehicle_type:mode,
      origin_point:stops[0],stops,geometry,geometry_kind:geometry?'mapped':'missing',distance_km:geometry?Number(lineDistance(geometry.coordinates).toFixed(3)):null,
      operator:relation.tags.operator || null,operating_hours:relation.tags.opening_hours || null,
      source_url:source,checked_at:relation.checked_at,source_version:relation.version,through_service:!taggedFromNaic,issues,
      notes:'Mapped service, not a municipal service verification. Fare tags and headways are not imported as official fares or live availability.',
      reported_fare_tag:relation.tags.charge || null });
  }
  return { terminals,routes,held };
}

function validateDataset(dataset) {
  const keys=new Set();
  for(const record of [...dataset.terminals,...dataset.routes,...(dataset.held || [])]) {
    if(!record.key || keys.has(record.key))throw Error('Duplicate or missing research identity.');keys.add(record.key);
    if(!['bus','jeepney','tricycle'].includes(record.vehicle_type))throw Error('Unsupported transportation type.');
    if(!/^https:\/\//.test(record.source_url || ''))throw Error('Every research record needs a public HTTPS source.');
  }
  for(const terminal of dataset.terminals)if(!isInNaic(terminal.latitude,terminal.longitude))throw Error('A terminal is outside Naic.');
  for(const route of dataset.routes) {
    if(!Array.isArray(route.stops) || route.stops.length<2 || route.stops.some(s=>!s.name || !point([s.longitude,s.latitude])))throw Error('Every imported route needs named, valid boarding and drop-off stops.');
    if(!isInNaic(route.stops[0]?.latitude,route.stops[0]?.longitude))throw Error('Every imported route must board in Naic.');
    if(route.geometry)validatePath({segments:[{type:route.vehicle_type,waypoints:[[route.stops[0].longitude,route.stops[0].latitude],[route.stops.at(-1).longitude,route.stops.at(-1).latitude]],geometry:route.geometry,duration_seconds:route.duration_seconds,duration_basis:route.duration_seconds!=null?'routing_estimate':null}]});
  }
  return dataset;
}
module.exports={ assembleWays,mappedStops,terminalCandidate,buildCandidates,validateDataset,coordinates,metres,alignmentIssues };
