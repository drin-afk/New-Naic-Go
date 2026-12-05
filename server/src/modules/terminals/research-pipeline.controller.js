const path = require('node:path');
const crypto = require('node:crypto');
const { query, transaction } = require('../../config/db');
const { asyncHandler, ok, created, ApiError } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { terminalSuggestions, routeSuggestions } = require('./research-suggestions');
const { completeness, runPipeline } = require('./research-pipeline.service');
const { validateRule, calculateFare, selectApplicableRule, totalFares, tariffDate, validDate } = require('../fares/fare-engine');
const { processUploadedPdf } = require('../fares/pdf-extractor.service');

exports.completeness = asyncHandler(async (req, res) => ok(res, await completeness()));

exports.startResearch = asyncHandler(async (req, res) => {
  const run = await query("INSERT INTO research_runs (status,actor_id) VALUES ('running',?) RETURNING id", [req.user.id]);
  created(res, { id: run.insertId, status: 'running' });
  runPipeline(run.insertId).catch(() => {});
});

exports.researchRun = asyncHandler(async (req, res) => {
  const [run] = await query('SELECT * FROM research_runs WHERE id=?', [req.params.id]);
  if (!run) throw ApiError.notFound('Research run not found.');
  ok(res, { ...run, summary: typeof run.summary_json === 'string' ? JSON.parse(run.summary_json) : run.summary_json });
});

exports.reviewQueue = asyncHandler(async (req, res) => {
  const params = [];
  let where = '1=1';
  if (['pending', 'reviewed', 'rejected'].includes(req.query.status)) {
    where = 'q.review_status=?';
    params.push(req.query.status);
  }
  ok(res, await query(`SELECT q.*,s.document_title,s.document_url FROM research_reviews q LEFT JOIN research_sources s ON s.id=q.source_id WHERE ${where} ORDER BY q.id DESC LIMIT 200`, params));
});

exports.reviewResearch = asyncHandler(async (req, res) => {
  const { ids, status } = req.body;
  if (!Array.isArray(ids) || !ids.length || ids.length > 100 || ids.some((id) => !Number.isInteger(id) || id < 1) || !['reviewed', 'rejected'].includes(status)) {
    throw ApiError.badRequest('Select valid research records and a review decision.');
  }
  await query('UPDATE research_reviews SET review_status=?,reviewed_by=?,reviewed_at=NOW() WHERE id IN (?)', [status, req.user.id, ids]);
  await audit(req, 'research.reviewed', 'research_queue', null, { ids, status });
  ok(res, { reviewed: ids.length, notice: 'Research review does not verify terminal data or approve fares.' });
});

exports.autofill = asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 150);
  if (q.length < 3) return ok(res, { matches: [] });
  const matches = await query(
    `SELECT t.*,p.source_url,p.admin_notes FROM terminals t LEFT JOIN terminal_research_profiles p ON p.terminal_id=t.id
     WHERE t.name ILIKE ? OR t.address ILIKE ? OR EXISTS (SELECT 1 FROM terminal_research_entries e WHERE e.terminal_id=t.id AND e.claimed_name ILIKE ?) LIMIT 10`,
    Array(3).fill('%' + q + '%')
  );
  for (const t of matches) {
    t.vehicle_type_ids = (await query('SELECT vehicle_type_id FROM terminal_vehicle_types WHERE terminal_id=?', [t.id])).map((r) => r.vehicle_type_id);
    t.operator_links = await query('SELECT * FROM terminal_operators WHERE terminal_id=?', [t.id]);
  }
  const candidates = await terminalSuggestions(q, matches, query);
  ok(res, { matches, candidates });
});

exports.routeAutofill = asyncHandler(async (req, res) => {
  const service = require('../routes/route.service');
  const from = String(req.query.from || '').slice(0, 150);
  const to = String(req.query.to || '').slice(0, 150);
  if (!from && !to) return ok(res, { matches: [] });
  const matches = (await service.loadRoutes({ includeInactive: true })).filter(
    (r) => (!from || service.placeMatches(from, r.origin)) && (!to || service.placeMatches(to, r.destination))
  );
  ok(res, { matches: matches.slice(0, 10), candidates: await routeSuggestions(from, to, matches, query) });
});

exports.registerSource = asyncHandler(async (req, res) => {
  const b = req.body;
  let url;
  try { url = new URL(b.document_url); } catch { throw ApiError.badRequest('Provide an official document URL.'); }
  if (
    url.protocol !== 'https:'
    || !/(^|\.)(gov\.ph|sbnaic\.com)$/.test(url.hostname)
    || !['fare_matrix', 'ordinance_fulltext'].includes(b.source_type)
    || typeof b.document_title !== 'string'
    || b.document_title.length > 255
    || typeof b.evidence_excerpt !== 'string'
    || b.evidence_excerpt.length < 20
    || b.evidence_excerpt.length > 5000
  ) {
    throw ApiError.badRequest('Provide a reviewed official full document and its page/extraction reference.');
  }
  const key = crypto.createHash('sha256').update(b.document_url).digest('hex');
  await query(
    `INSERT INTO research_sources (source_key,source_type,document_title,document_url,organization,evidence_excerpt,confidence,retrieval_status,retrieved_at,verification_notes)
     VALUES (?,?,?,?,?,?,'official_primary','staff_document_review',NOW(),?) ON CONFLICT DO NOTHING RETURNING id`,
    [key, b.source_type, b.document_title, b.document_url, url.hostname, b.evidence_excerpt, 'Registered by administrator after document review; not automatically verified.']
  );
  await audit(req, 'source.registered', 'research_source', null, { key });
  ok(res, { key });
});

/**
 * Upload an official PDF fare matrix or municipal ordinance, archive the document by SHA-256 hash,
 * extract text (or run OCR fallback when scanned), and return parsed fare table candidates for review.
 */
exports.extractPdfSource = asyncHandler(async (req, res) => {
  const file = req.file || (Array.isArray(req.files) ? req.files[0] : null);
  if (!file || !file.buffer) {
    throw ApiError.badRequest('Attach a PDF document to extract.');
  }
  const storageDir = path.resolve(__dirname, '../../../storage/research');
  const extraction = await processUploadedPdf(file.buffer, file.originalname, storageDir);
  await audit(req, 'research.pdf_extracted', 'research_pdf', null, {
    hash: extraction.content_hash,
    method: extraction.extraction_method,
    size_bytes: extraction.size_bytes,
  });
  ok(res, extraction);
});

/**
 * Convert an administrator-reviewed PDF extraction into a registered official research source
 * and an unverified draft fare_rules candidate requiring explicit administrator verification.
 */
exports.createDraftRuleFromPdf = asyncHandler(async (req, res) => {
  const b = req.body;
  if (
    typeof b.document_title !== 'string'
    || b.document_title.trim().length < 3
    || b.document_title.length > 255
    || !['fare_matrix', 'ordinance_fulltext'].includes(b.source_type)
    || typeof b.evidence_excerpt !== 'string'
    || b.evidence_excerpt.trim().length < 15
    || typeof b.vehicle_class !== 'string'
    || !b.vehicle_class.trim()
    || b.vehicle_class.length > 80
  ) {
    throw ApiError.badRequest('Provide the document title, source type, vehicle classification, and reviewed extracted evidence excerpt.');
  }

  let docUrl = null;
  let org = typeof b.organization === 'string' && b.organization.trim() ? b.organization.trim().slice(0, 150) : 'Uploaded official PDF';
  if (b.document_url && String(b.document_url).trim()) {
    try {
      const parsed = new URL(b.document_url);
      if (parsed.protocol !== 'https:' || !/(^|\.)(gov\.ph|sbnaic\.com)$/.test(parsed.hostname)) {
        throw new Error('Invalid domain');
      }
      docUrl = parsed.href;
      if (!b.organization) org = parsed.hostname;
    } catch {
      throw ApiError.badRequest('If an official URL is provided, it must be an HTTPS gov.ph or sbnaic.com URL.');
    }
  }

  const contentHash = typeof b.content_hash === 'string' && /^[a-f0-9]{64}$/i.test(b.content_hash) ? b.content_hash.toLowerCase() : null;
  const storedFileName = contentHash ? `${contentHash}.pdf` : null;
  const extractionMethod = typeof b.extraction_method === 'string' ? b.extraction_method.slice(0, 40) : 'pdf_review';
  const sourceKey = `pdf-${(contentHash || crypto.createHash('sha256').update(`${b.document_title}:${b.evidence_excerpt}`).digest('hex')).slice(0, 32)}`;

  const scales = { base_fare: 2, base_distance_km: 3, additional_rate: 4, fixed_fare: 2, rounding_increment: 2 };
  for (const [field, scale] of Object.entries(scales)) {
    if (b[field] != null && b[field] !== '' && !new RegExp(`^\\d{1,7}(\\.\\d{1,${scale}})?$`).test(String(b[field]))) {
      throw ApiError.badRequest(`Invalid decimal format for ${field}.`);
    }
  }
  if (b.effective_from != null && b.effective_from !== '' && !validDate(b.effective_from)) {
    throw ApiError.badRequest('Use a valid YYYY-MM-DD effective date.');
  }

  const result = await transaction(async (conn) => {
    await conn.query(
      `INSERT INTO research_sources
        (source_key, source_type, document_title, document_url, organization, evidence_excerpt, confidence, retrieval_status, retrieved_at, content_hash, stored_file_name, extraction_method, verification_notes, last_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, 'official_primary', 'pdf_extracted_review', NOW(), ?, ?, ?, ?, NOW())
       ON CONFLICT (source_key) DO UPDATE SET
         document_title = EXCLUDED.document_title,
         evidence_excerpt = EXCLUDED.evidence_excerpt,
         content_hash = COALESCE(EXCLUDED.content_hash, research_sources.content_hash),
         stored_file_name = COALESCE(EXCLUDED.stored_file_name, research_sources.stored_file_name),
         extraction_method = COALESCE(EXCLUDED.extraction_method, research_sources.extraction_method),
         last_checked_at = NOW() RETURNING id`,
      [
        sourceKey,
        b.source_type,
        b.document_title.trim(),
        docUrl,
        org,
        b.evidence_excerpt.trim().slice(0, 5000),
        contentHash,
        storedFileName,
        extractionMethod,
        'Archived from uploaded PDF and reviewed by administrator; tariff rule created as unverified draft.',
      ]
    );
    const [[sourceRow]] = await conn.query('SELECT id FROM research_sources WHERE source_key = ?', [sourceKey]);

    const ruleKey = `${b.vehicle_class.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_')}-pdf-${sourceKey.slice(4, 16)}`;
    const fareType = b.fare_type === 'fixed' ? 'fixed' : 'distance';
    const formulaJson = b.formula_json && typeof b.formula_json === 'object' ? JSON.stringify(b.formula_json) : null;

    await conn.query(
      `INSERT INTO fare_rules
        (rule_key, source_id, vehicle_class, fare_type, currency, base_fare, base_distance_km, additional_rate, fixed_fare, rounding_increment, formula_json, effective_from, verification_status, notes)
       VALUES (?, ?, ?, ?, 'PHP', ?, ?, ?, ?, ?, ?, ?, 'unverified', ?)
       ON CONFLICT (rule_key) DO UPDATE SET
         source_id = EXCLUDED.source_id,
         fare_type = EXCLUDED.fare_type,
         base_fare = EXCLUDED.base_fare,
         base_distance_km = EXCLUDED.base_distance_km,
         additional_rate = EXCLUDED.additional_rate,
         fixed_fare = EXCLUDED.fixed_fare,
         rounding_increment = EXCLUDED.rounding_increment,
         formula_json = COALESCE(EXCLUDED.formula_json, fare_rules.formula_json),
         effective_from = EXCLUDED.effective_from,
         verification_status = 'unverified',
         notes = EXCLUDED.notes RETURNING id`,
      [
        ruleKey,
        sourceRow.id,
        b.vehicle_class.trim(),
        fareType,
        b.base_fare || null,
        b.base_distance_km || null,
        b.additional_rate || null,
        b.fixed_fare || null,
        b.rounding_increment || '0.25',
        formulaJson,
        b.effective_from || null,
        b.notes || 'Draft tariff candidate extracted from uploaded PDF. Requires administrator verification before route assignment or publication.',
      ]
    );
    const [[ruleRow]] = await conn.query('SELECT id FROM fare_rules WHERE rule_key = ?', [ruleKey]);
    return { source_id: sourceRow.id, source_key: sourceKey, rule_id: ruleRow.id, rule_key: ruleKey };
  });

  await audit(req, 'fare_rule.draft_from_pdf', 'fare_rule', result.rule_id, result);
  created(res, { ...result, verification_status: 'unverified' });
});

exports.saveRule = asyncHandler(async (req, res) => {
  const [before] = await query('SELECT * FROM fare_rules WHERE id=?', [req.params.id]);
  if (!before) throw ApiError.notFound('Rule not found.');
  const b = { ...before, ...req.body, id: before.id };
  if (!Number.isInteger(Number(b.source_id)) || Number(b.source_id) < 1 || typeof b.vehicle_class !== 'string' || b.vehicle_class.length > 80 || b.currency !== 'PHP') {
    throw ApiError.badRequest('Invalid tariff identity or currency.');
  }
  const scales = { base_fare: 2, base_distance_km: 3, additional_rate: 4, fixed_fare: 2, rounding_increment: 2 };
  for (const [field, scale] of Object.entries(scales)) {
    if (b[field] != null && !new RegExp('^\\d{1,7}(\\.\\d{1,' + scale + '})?$').test(String(b[field]))) {
      throw ApiError.badRequest('Use documented nonnegative decimals: whole centavos for fares and rounding, whole metres for base distance, and up to four decimal places for the per-km rate.');
    }
  }
  for (const field of ['effective_from', 'effective_until']) {
    if (b[field] != null && !validDate(b[field])) throw ApiError.badRequest('Use a valid effective date.');
  }
  if (!['distance', 'fixed'].includes(b.fare_type)) throw ApiError.badRequest('Invalid fare type.');
  try {
    b.formula_json = typeof b.formula_json === 'string' ? JSON.parse(b.formula_json) : b.formula_json;
  } catch {
    throw ApiError.badRequest('Invalid fare formula JSON.');
  }
  if (!['unverified', 'verified', 'rejected'].includes(b.verification_status)) throw ApiError.badRequest('Invalid verification.');
  if (b.verification_status === 'verified') {
    try { validateRule(b); } catch (e) { throw ApiError.badRequest(e.message); }
    const [source] = await query('SELECT * FROM research_sources WHERE id=?', [b.source_id]);
    if (!source || source.confidence !== 'official_primary' || !['fare_matrix', 'ordinance_fulltext'].includes(source.source_type)) {
      throw ApiError.badRequest('A government announcement or index is insufficient: register and select the complete official matrix/ordinance.');
    }
  }
  const fields = ['source_id', 'vehicle_class', 'fare_type', 'base_fare', 'base_distance_km', 'additional_rate', 'fixed_fare', 'rounding_increment', 'effective_from', 'effective_until', 'verification_status', 'notes'];
  if (b.effective_until && b.effective_from > b.effective_until) throw ApiError.badRequest('Invalid tariff effective period.');
  await transaction(async (conn) => {
    await conn.query(
      `UPDATE fare_rules SET ${fields.map((k) => k + '=?').join(',')},formula_json=?,reviewed_by=?,last_reviewed_at=NOW() WHERE id=?`,
      [...fields.map((k) => b[k] ?? null), JSON.stringify(b.formula_json || null), req.user.id, b.id]
    );
    // A tariff review may change its class, dates or formula. Prior route-specific
    // approval cannot authorize the changed terms; retain evidence for reapproval.
    await conn.query('UPDATE route_fare_rules SET approved_by=NULL WHERE rule_id=?', [b.id]);
  });
  await audit(req, 'fare_rule.reviewed', 'fare_rule', b.id, { verification_status: b.verification_status, route_reapproval_required: true });
  ok(res, { id: b.id });
});

exports.linkRule = asyncHandler(async (req, res) => {
  const b = req.body;
  const [rule] = await query('SELECT * FROM fare_rules WHERE id=?', [b.rule_id]);
  const [route] = await query('SELECT r.*,vt.code AS vehicle_type FROM routes r JOIN vehicle_types vt ON vt.id=r.vehicle_type_id WHERE r.id=?', [b.route_id]);
  if (
    !rule
    || !route
    || rule.verification_status !== 'verified'
    || b.vehicle_class !== rule.vehicle_class
    || typeof b.applicability_evidence !== 'string'
    || b.applicability_evidence.length < 20
    || !Number.isSafeInteger(b.distance_metres)
    || b.distance_metres < 0
    || typeof b.distance_evidence !== 'string'
    || b.distance_evidence.length < 10
  ) {
    throw ApiError.badRequest('Route applicability, matching service class and documented fare distance are required.');
  }
  if (!rule.vehicle_class.includes(route.vehicle_type === 'jeepney' ? 'jeepney' : route.vehicle_type)) {
    throw ApiError.badRequest('Vehicle class does not match the route.');
  }
  const operatorId = b.operator_id ? Number(b.operator_id) : null;
  const originStopId = b.origin_stop_id ? Number(b.origin_stop_id) : null;
  const destinationStopId = b.destination_stop_id ? Number(b.destination_stop_id) : null;
  const serviceType = ['standard', 'shared', 'special'].includes(b.service_type) ? b.service_type : 'standard';

  await query(
    `INSERT INTO route_fare_rules
      (route_id, rule_id, operator_id, origin_stop_id, destination_stop_id, service_type, applicability_evidence, approved_by, distance_metres, distance_evidence)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (route_id,rule_id) DO UPDATE SET
       operator_id = EXCLUDED.operator_id,
       origin_stop_id = EXCLUDED.origin_stop_id,
       destination_stop_id = EXCLUDED.destination_stop_id,
       service_type = EXCLUDED.service_type,
       applicability_evidence = EXCLUDED.applicability_evidence,
       approved_by = EXCLUDED.approved_by,
       distance_metres = EXCLUDED.distance_metres,
       distance_evidence = EXCLUDED.distance_evidence`,
    [route.id, rule.id, operatorId, originStopId, destinationStopId, serviceType, b.applicability_evidence, req.user.id, b.distance_metres, b.distance_evidence]
  );
  await audit(req, 'fare_rule.assigned', 'route', route.id, { rule_id: rule.id, operator_id: operatorId, service_type: serviceType });
  ok(res, { linked: true });
});

exports.quote = asyncHandler(async (req, res) => {
  const ids = String(req.query.routes || '').split(',').map(Number);
  if (!ids.length || ids.length > 12 || ids.some((n) => !Number.isInteger(n) || n < 1)) {
    throw ApiError.badRequest('Select up to twelve route segments.');
  }
  const passenger = req.query.passenger || 'regular';
  if (!['regular', 'student', 'senior', 'pwd'].includes(passenger)) {
    throw ApiError.badRequest('Select an individual passenger category.');
  }
  const operatorId = req.query.operator_id ? Number(req.query.operator_id) : null;
  const originStopId = req.query.origin_stop ? Number(req.query.origin_stop) : null;
  const destinationStopId = req.query.destination_stop ? Number(req.query.destination_stop) : null;
  const serviceType = ['standard', 'shared', 'special'].includes(req.query.service_type) ? req.query.service_type : null;
  const customDistanceMetres = req.query.distance_metres != null && req.query.distance_metres !== '' ? Number(req.query.distance_metres) : null;

  const date = tariffDate();
  const segments = [];
  for (const id of ids) {
    const rules = await query(
      `SELECT f.*, x.distance_metres, x.operator_id, x.origin_stop_id, x.destination_stop_id, x.service_type,
              s.document_title, s.document_url
         FROM route_fare_rules x
         JOIN fare_rules f ON f.id=x.rule_id
         JOIN research_sources s ON s.id=f.source_id
         JOIN routes r ON r.id=x.route_id
        WHERE x.route_id=? AND x.approved_by IS NOT NULL
          AND ${require('../routes/route.service').publicRouteSql()}
          AND f.verification_status='verified'
          AND f.effective_from<=? AND (f.effective_until IS NULL OR f.effective_until>=?)`,
      [id, date, date]
    );

    const { rule: selected } = selectApplicableRule(rules, { operatorId, originStopId, destinationStopId, serviceType });
    if (!selected) {
      // A municipal fixed fare does not need a mathematical tariff. Use only
      // the confirmed current fare for this exact passenger/service/stop pair.
      // Distance fares still require a valid, approved official rule above.
      const publicRouteSql=require('../routes/route.service').publicRouteSql;
      const direct=await query(`SELECT f.* FROM fares f JOIN routes r ON r.id=f.route_id
        WHERE f.route_id=? AND ${publicRouteSql()} AND r.is_demo=0 AND f.is_current=1
          AND f.verification_status<>'demo' AND f.amount_min IS NOT NULL AND f.amount_min>=0 AND (f.effective_date IS NULL OR f.effective_date<=?)
          AND f.passenger_category=? AND f.service_type=?
          AND f.origin_stop_id  IS NOT DISTINCT FROM  ? AND f.destination_stop_id  IS NOT DISTINCT FROM  ?
          AND f.fare_type IN ('fixed','special','stop_to_stop')
          AND (f.fare_type<>'stop_to_stop' OR (f.origin_stop_id IS NOT NULL AND f.destination_stop_id IS NOT NULL))`,
        [id,date,passenger==='senior' || passenger==='pwd'?'senior_pwd':passenger,serviceType || 'standard',originStopId,destinationStopId]);
      if(direct.length===1) {
        const fare=direct[0];
        segments.push({ route_id:id,amount:Number(fare.amount_min).toFixed(2),currency:'PHP',passenger,
          label:'Published municipal fare',source:fare.source,source_url:/^https?:\/\//.test(fare.source)?fare.source:null,
          effective_from:fare.effective_date,last_reviewed_at:fare.verified_at,verification_status:fare.verification_status,service_type:fare.service_type });
        continue;
      }
      segments.push({ route_id: id, amount: null, label: 'Fare awaiting official confirmation.' });
      continue;
    }

    try {
      const dist = Number.isSafeInteger(customDistanceMetres) && customDistanceMetres >= 0 ? customDistanceMetres : selected.distance_metres;
      const calcOptions = {
        originStopId,
        destinationStopId,
        originStopName: req.query.origin_stop_name || null,
        destinationStopName: req.query.destination_stop_name || null,
        serviceType: serviceType || selected.service_type || 'standard',
      };
      const calculated = calculateFare(selected, dist, passenger, date, calcOptions);
      const regularCalculated = calculateFare(selected, dist, 'regular', date, calcOptions);
      segments.push({
        ...calculated,
        regular_amount: regularCalculated.amount,
        verification_status: 'verified',
        route_id: id,
        source: selected.document_title,
        source_url: selected.document_url,
      });
    } catch {
      segments.push({ route_id: id, amount: null, label: 'Fare awaiting official confirmation.' });
    }
  }
  ok(res, { segments, total: totalFares(segments) });
});
