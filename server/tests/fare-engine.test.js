const { test } = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { calculateFare, selectApplicableRule, totalFares, validateRule } = require('../src/modules/fares/fare-engine');
const { assertPdfBuffer, extractTextFromPdfBuffer, parseFareCandidatesFromText, processUploadedPdf } = require('../src/modules/fares/pdf-extractor.service');
const { isInNaic, checkMainRoadProximity } = require('../src/modules/terminals/naic-boundary');
const { fetchSource } = require('../src/modules/terminals/research-pipeline.service');
const db = require('../src/config/db');
require('node:test').after(() => db.pool.end());

// Synthetic tariff arithmetic only; none of these numbers are Naic fare data.
const rule = {
  id: 1,
  currency: 'PHP',
  fare_type: 'distance',
  verification_status: 'verified',
  effective_from: '2020-01-01',
  base_fare: '10.00',
  base_distance_km: '2.000',
  additional_rate: '1.2500',
  rounding_increment: '0.25',
  formula_json: {
    rounding: 'nearest_half_up',
    distance_rounding: 'exact_metre',
    discount_order: 'before_rounding',
    discount_bps: { student: 2000, senior: 2000, pwd: 2000 },
  },
};

test('decimal distance arithmetic and source-specified discounts use exact integer computation', () => {
  assert.equal(calculateFare(rule, 3000, 'regular').amount, '11.25');
  assert.equal(calculateFare(rule, 3000, 'student').amount, '9.00');
  assert.equal(calculateFare(rule, 3000, 'pwd').computation.discount_bps, 2000);
  assert.throws(() => calculateFare(rule, 3000, 'student+pwd'));
});

test('started-kilometre rounding differs from exact metres only when tariff specifies it', () => {
  const r = { ...rule, formula_json: { ...rule.formula_json, distance_rounding: 'ceil_km' } };
  assert.equal(calculateFare(r, 2001).amount, '11.25');
  assert.equal(calculateFare(rule, 2001).amount, '10.00');
});

test('expired, incomplete and unverified tariffs cannot produce official quotes', () => {
  assert.throws(() => calculateFare({ ...rule, verification_status: 'unverified' }, 3000));
  assert.throws(() => calculateFare({ ...rule, effective_until: '2021-01-01' }, 3000));
  assert.throws(() => validateRule({ ...rule, additional_rate: null }));
  assert.throws(() => calculateFare(rule, null));
});

test('fixed fare and combined segment totals require every segment and do not stack discounts', () => {
  const fixed = { ...rule, fare_type: 'fixed', fixed_fare: '8.25' };
  assert.equal(calculateFare(fixed, null).amount, '8.25');
  assert.equal(totalFares([{ amount: '8.25' }, { amount: '11.25' }]).amount, '19.50');
  assert.equal(totalFares([{ amount: '8.25' }, { amount: null }]).amount, null);
});

test('rounding never truncates a positive sub-cent distance charge before a ceiling', () => {
  const r = {
    ...rule,
    base_fare: '0.00',
    base_distance_km: '0.000',
    additional_rate: '0.0001',
    rounding_increment: '0.01',
    formula_json: { ...rule.formula_json, rounding: 'ceil' },
  };
  assert.equal(calculateFare(r, 1).amount, '0.01');
});

test('stop-to-stop, intermediate destination, and special-trip fares calculate accurately', () => {
  const advancedRule = {
    ...rule,
    formula_json: {
      ...rule.formula_json,
      special_trip_fare: '60.00',
      stop_fares: {
        '10->20': '15.00',
        'to:market area': '18.00',
      },
    },
  };
  // Stop-to-stop by stop IDs
  const stopPair = calculateFare(advancedRule, 3000, 'regular', '2026-11-26', { originStopId: 10, destinationStopId: 20 });
  assert.equal(stopPair.amount, '15.00');
  assert.equal(stopPair.calculation_mode, 'stop_to_stop');

  // Stop-to-stop with student discount (20% off 15.00 = 12.00)
  const stopPairDiscount = calculateFare(advancedRule, 3000, 'student', '2026-11-26', { originStopId: 10, destinationStopId: 20 });
  assert.equal(stopPairDiscount.amount, '12.00');

  // Intermediate destination by stop name
  const interDest = calculateFare(advancedRule, 3000, 'regular', '2026-11-26', { destinationStopName: 'Market Area' });
  assert.equal(interDest.amount, '18.00');

  // Special-trip tricycle charter rate
  const specialTrip = calculateFare(advancedRule, 3000, 'regular', '2026-11-26', { serviceType: 'special' });
  assert.equal(specialTrip.amount, '60.00');
  assert.equal(specialTrip.calculation_mode, 'special_trip');
});

test('operator-specific, TODA-specific, and stop-pair tariff rule selection resolves specificity and rejects ambiguity', () => {
  const generalRule = { id: 1, operator_id: null, origin_stop_id: null, destination_stop_id: null, service_type: 'standard' };
  const todaRule = { id: 2, operator_id: 5, origin_stop_id: null, destination_stop_id: null, service_type: 'shared' };
  const stopPairRule = { id: 3, operator_id: 5, origin_stop_id: 101, destination_stop_id: 102, service_type: 'shared' };

  // Operator/TODA-specific rule takes precedence over general rule when operatorId=5
  assert.equal(selectApplicableRule([generalRule, todaRule], { operatorId: 5, serviceType: 'shared' }).rule.id, 2);

  // Stop-pair rule takes precedence over general TODA rule when stop pair matches
  assert.equal(selectApplicableRule([generalRule, todaRule, stopPairRule], { operatorId: 5, originStopId: 101, destinationStopId: 102, serviceType: 'shared' }).rule.id, 3);

  // Conflicting rules with equal specificity return null (ambiguous)
  const conflictA = { id: 10, operator_id: null, origin_stop_id: null, destination_stop_id: null, service_type: 'standard' };
  const conflictB = { id: 11, operator_id: null, origin_stop_id: null, destination_stop_id: null, service_type: 'standard' };
  assert.equal(selectApplicableRule([conflictA, conflictB], {}).rule, null);
});

test('PDF fare matrix extractor validates magic bytes, decompresses text streams, and extracts candidate fare rows', async () => {
  assert.throws(() => assertPdfBuffer(Buffer.from('not-a-valid-pdf-header-with-more-than-16-bytes')), /not a valid PDF/);

  const streamContent = 'BT /F1 12 Tf (LTFRB Traditional Jeepney Fare Matrix) Tj T* (Effective October 08, 2023) Tj T* (First 4 km base fare PHP 13.00) Tj T* (Additional PHP 1.80 per km) Tj T* (20% discount for student, senior, pwd) Tj T* (1 km 13.00 10.40) Tj T* (5 km 14.80 11.84) Tj ET';
  const compressed = zlib.deflateSync(Buffer.from(streamContent, 'latin1'));
  const pdfHeader = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Filter /FlateDecode /Length ' + compressed.length + ' >>\nstream\n', 'latin1');
  const pdfFooter = Buffer.from('\nendstream\nendobj\n%%EOF\n', 'latin1');
  const pdfBuffer = Buffer.concat([pdfHeader, compressed, pdfFooter]);

  const { text } = extractTextFromPdfBuffer(pdfBuffer);
  assert.match(text, /Traditional Jeepney Fare Matrix/);
  assert.match(text, /First 4 km base fare PHP 13\.00/);

  const parsed = parseFareCandidatesFromText(text);
  assert.equal(parsed.vehicle_class, 'traditional_jeepney');
  assert.equal(parsed.base_fare, '13.00');
  assert.equal(parsed.base_distance_km, '4.000');
  assert.equal(parsed.additional_rate, '1.80');
  assert.equal(parsed.effective_from, '2023-10-08');
  assert.equal(parsed.table_rows.length, 2);

  const fullResult = await processUploadedPdf(pdfBuffer, 'ltfrb-puj-matrix.pdf', null);
  assert.equal(fullResult.extraction_method, 'pdf_text_stream');
  assert.equal(fullResult.requires_manual_transcription, false);
  assert.equal(fullResult.content_hash.length, 64);
});

test('municipal boundary and main-road frontage proximity verification classifies coordinates accurately', () => {
  // Saulog terminal along Antero Soriano Highway in Naic
  const saulogCheck = checkMainRoadProximity(14.32178, 120.77184);
  assert.equal(saulogCheck.inside_naic, true);
  assert.equal(saulogCheck.frontage_assessment, 'direct_frontage');
  assert.ok(saulogCheck.road_distance_metres <= 80);

  // Point outside Naic (e.g. Tanza / Trece area)
  const outsideCheck = checkMainRoadProximity(14.39, 120.88);
  assert.equal(outsideCheck.inside_naic, false);
  assert.equal(outsideCheck.frontage_assessment, 'outside_naic_boundary');
  assert.equal(isInNaic(14.39, 120.88), false);
});

test('research fetch respects robots and does not request disallowed source', async () => {
  let calls = 0;
  const result = await fetchSource({ url: 'https://example.gov.ph/private/matrix' }, async () => {
    calls++;
    return new Response('User-agent: *\nDisallow: /private', { status: 200 });
  });
  assert.equal(result.status, 'robots_disallowed');
  assert.equal(calls, 1);
});

test('research records failed HTTP access honestly and archives successful content by hash', async () => {
  const blocked = await fetchSource(
    { url: 'https://example.gov.ph/matrix' },
    async (url) => (String(url).endsWith('robots.txt') ? new Response('', { status: 404 }) : new Response('', { status: 403 }))
  );
  assert.equal(blocked.status, 'http_403');
  const retrieved = await fetchSource(
    { url: 'https://example.gov.ph/matrix' },
    async (url) => (String(url).endsWith('robots.txt') ? new Response('', { status: 404 }) : new Response('document', { status: 200 }))
  );
  assert.equal(retrieved.bytes.toString(), 'document');
  assert.equal(retrieved.hash.length, 64);
});

test('research fetch follows permitted same-domain HTTPS redirects such as api.openstreetmap.org -> www.openstreetmap.org', async () => {
  const redirected = await fetchSource(
    { url: 'https://api.openstreetmap.org/api/0.6/node/2097822503.json' },
    async (url) => {
      if (url === 'https://api.openstreetmap.org/robots.txt') {
        return new Response('', { status: 301, headers: { location: 'https://www.openstreetmap.org/robots.txt' } });
      }
      if (url === 'https://www.openstreetmap.org/robots.txt') {
        return new Response('User-agent: *\nAllow: /\n', { status: 200 });
      }
      return new Response('{"elements":[{"type":"node","id":2097822503,"lat":14.32178,"lon":120.77184}]}', { status: 200 });
    }
  );
  assert.equal(redirected.status, 'retrieved');
});
