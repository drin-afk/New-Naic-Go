const catalog = require('../../../../database/research/naic-transport-evidence.json');
const prior = require('../../../../database/research/naic-terminals.json');
const routeMap = require('../../../../database/research/naic-pitx-osm-route.json');
const { placeMatches } = require('../routes/route.service');
const { distanceMetres, normalizeName } = require('./terminal.service');
const { isInNaic } = require('./naic-boundary');
const { fetchSource } = require('./research-pipeline.service');

const source = (registry, key) => ({ ...registry.sources[key], researched_on: registry.reviewed_on });
const field = (key, label, value, evidence) => ({ key, label, value, evidence });
const searchText = (value) => String(value || '').trim().slice(0, 150);
let mapNodes;
let pitxCheck;

async function lookupMapNodes() {
  if (mapNodes && Date.now() < mapNodes.expires) return mapNodes.promise;
  const ids = Object.values(catalog.sources).flatMap(({ osm_node }) => osm_node ? [osm_node] : []);
  const url = 'https://www.openstreetmap.org/api/0.6/nodes.json?nodes=' + ids.join(',');
  const promise = fetch(url, { signal: AbortSignal.timeout(4500), redirect:'follow', headers:{ 'User-Agent':'NaicGo research lookup/1.0' } })
    .then(async (response) => {
      if (!response.ok) throw Error('HTTP ' + response.status);
      return (await response.json()).elements;
    }).catch(() => null);
  mapNodes = { expires: Date.now() + 60_000, promise };
  return promise;
}

async function terminalSuggestions(search, matches, query) {
  const q = searchText(search);
  const found = catalog.terminals.filter((item) => placeMatches(q, item.name, item.address));
  const priorMatches = prior.terminals.filter((item) => placeMatches(q, item.name, ...(item.aliases || []))
    && !catalog.terminals.some((record) => record.legacy_key === item.key || record.key === item.key));
  const liveNodes = found.some((item) => catalog.sources[item.sources[0]].osm_node) ? await lookupMapNodes() : [];
  const types = new Map((await query('SELECT code,id FROM vehicle_types')).map((item) => [item.code,item.id]));
  const candidates = [];
  for (const [registry, items] of [[catalog, found], [prior, priorMatches]]) {
    for (const item of items) {
      const keys = [item.key,item.legacy_key,item.possible_alias_of].filter(Boolean);
      const refs = await query("SELECT terminal_id,resolution FROM terminal_research_entries WHERE research_key IN (?) ORDER BY CASE resolution WHEN 'possible_alias' THEN 1 WHEN 'held_for_review' THEN 2 WHEN 'existing_match' THEN 3 WHEN 'canonical' THEN 4 ELSE 0 END", [keys]);
      const duplicate = matches.find((row) => normalizeName(row.name) === normalizeName(item.name));
      const evidence = source(registry,item.sources[0]);
      const node = liveNodes?.find((record) => record.id === evidence.osm_node);
      const live = node && { latitude:node.lat,longitude:node.lon };
      const conflict = live && (distanceMetres(item,live) ?? Infinity) > 30;
      const pin = !conflict && item.latitude != null && isInNaic(item.latitude,item.longitude)
        ? [item.latitude,item.longitude] : null;
      const limitations = [item.notes];
      if (conflict) limitations.push(`Live OpenStreetMap point ${live.latitude}, ${live.longitude} differs from the saved research point. Coordinate autofill is withheld.`);
      if (liveNodes === null && evidence.osm_node) limitations.push('OpenStreetMap lookup unavailable. Showing the saved evidence with its original date.');
      if (node && !conflict) limitations.push(`Source checked against OpenStreetMap node version ${node.version}.`);
      const addressEvidence = item.sources[0] === 'user' ? source(registry,item.sources[1] ?? 'user') : evidence;
      candidates.push({
        key:item.key, name:item.name, duplicate_id:refs[0]?.terminal_id || duplicate?.id,
        held:Boolean(item.possible_alias_of || refs.some((row) => ['possible_alias','held_for_review'].includes(row.resolution))),
        limitations, sources:item.sources.map((key) => source(registry,key)),
        proposals:[
          field('name','Terminal name',item.name,evidence),
          field('address','Documented location',item.sources.length > 1 || item.sources[0] !== 'user' ? item.address : null,addressEvidence),
          field('barangay','Barangay',item.sources[0] !== 'user' ? item.barangay : null,evidence),
          field('coordinates','Mapped coordinates',pin,evidence),
          field('vehicle_type_ids','Supported vehicles',item.vehicle_types.length ? item.vehicle_types.map((type) => types.get(type)) : null,evidence),
          field('category','Terminal category',item.category,evidence),
        ].filter((item) => item.value != null),
        missing:['Exact boarding point','Current operating schedule','Public contact','Verified association or service'],
      });
    }
  }
  return candidates.slice(0, 12);
}

async function checkPitxSources() {
  if (!pitxCheck || Date.now() >= pitxCheck.expires) {
    const promise = Promise.all(['genesis','pitx'].map(async (key) => {
      const evidence = catalog.sources[key];
      const result = await fetchSource(evidence, (url, options) => fetch(url, { ...options, signal:AbortSignal.timeout(4000) })).catch(() => ({ status:'unavailable' }));
      if (result.status !== 'retrieved') return evidence.title + ' could not be rechecked (' + result.status + '). Showing prior documented evidence.';
      if (!/\bnaic\b/i.test(result.body) || !/\bpitx\b/i.test(result.body)) return evidence.title + ' has changed. Review the corridor claim against the current page.';
      return evidence.title + ' was retrieved and still references Naic and PITX. Review the linked route listing for service details.';
    }));
    pitxCheck = { promise, expires:Date.now() + 60_000 };
  }
  return pitxCheck.promise;
}

async function routeSuggestions(from, to, matches, query) {
  const types = new Map((await query('SELECT code,id FROM vehicle_types')).map((item) => [item.code,item.id]));
  const candidates = [];
  for (const item of catalog.routes) {
    const [origin] = item.origin_key ? await query(`SELECT t.id,t.name,t.latitude,t.longitude FROM terminal_research_entries e
      JOIN terminals t ON t.id=e.terminal_id WHERE e.research_key=?`, [item.origin_key]) : [];
    if (from && !placeMatches(from,item.origin,origin?.name)) continue;
    if (to && !placeMatches(to,item.destination)) continue;
    const duplicate = matches.find((route) => route.code === item.key || (route.vehicle_type === item.vehicle_type && placeMatches(item.destination,route.destination)
      && placeMatches(route.origin,item.origin,origin?.name)));
    const evidence = source(catalog,item.sources[0]);
    const limitations = [item.notes];
    if (item.key === 'BUS-NAIC-PITX-001') limitations.push(...await checkPitxSources());
    const [operator] = item.operator_key ? await query('SELECT id FROM transport_operators WHERE research_key=?',[item.operator_key]) : [];
    candidates.push({
      key:item.key, name:`${item.origin || 'Naic boarding point needs review'} → ${item.destination}`,
      duplicate_id:duplicate?.id, held:!item.import_route,
      sources:item.sources.map((key) => source(catalog,key)), limitations,
      mapped_stops:item.key === 'BUS-NAIC-PITX-001' ? routeMap.stops : undefined,
      proposals:[
        field('origin_terminal','Origin terminal',origin,evidence),
        field('destination','Destination endpoint',item.destination,evidence),
        field('vehicle_type_id','Transportation type',types.get(item.vehicle_type),evidence),
        field('operator_id','Transport operator',operator?.id,evidence),
        field('destination_scope','Destination scope',item.outside_naic ? 'outside_naic' : 'needs_review',evidence),
        field('source_reference','Source documents',item.sources.map((key) => catalog.sources[key].url).join('\n'),evidence),
      ].filter((item) => item.value != null),
      missing:['Confirmed ordered stops and boarding/drop-off permissions','Operating schedule','Current fare','Approved road trace'],
    });
  }
  return candidates;
}

module.exports = { terminalSuggestions, routeSuggestions };
