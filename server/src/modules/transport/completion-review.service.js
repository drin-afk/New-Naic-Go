const crypto = require('node:crypto');
const { query, transaction } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
const { municipalDate } = require('../../shared/utils/publication');
const { duplicateCandidates, terminalChanges } = require('../terminals/terminal.service');
const { inNaicArea, publicTerminalSql } = require('../terminals/terminal-policy');
const { approveImportedRoute } = require('../routes/admin-routes.controller');
const parse = value => typeof value === 'string' ? JSON.parse(value) : value;

async function completionQueue(execute = query, ids = null, lock = false) {
  const rows = await execute(`SELECT * FROM research_reviews WHERE identity_key LIKE 'completion:%'${ids ? ' AND id IN (?)' : ''} ORDER BY id${lock ? ' FOR UPDATE' : ''}`, ids ? [ids] : []);
  const terminals = await execute(`SELECT t.*,CASE WHEN ${publicTerminalSql('t')} THEN 1 ELSE 0 END AS completion_public_visible FROM terminals t WHERE t.is_demo=0 ORDER BY t.id` + (lock ? ' FOR UPDATE' : ''));
  const result = [];
  for (const row of rows) {
    const proposal = parse(row.proposal_json), record = proposal.record || {};
    let entity = null, path = null, stops = [], origin = null;
    if (row.entity_type === 'terminal') entity = terminals.find(t => t.id === row.entity_id);
    if (row.entity_type === 'route' && row.entity_id) {
      [entity] = await execute('SELECT * FROM routes WHERE id=?' + (lock ? ' FOR UPDATE' : ''), [row.entity_id]);
      [path] = await execute('SELECT * FROM route_paths WHERE route_id=?' + (lock ? ' FOR UPDATE' : ''), [row.entity_id]);
      stops = await execute('SELECT * FROM route_stops WHERE route_id=? ORDER BY stop_order' + (lock ? ' FOR UPDATE' : ''), [row.entity_id]);
      if (path) path = { ...path, segments: parse(path.segments) };
      if (stops[0]?.terminal_id) [origin] = await execute(`SELECT t.id,t.name,CASE WHEN ${publicTerminalSql('t')} THEN 1 ELSE 0 END AS published FROM terminals t WHERE id=?`, [stops[0].terminal_id]);
    }
    const held = (proposal.issues || []).some(text => /identity|conflict|unambiguous|Duplicate identity|actual boarding|stop order conflicts/i.test(text));
    const alreadyPublished = entity && entity.verification_status === 'verified' && (row.entity_type==='terminal' ? Boolean(entity.completion_public_visible) : entity.status==='active');
    let blocked = null;
    if (!entity) blocked = 'Evidence only. Resolve the boarding identity or missing official document before publication.';
    else if (held) blocked = 'Resolve the conflicting source or identity in the management form first.';
    else if (row.entity_type === 'terminal' && !inNaicArea(entity)) blocked = 'A confirmed boarding pin inside Naic is required.';
    else if (row.entity_type === 'route' && (!path?.segments?.length || !origin || !stops.length)) blocked = 'A road trace and linked Naic origin are required.';
    else if (!['terminal','route'].includes(row.entity_type)) blocked = 'Official tariff evidence and normal fare approval are required.';
    const duplicates = row.entity_type === 'terminal' && entity ? duplicateCandidates(entity, terminals, entity.id) : [];
    const revision = crypto.createHash('sha256').update(JSON.stringify({ row, entity, path, stops, origin, duplicates })).digest('hex');
    result.push({ id:row.id,kind:row.entity_type,entity_id:row.entity_id,status:row.review_status,revision,
      name:entity?.name || record.name || record.destination || record.key,checked_at:proposal.checked_at,
      sources:proposal.source_urls || [],issues:proposal.issues || [],record,current:entity,path,stops,
      origin,duplicates,already_published:Boolean(alreadyPublished),can_publish:!blocked,blocked_reason:blocked });
  }
  return result;
}

async function reviewCompletion(body, userId) {
  const { ids, action, revisions } = body;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || new Set(ids).size !== ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1)
    || !['publish','reviewed','reject'].includes(action) || !revisions || typeof revisions !== 'object') throw ApiError.badRequest('Select up to 100 records and a review decision.');
  if (action === 'publish' && body.accuracy_confirmed !== true) throw new ApiError(422, 'Confirm the boarding locations, service, stop order and road trace before publishing.');
  return transaction(async conn => {
    const execute = (sql, params) => query(sql, params, conn);
    const items = await completionQueue(execute, ids, true);
    if (items.length !== ids.length) throw ApiError.notFound('A selected research item no longer exists.');
    for (const item of items) {
      if (revisions[item.id] !== item.revision) throw new ApiError(409, 'The evidence or record changed. Refresh and review the current version.');
      if (action === 'publish' && !item.can_publish) throw new ApiError(422, item.name + ': ' + item.blocked_reason);
      if (action === 'publish' && item.duplicates.length && body.duplicates_confirmed !== true) throw new ApiError(409, 'Review the nearby terminals and confirm these are distinct boarding locations.');
    }
    const publishing=[...new Map(items.filter(i=>!i.already_published).map(i=>[i.kind+':'+i.entity_id,i])).values()];
    // Publish dependencies first; the normal route policy then checks the origin.
    if (action === 'publish') for (const item of publishing.filter(i => i.kind === 'terminal')) {
      const t = item.current;
      const types = await execute('SELECT v.code,v.is_active FROM terminal_vehicle_types tv JOIN vehicle_types v ON v.id=tv.vehicle_type_id WHERE tv.terminal_id=?', [t.id]);
      if (!types.length || types.some(v=>!v.is_active || !['bus','jeepney','tricycle'].includes(v.code))) throw new ApiError(422, 'Select an active supported transportation type for ' + t.name);
      const b = terminalChanges({ ...t, verification_status:'verified',verified_at:municipalDate(),verification_source:t.verification_source || item.sources.join('\n') }, t, userId);
      await execute("UPDATE terminals SET publication_state='published',status='active',verification_status='verified',verified_at=?,verified_by=?,verification_source=?,updated_by=?,published_by=?,published_at=NOW() WHERE id=?",
        [b.verified_at,userId,b.verification_source,userId,userId,t.id]);
    }
    if (action === 'publish') for (const item of publishing.filter(i => i.kind === 'route')) await approveImportedRoute(item.entity_id, userId, conn);
    await execute('UPDATE research_reviews SET review_status=?,reviewed_by=?,reviewed_at=NOW() WHERE id IN (?)', [action === 'reject' ? 'rejected' : 'reviewed',userId,ids]);
    return { reviewed:ids.length,published:action === 'publish' ? publishing.length : 0 };
  });
}
module.exports = { completionQueue, reviewCompletion };
