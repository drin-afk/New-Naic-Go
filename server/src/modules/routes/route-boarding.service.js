const { query }=require('../../config/db');
const { ApiError }=require('../../shared/utils/http');
const { municipalDate }=require('../../shared/utils/publication');
const { normalizeName,duplicateCandidates }=require('../terminals/terminal.service');
const { inNaicArea,publicTerminalSql }=require('../terminals/terminal-policy');

/** Save a manually named boarding location with the route, atomically. */
async function prepareBoarding(body,first,vehicleTypeId,userId,conn) {
  if(!first)return;
  const manual=body.origin_location && !first.terminal_id;
  const publish=body.publication_action==='publish' && (manual || body.origin_publication_action==='publish');
  if(!manual && !publish)return;
  if(!inNaicArea(first))throw new ApiError(422,'Place the boarding pin inside Naic.');
  let terminal;
  if(manual) {
    if(!first.name?.trim() || first.name.trim().length<3)throw new ApiError(422,'Name the boarding location before saving.');
    const records=await query('SELECT * FROM terminals WHERE is_demo=0 FOR UPDATE',[],conn);
    const exact=records.filter(t=>normalizeName(t.name)===normalizeName(first.name));
    if(exact.length>1)throw new ApiError(409,'Resolve the existing boarding locations with this name first.');
    terminal=exact[0];
    if(!terminal) {
      const duplicates=duplicateCandidates(first,records);
      if(duplicates.length && body.origin_duplicates_confirmed!==true)throw new ApiError(409,'Review the nearby boarding locations and confirm this is a separate location before saving.');
      const result=await query(`INSERT INTO terminals (name,address,latitude,longitude,status,verification_status,is_demo,publication_state,created_by,updated_by)
        VALUES (?,?,?,?,'inactive','unverified',0,'draft',?,?) RETURNING id`,[first.name.trim(),String(body.origin_location.address || 'Map-selected boarding location, Naic, Cavite').slice(0,255),first.latitude,first.longitude,userId,userId],conn);
      await query('INSERT INTO terminal_vehicle_types (terminal_id,vehicle_type_id) VALUES (?,?)',[result.insertId,vehicleTypeId],conn);
      [terminal]=await query('SELECT * FROM terminals WHERE id=?',[result.insertId],conn);
    }
    first.terminal_id=terminal.id;first.name=terminal.name;
  } else [terminal]=await query('SELECT * FROM terminals WHERE id=? FOR UPDATE',[first.terminal_id],conn);
  if(!terminal)throw ApiError.badRequest('Select an existing boarding terminal.');
  if(!publish)return;
  const [visible]=await query(`SELECT t.id FROM terminals t WHERE t.id=? AND ${publicTerminalSql('t')}`,[terminal.id],conn);
  if(visible)return; // Never relocate an already-published terminal through a route.
  const [profile]=await query('SELECT identity_status FROM terminal_research_profiles WHERE terminal_id=?',[terminal.id],conn);

  const supported=await query('SELECT terminal_id FROM terminal_vehicle_types WHERE terminal_id=? AND vehicle_type_id=?',[terminal.id,vehicleTypeId],conn);
  if(!supported.length)throw new ApiError(422,'Choose a boarding terminal supporting this transportation type.');
  // Fill a missing master pin only. Per-route adjustments never overwrite an
  // existing terminal coordinate; the normal 250 m boarding-area check applies.
  const latitude=terminal.latitude ?? first.latitude,longitude=terminal.longitude ?? first.longitude;
  if(!inNaicArea({latitude,longitude}))throw new ApiError(422,'The terminal location must be inside Naic.');
  await query(`UPDATE terminals SET latitude=?,longitude=?,publication_state='published',status='active',verification_status='unverified',verified_at=NULL,verified_by=NULL,
    updated_by=?,published_by=?,published_at=NOW() WHERE id=?`,
    [latitude,longitude,userId,userId,terminal.id],conn);
}
module.exports={prepareBoarding};
