const fs=require('node:fs');
const path=require('node:path');
const { buildCandidates,validateDataset }=require('./completion-model');

function loadDataset(snapshot) {
  const root=path.resolve(__dirname,'../../../../database/research');
  snapshot=snapshot || JSON.parse(fs.readFileSync(path.join(root,'transport-completion-osm.json'),'utf8'));
  const curated=JSON.parse(fs.readFileSync(path.join(root,'transport-completion-sources.json'),'utf8'));
  const data=buildCandidates(snapshot);
  const sources=[...curated.sources];
  const sourceFor=item=> {
    const key='completion-'+item.key;
    sources.push({ key,type:item.stops?'map_relation':'map_node',title:`OpenStreetMap: ${item.name}`,url:item.source_url,
      organization:'OpenStreetMap contributors',confidence:'single_map_listing',checked_at:item.checked_at || snapshot.checked_at,
      retrieval_status:'retrieved',content_hash:snapshot.content_hash,
      finding:item.notes || item.reason,limitations:(item.issues || []).join(' ') || 'Map data are not a current operating permit, official fare matrix or guaranteed boarding entrance.' });
    item.source_key=key;
  };
  [...data.terminals,...data.routes,...data.held].forEach(sourceFor);
  return validateDataset({ ...data,version:snapshot.version,checked_at:snapshot.checked_at,sources,targets:curated.targets,fares:curated.fares,
    attribution:snapshot.attribution,license:snapshot.license,coverage:curated.coverage });
}
module.exports={ loadDataset };
