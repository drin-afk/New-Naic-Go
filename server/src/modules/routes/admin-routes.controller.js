const { insertSql } = require('../../shared/utils/records');
const { query, transaction } = require('../../config/db');
const { PUBLICATION_FIELDS, publicationIntent, publicationMetadata, municipalDate } = require('../../shared/utils/publication');
const { ApiError, asyncHandler, ok, created, paginate, pageMeta, likeTerm, sortClause } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { publicTerminalSql, inNaicArea } = require('../terminals/terminal-policy');
const { normalizeName } = require('../terminals/terminal.service');
const routeService = require('./route.service');

const { pick, getOr404 } = require('../../shared/utils/records');

/* ================================= Routes ================================ */

const { validatePath } = require('./route-path.service');
const ROUTE_FIELDS = ['code', 'name', 'origin', 'destination', 'vehicle_type_id', 'distance_km', 'description',
  'requires_transfer', 'bidirectional', 'transfer_notes', 'status', 'verification_status', 'verified_at', 'operator_id', 'operating_hours', 'source_reference', 'destination_scope', 'is_demo', ...PUBLICATION_FIELDS];

exports.listRoutes = asyncHandler(async (req, res) => {
  const { page, pageSize, offset } = paginate(req, 20);
  const where = ['1=1'];
  const params = [];
  if (req.query.q) { const l = likeTerm(req.query.q); where.push("(r.code ILIKE ? OR r.name ILIKE ? OR r.origin ILIKE ? OR r.destination ILIKE ?)"); params.push(l, l, l, l); }
  if (req.query.status) { where.push('r.status = ?'); params.push(req.query.status); }
  if (req.query.type) { where.push('vt.code = ?'); params.push(req.query.type); }
  const order = sortClause(req, { code: 'r.code', name: 'r.name', updated: 'r.updated_at' }, 'code');
  const [{ total }] = await query(`SELECT COUNT(*) AS total FROM routes r JOIN vehicle_types vt ON vt.id = r.vehicle_type_id WHERE ${where.join(' AND ')}`, params);
  const rows = await query(
    `SELECT r.*, vt.code AS vehicle_type,
            COALESCE(rp.needs_recalculation, 0) AS needs_recalculation,
            (SELECT COUNT(*) FROM route_stops s WHERE s.route_id = r.id) AS stop_count,
            (SELECT COUNT(*) FROM fares f WHERE f.route_id = r.id AND f.is_current = 1) AS current_fares
       FROM routes r JOIN vehicle_types vt ON vt.id = r.vehicle_type_id
       LEFT JOIN route_paths rp ON rp.route_id = r.id
      WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ? OFFSET ?`, [...params, pageSize, offset]);
  ok(res, rows.map((r) => ({ ...r, name_warning:require('./route-warnings').routeNameWarning(r), is_demo: Boolean(r.is_demo), requires_transfer: Boolean(r.requires_transfer), needs_recalculation: Boolean(r.needs_recalculation) })), pageMeta(page, pageSize, total));
});

exports.getRoute = asyncHandler(async (req, res) => {
  const [route] = await routeService.loadRoutes({ ids: [req.params.id], includeInactive: true });
  if (!route) throw ApiError.notFound('Route not found.');
  const alts = await query('SELECT alternative_route_id FROM route_alternatives WHERE route_id = ?', [route.id]);
  ok(res, { ...route, name_warning:require('./route-warnings').routeNameWarning(route), alternative_route_ids: alts.map((a) => a.alternative_route_id) });
});

async function prepareRoute(body, before, conn) {
  const action = publicationIntent(body, false);
  const b = { ...body, status:action === 'draft' || action === 'inactive' ? 'inactive' : body.status || 'active',
    verification_status:body.verification_status || before?.verification_status || 'unverified', is_demo:0 };
  Object.assign(b, publicationMetadata(before, body._administratorId, b.status === 'active'));
  const [vehicle] = await query("SELECT code FROM vehicle_types WHERE id=? AND is_active=1 AND code IN ('bus','jeepney','tricycle')", [b.vehicle_type_id], conn);
  if (!vehicle) throw ApiError.badRequest('Select a valid transportation type.');
  if (b.verification_status!=='verified') b.verified_at=null;
  b.code = b.code || before?.code || vehicle.code.toUpperCase()+'-'+require('node:crypto').randomUUID().slice(0,18).toUpperCase();
  b.stops = (body.stops || []).map(s=>({...s}));
  await require('./route-boarding.service').prepareBoarding({...body,publication_action:action || 'publish'},b.stops[0],b.vehicle_type_id,body._administratorId,conn);
  if (b.stops.length < 2 || !b.stops[0].terminal_id) throw new ApiError(422, 'Select an existing origin terminal and destination.');
  for (const stop of b.stops) {
    if (stop.terminal_id) {
      const [terminal] = await query('SELECT id,name,latitude,longitude,status,is_demo FROM terminals WHERE id=?', [stop.terminal_id], conn);
      if (!terminal || terminal.is_demo || (b.status==='active' && terminal.status !== 'active')) throw new ApiError(422, 'Choose an active terminal.');
      Object.assign(stop, {name:terminal.name, latitude:stop.latitude ?? terminal.latitude, longitude:stop.longitude ?? terminal.longitude});
    }
    if ((stop.latitude==null)!==(stop.longitude==null) || ((stop===b.stops[0] || stop===b.stops.at(-1)) && !require('../terminals/terminal-policy').usableCoordinates(stop))) throw new ApiError(422, 'Select valid origin and destination locations.');
  }
  const first=b.stops[0], last=b.stops.at(-1);
  const [origin] = await query('SELECT t.id FROM terminals t JOIN terminal_vehicle_types tvt ON tvt.terminal_id=t.id WHERE t.id=? AND tvt.vehicle_type_id=? AND '+publicTerminalSql('t')+' FOR UPDATE', [first.terminal_id,b.vehicle_type_id], conn);
  if ((b.status==='active' && !origin) || !inNaicArea(first)) throw new ApiError(422, 'Choose an active Naic origin terminal supporting this vehicle type.');
  b.origin=first.name; b.destination=last.name;
  b.name=b.name?.trim() || b.origin+' – '+b.destination;
  b.terminals=b.stops.flatMap((stop,i)=>stop.terminal_id?[{terminal_id:stop.terminal_id,role:i===0?'origin':i===b.stops.length-1?'destination':'intermediate'}]:[]);
  b.destination_scope=inNaicArea(last)?'within_naic':'outside_naic';
  const duplicates=await query("SELECT r.id,r.destination FROM routes r JOIN route_terminals rt ON rt.route_id=r.id WHERE rt.terminal_id=? AND rt.role='origin' AND r.vehicle_type_id=? AND r.id<>? AND r.status<>'archived' FOR UPDATE", [first.terminal_id,b.vehicle_type_id,before?.id || 0], conn);
  if (duplicates.some(r=>normalizeName(r.destination)===normalizeName(b.destination))) throw new ApiError(409, 'A route with this origin, destination and vehicle type already exists.');
  if (b.operator_id != null) {
    const [operator]=await query('SELECT id,organization_type FROM transport_operators WHERE id=?', [b.operator_id],conn);
    if (!operator || (operator.organization_type==='toda' && vehicle.code!=='tricycle')) throw ApiError.badRequest('Choose an association matching this vehicle type.');
  }
  let path=body.path || {segments:[]};
  if (!path.segments?.length && b.status==='active') {
    try {
      const points=b.stops.filter(s=>require('../terminals/terminal-policy').usableCoordinates(s)).map(s=>[Number(s.longitude),Number(s.latitude)]);
      const env=require('../../config/env');let suggestion;
      if(vehicle.code==='tricycle' && env.routing.valhallaBaseUrl)suggestion=await require('./tricycle-routing.service').suggestTricycle(points);
      else if(env.routing.osrmBaseUrl)suggestion=await require('./osrm.service').suggestOsrm(points,{transport:vehicle.code});
      else if(vehicle.code!=='tricycle' && env.routing.apiKey)suggestion=await require('./route-path.service').suggestRoad(points);
      if(suggestion)path={segments:[{type:vehicle.code,waypoints:points,geometry:suggestion.geometry,distance_km:suggestion.distance_km,duration_seconds:suggestion.duration_seconds ?? null,duration_basis:suggestion.duration_basis ?? null,provider:suggestion.provider,road_reviewed:false}]};
    } catch(error) { if (!(error instanceof ApiError)) throw error; b.routing_warning=error.message; }
  }
  b.path=validatePath(path,false);
  for (const segment of b.path.segments) {
    if (b.path.segments.length===1 && segment.type!==vehicle.code) throw ApiError.badRequest('The road route must match the selected vehicle type.');
  }
  if (b.path.segments.length) {
    const {lineDistance}=require('./route-path.service');
    const start=b.path.segments[0].geometry?.coordinates[0],end=b.path.segments.at(-1).geometry?.coordinates.at(-1);
    if (start && lineDistance([[first.longitude,first.latitude],start])>.25 || end && lineDistance([[last.longitude,last.latitude],end])>.25)
      throw new ApiError(422,'Route endpoints changed. Regenerate the suggested road route before saving.');
  }
  b.path.approved=b.path.segments.length>0 && b.path.segments.every(s=>s.geometry && s.road_reviewed===true);
  b.distance_km=b.path.distance_km;
  return b;
}
async function writeRouteChildren(conn, routeId, b) {
  await query("INSERT INTO route_paths (route_id,segments,evidence_reference,approved,distance_km,reviewed_by) VALUES (?,?,?,?,?,?) ON CONFLICT (route_id) DO UPDATE SET segments=EXCLUDED.segments,evidence_reference=EXCLUDED.evidence_reference,approved=EXCLUDED.approved,needs_recalculation=0,distance_km=EXCLUDED.distance_km,reviewed_by=EXCLUDED.reviewed_by",[routeId,JSON.stringify(b.path.segments),b.path.evidence_reference,b.path.approved?1:0,b.path.distance_km,b.path.approved?b.path.reviewed_by:null],conn);

  if (Array.isArray(b.stops)) {
    const existing = await query('SELECT * FROM route_stops WHERE route_id=? ORDER BY stop_order FOR UPDATE',[routeId],conn);
    const retained = new Set(), changedScope = [];
    // Keep stop identities across edits so public selections and stop-specific
    // fares retain their foreign keys. Temporary orders permit safe reordering.
    for (let i=0;i<existing.length;i++) await query('UPDATE route_stops SET stop_order=? WHERE id=?',[60000+i,existing[i].id],conn);
    let order = 1;
    for (const s of b.stops) {
      const old = existing.find(x=>!retained.has(x.id) && Number(s.id)===x.id)
        || existing.find(x=>!retained.has(x.id) && (s.terminal_id ? Number(s.terminal_id)===Number(x.terminal_id) : !x.terminal_id && normalizeName(s.name)===normalizeName(x.name)));
      const values = [order++,s.name,s.terminal_id || null,s.latitude ?? null,s.longitude ?? null,
        s.is_boarding === false || s.is_boarding === 0 ? 0 : 1,s.is_dropoff === false || s.is_dropoff === 0 ? 0 : 1,s.notes || null];
      if(old) {
        retained.add(old.id);
        const sameTerminal = s.terminal_id && Number(s.terminal_id)===Number(old.terminal_id);
        const moved = require('./journey.service').distance(old,s) > .25;
        if(!sameTerminal && (Number(s.terminal_id || 0)!==Number(old.terminal_id || 0) || normalizeName(s.name)!==normalizeName(old.name) || moved)) changedScope.push(old.id);
        await query('UPDATE route_stops SET stop_order=?,name=?,terminal_id=?,latitude=?,longitude=?,is_boarding=?,is_dropoff=?,notes=? WHERE id=? AND route_id=?',[...values,old.id,routeId],conn);
      } else await query("INSERT INTO route_stops (stop_order,name,terminal_id,latitude,longitude,is_boarding,is_dropoff,notes,route_id) VALUES (?,?,?,?,?,?,?,?,?) RETURNING id",[...values,routeId],conn);
    }
    const removed=existing.filter(s=>!retained.has(s.id)).map(s=>s.id);
    const invalidScopes=[...removed,...changedScope];
    if(invalidScopes.length) await query("UPDATE fares SET is_current=0 WHERE route_id=? AND fare_type='stop_to_stop' AND (origin_stop_id IN (?) OR destination_stop_id IN (?))",[routeId,invalidScopes,invalidScopes],conn);
    if(removed.length) {
      await query('DELETE FROM route_stops WHERE route_id=? AND id IN (?)',[routeId,removed],conn);
    }
    await query("UPDATE fares f SET is_current=0 FROM route_stops a, route_stops z WHERE a.id=f.origin_stop_id AND z.id=f.destination_stop_id AND f.route_id=? AND f.fare_type='stop_to_stop' AND a.stop_order>=z.stop_order",[routeId],conn);
  }
  if (Array.isArray(b.terminals)) {
    await query('DELETE FROM route_terminals WHERE route_id = ?', [routeId], conn);
    const seen = new Set();
    for (const t of b.terminals) {
      if (seen.has(t.terminal_id)) continue;
      seen.add(t.terminal_id);
      await query('INSERT INTO route_terminals (route_id, terminal_id, role) VALUES (?, ?, ?)', [routeId, t.terminal_id, t.role], conn);
    }
  }
  if (Array.isArray(b.alternative_route_ids)) {
    await query('DELETE FROM route_alternatives WHERE route_id = ?', [routeId], conn);
    for (const alt of new Set(b.alternative_route_ids)) {
      if (Number(alt) === Number(routeId)) continue;
      await query("INSERT INTO route_alternatives (route_id, alternative_route_id) VALUES (?, ?) RETURNING id", [routeId, alt], conn);
    }
  }
}

exports.createRoute = asyncHandler(async (req, res) => {
  let b;
  const id = await transaction(async (conn) => {
    b = await prepareRoute({ ...req.body, _administratorId:req.user.id }, null, conn);
    b.path.reviewed_by=req.user.id;
    const { cols, vals } = pick(b, ROUTE_FIELDS);
    const r = await query(insertSql('routes', cols), vals, conn);
    await writeRouteChildren(conn, r.insertId, b);
    await saveRouteFare(conn,r.insertId,req.body.fare,req.user.id);
    return r.insertId;
  });
  await audit(req, 'route.created', 'route', id, { code: b.code, name: b.name, stops: (b.stops || []).length });
  created(res, { id, routing_warning:b.routing_warning || null });
});

exports.updateRoute = asyncHandler(async (req, res) => {
  const before = await getOr404('routes', req.params.id, 'Route');
  let b;
  await transaction(async (conn) => {
    b = await prepareRoute({ ...req.body, _administratorId:req.user.id }, before, conn);
    b.path.reviewed_by=req.user.id;
    const { cols, vals } = pick(b, ROUTE_FIELDS);
    if (cols.length) await query(`UPDATE routes SET ${cols.join(', ')} WHERE id = ?`, [...vals, before.id], conn);
    await query(`UPDATE route_fare_rules SET approved_by=NULL${Array.isArray(b.stops) ? ', origin_stop_id=NULL, destination_stop_id=NULL' : ''} WHERE route_id=?`, [before.id], conn);
    await writeRouteChildren(conn, before.id, b);
    await saveRouteFare(conn,before.id,req.body.fare,req.user.id);
  });
  await audit(req, 'route.updated', 'route', before.id, {
    before: { code: before.code, name: before.name, origin: before.origin, destination: before.destination, status: before.status },
    changes: { ...b, stops: b.stops ? `${b.stops.length} stops` : undefined },
  });
  ok(res, { id: before.id, routing_warning:b.routing_warning || null });
});

exports.setRouteStatus = asyncHandler(async (req, res) => {
  const r = await getOr404('routes', req.params.id, 'Route');
  const status = req.body.status;
  if (!['active', 'inactive', 'suspended', 'archived'].includes(status)) throw ApiError.badRequest('Invalid status.');
  if (status === 'active') {
    const [valid] = await query('SELECT r.id FROM routes r WHERE r.id=? AND '+routeService.publicRouteSql().replace("r.status = 'active'",'1=1'), [r.id]);
    if (!valid) throw new ApiError(422,'Review the origin terminal and destination locations before activating.');
  }
  await query(`UPDATE routes SET status = ?, updated_by = ?${status==='active'?', published_by = ?, published_at = NOW()':''} WHERE id = ?`,
    [status,req.user.id,...(status==='active'?[req.user.id]:[]),r.id]);
  await audit(req, 'route.status_changed', 'route', r.id, { from: r.status, to: status });
  ok(res, { id: r.id, status });
});

/** Reuse the normal publication gates without replacing stop IDs or fare history. */
exports.approveImportedRoute = async (routeId,userId,conn) => {
  const [before]=await query('SELECT * FROM routes WHERE id=? FOR UPDATE',[routeId],conn);
  if(!before)throw ApiError.notFound('Route not found.');
  if(before.verification_status==='verified' && before.status==='active')return { id:before.id,unchanged:true };
  const stops=await query('SELECT * FROM route_stops WHERE route_id=? ORDER BY stop_order',[routeId],conn);
  const [stored]=await query('SELECT * FROM route_paths WHERE route_id=?',[routeId],conn);
  const segments=stored?require('./route-path.service').readSegments(stored.segments):[];
  if (!segments) throw ApiError.badRequest('Stored road geometry is invalid. Regenerate it before publishing.');
  const path=stored?{ ...stored,segments }: {segments:[]};
  path.segments=path.segments.map(s=>({ ...s,road_reviewed:true }));
  const b=await prepareRoute({ ...before,stops,path,status:'active',verification_status:'verified',verified_at:municipalDate(),publication_action:'publish',accuracy_confirmed:true,_administratorId:userId },before,conn);
  const { cols,vals }=pick(b,ROUTE_FIELDS);
  await query(`UPDATE routes SET ${cols.join(',')} WHERE id=?`,[...vals,routeId],conn);
  await query('UPDATE route_paths SET segments=?,approved=1,reviewed_by=?,distance_km=?,evidence_reference=? WHERE route_id=?',
    [JSON.stringify(b.path.segments),userId,b.path.distance_km,b.path.evidence_reference,routeId],conn);
  for(let i=0;i<b.stops.length;i++){const s=b.stops[i];await query('UPDATE route_stops SET name=?,latitude=?,longitude=? WHERE route_id=? AND stop_order=?',[s.name,s.latitude,s.longitude,routeId,i+1],conn);}
  return { id:routeId };
};

async function saveRouteFare(conn,routeId,amount,userId) {
  if (amount === undefined || amount === null || amount === '') return;
  await query("UPDATE fares SET is_current=0 WHERE route_id=? AND passenger_category='regular' AND service_type='standard' AND is_current=1", [routeId],conn);
  await query("INSERT INTO fares (route_id,passenger_category,service_type,fare_type,amount_min,amount_max,effective_date,is_current,verification_status,created_by,updated_by,published_by,published_at) VALUES (?,'regular','standard','fixed',?,?,?,1,'unverified',?,?,?,NOW()) RETURNING id", [routeId,amount,amount,municipalDate(),userId,userId,userId],conn);
}

// Soft deletion preserves legitimate history and foreign-key references.
exports.deleteRoute = asyncHandler(async(req,res)=>{
 const row=await getOr404('routes',req.params.id,'route');
 await transaction(async conn=>{
  const [locked]=await query('SELECT id FROM routes WHERE id=? FOR UPDATE',[row.id],conn);

  const [{assignments}]=await query("SELECT COUNT(*) AS assignments FROM vehicle_assignments WHERE route_id=? AND is_active=1 AND (end_date IS NULL OR end_date>=CURRENT_DATE)",[row.id],conn);
  if(assignments)throw new ApiError(409,'End active assignments before deleting this route.');
  await query("UPDATE routes SET status='archived',updated_by=? WHERE id=?",[req.user.id,row.id],conn);
 });
 await audit(req,'route.deleted','route',row.id,{preserved_history:true});ok(res,{id:row.id,archived:true});
});
