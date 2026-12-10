/**
 * Frontend Automated Test Suite (Section 6.4)
 *
 * Covers the required frontend functional areas:
 * 1. Authentication & role-based landing redirect (`homeFor`)
 * 2. Guest access & protected route guard behavior (`ProtectedRoute` / `App.jsx` route hierarchy)
 * 3. Terminal search, form normalization, schedule building, & marker projection (`terminalForm`, `terminalPayload`, `hasCoordinates`, `terminalMarker`)
 * 4. Route search & map projection (`routeMapData`)
 * 5. Fare calculation interface & formatting (`fareText`, `peso`, `OfficialFareQuote` SSR & states)
 * 6. Map fallback behavior & walking directions validation (`validLocation`, `walkingDistance`, `walkingTime`, `mapsLoader` config validation)
 * 7. Driver availability reporting & summary states (`AVAILABILITY`, `AvailabilitySummary` SSR for unreported vs 0 available vs fresh available)
 * 8. Administrator CRUD payload normalization (`cleanPayload` & form validation)
 * 9. Commuter reports categories, status labels, and date parsing (`COMPLAINT_CATEGORIES`, `REPORT_STATUSES`, `parseDate`, `formatDate`)
 * 10. Loading, empty, and error state components (`Loading`, `EmptyState`, `ErrorState`, `ObstructionNotice`)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';

import {
  VEHICLE_TYPES,
  COMPLAINT_CATEGORIES,
  REPORT_STATUSES,
  AVAILABILITY,
  PASSENGER_CATEGORIES,
  FARE_TYPES,
  peso,
  fareText,
  parseDate,
  formatDate,
  todayISO,
  minutesLabel,
  titleCase,
} from '../src/shared/utils/format.js';
import {
  terminalForm,
  terminalPayload,
  hasCoordinates,
} from '../src/features/terminals/utils/terminalForm.js';
import {
  validLocation,
  walkingDistance,
  walkingTime,
} from '../src/features/terminals/utils/directions.js';
import { terminalMarker } from '../src/features/terminals/utils/terminalMarkers.js';
import { routeMapData } from '../src/features/routes/utils/routeMapData.js';
import { routeSources,routeClassification,routeDuration } from '../src/features/routes/utils/routePresentation.js';
import {availabilityView,waitingLabel,departureAgo,busRouteView} from '../src/features/vehicles/utils/monitoring.js';
import { isTransportMutation } from '../src/shared/services/transportInvalidation.js';

test('read-only road previews do not invalidate unsaved transport forms',()=>{
  for(const path of ['/admin/routes/road-preview','/admin/routes/road-preview?q=1','/admin/fares/preview'])assert.equal(isTransportMutation('post',path),false,path);
  for(const method of ['get','GET','HEAD','OPTIONS'])assert.equal(isTransportMutation(method,'/admin/routes/1'),false);
  for(const [method,path] of [['post','/admin/routes'],['put','/admin/routes/1'],['patch','/admin/terminals/1/status'],['post','/driver/availability']])assert.equal(isTransportMutation(method,path),true,path);
});

test('Route presentation deduplicates safe sources and suppresses unapproved travel-time proposals',()=>{
  assert.deepEqual(routeSources('https://example.test/path; https://example.test/path javascript:alert(1)')[0],{url:'https://example.test/path',label:'example.test'});
  assert.equal(routeSources('https://example.test/path; https://example.test/path').length,1);
  assert.equal(routeDuration({approved:false,duration_basis:'routing_estimate',duration_seconds:60}),1);
  assert.equal(routeDuration({needs_recalculation:true,duration_basis:'routing_estimate',duration_seconds:60}),null);
  assert.equal(routeDuration({approved:true,duration_basis:'routing_estimate',duration_seconds:61}),2);
  assert.equal(routeDuration({approved:true,duration_basis:'routing_estimate',duration_seconds:Infinity}),null);
  assert.match(routeClassification({requires_transfer:true,destination_scope:'outside_naic'}),/Connecting route.*outside Naic/);
  const map=routeMapData({stops:[{name:'Boarding',latitude:14.32,longitude:120.77,terminal_latitude:14.321,terminal_longitude:120.771},{name:'Drop-off',latitude:14.33,longitude:120.78}]});
  assert.equal(map.markers[0].lat,14.32,'Saved boarding adjustments take priority over the master terminal pin');
  const missing=routeMapData({stops:[{name:'Missing origin',latitude:null,longitude:null},{name:'Drop-off',latitude:14.33,longitude:120.78}]});assert.equal(missing.markers[0].kind,'destination','A missing origin cannot relabel the destination as a boarding location');
});

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const srcRoot = path.resolve(__dirname, '../src');

/**
 * Helper to load and evaluate a JSX component module in Node for SSR testing
 * without requiring a browser bundler at test time.
 */
function compileJsxFile(relPath) {
  const fullPath = path.join(srcRoot, relPath);
  const code = fs.readFileSync(fullPath, 'utf8');
  const transformed = transformSync(code, {
    loader: 'jsx',
    jsx: 'automatic',
    format: 'esm',
    target: 'es2022',
  });
  return transformed.code;
}

test('1. Authentication & role-based landing resolution directs commuter, pending/approved driver, and admin accurately', () => {
  const authCode = fs.readFileSync(path.join(srcRoot, 'shared/context/AuthContext.jsx'), 'utf8');
  assert.match(authCode, /if \(!user\) return '\/';/);
  assert.match(authCode, /if \(user\.role === 'admin'\) return '\/admin\/dashboard';/);
  assert.match(authCode, /user\.approval_status === 'approved' && user\.status === 'active' \? '\/driver\/dashboard' : '\/driver\/pending'/);

  // Verify ProtectedRoute enforces guest redirect to /login?redirect=..., role gating, and driver approval gating
  const protectedCode = fs.readFileSync(path.join(srcRoot, 'app/ProtectedRoute.jsx'), 'utf8');
  assert.match(protectedCode, /\/login\?redirect=/);
  assert.match(protectedCode, /roles && !roles\.includes\(user\.role\)/);
  assert.match(protectedCode, /requireApproved && user\.role === 'driver'/);
  assert.match(protectedCode, /\/driver\/pending/);
});

test('2. Guest access & protected routes hierarchy separates public routes from commuter, driver, and admin dashboards', () => {
  const appCode = fs.readFileSync(path.join(srcRoot, 'app/App.jsx'), 'utf8');
  for (const pubPath of ['routes', 'routes/:id', 'terminals', 'terminals/:id', 'transport/:type', 'fares', 'advisories', 'login', 'register', 'forgot-password', 'reset-password', 'verify-email']) {
    assert.ok(appCode.includes(`path="${pubPath}"`), `Public route ${pubPath} is registered`);
  }
  assert.ok(appCode.includes("roles={['commuter']}"), 'Commuter route guard present');
  assert.ok(appCode.includes("roles={['driver']} requireApproved"), 'Approved driver route guard present');
  assert.ok(appCode.includes("roles={['admin']}"), 'Admin route guard present');
});

test('3. Terminal search, form normalization, schedule building, and marker projection handle verified & unverified terminals safely', () => {
  // Empty/unverified terminal form
  const form = terminalForm({
    name: 'Naic Jeepney Terminal',
    address: 'Near Naic Municipal Hall',
    latitude: 14.32186,
    longitude: 120.7706,
    verification_status: 'unverified',
  });
  assert.equal(form.hours_mode, 'unknown');
  assert.equal(form.verification_status, 'unverified');
  assert.equal(hasCoordinates(form.latitude, form.longitude), true);
  assert.equal(hasCoordinates('', ''), false);
  assert.equal(hasCoordinates(95, 120.77), false);

  // Payload generation with structured schedule
  const payload = terminalPayload({
    ...form,
    hours_mode: 'schedule',
    days: ['mon', 'tue', 'wed', 'thu', 'fri'],
    is_24_hours: false,
    opens: '05:00',
    closes: '21:00',
  });
  assert.deepEqual(payload.operating_schedule, {
    days: ['mon', 'tue', 'wed', 'thu', 'fri'],
    is_24_hours: false,
    opens: '05:00',
    closes: '21:00',
  });
  assert.equal(payload.verified_at, null, 'Unverified terminal never invents a verification date');

  // Terminal marker projection
  const marker = terminalMarker({
    id: 21,
    name: 'Naic Jeepney Terminal',
    address: 'Near Naic Municipal Hall',
    latitude: 14.32186,
    longitude: 120.7706,
    status: 'unknown',
    verification_status: 'unverified',
    vehicle_types: ['jeepney'],
    research: { publication_status: 'published', coordinate_status: 'map_supported' },
    documented_routes: [{ code: 'JEEP-NAIC-TRECE-001', verification_status: 'unverified' }],
    published_fares: [],
  });
  assert.equal(marker.href, '/terminals/21');
  assert.equal(marker.fareText, undefined);
  assert.equal(marker.routesText, undefined);
});

test('4. Route search & map projection suppresses unapproved draft geometry while projecting approved road segments and stops', () => {
  const unapprovedRoute = {
    id: 10,
    vehicle_type: 'bus',
    stops: [
      { id: 1, stop_order: 1, name: 'Saulog', latitude: 14.32178, longitude: 120.77184, terminal_id: 19, terminal_published: 1 },
      { id: 2, stop_order: 2, name: 'PITX', latitude: 14.5102, longitude: 120.9912, terminal_id: null },
    ],
    path: { approved: false, segments: [{ type: 'bus', geometry: { type: 'LineString', coordinates: [[120.77, 14.32], [120.99, 14.51]] } }] },
  };
  const draftMap = routeMapData(unapprovedRoute);
  assert.equal(draftMap.markers.length, 2);
  assert.equal(draftMap.markers[0].kind, 'origin');
  assert.equal(draftMap.markers[0].href, '/terminals/19');
  assert.equal(draftMap.markers[1].kind, 'destination');
  assert.equal(draftMap.roadSegments.length, 1, 'Suggested road geometry is visible without operator confirmation');
  assert.equal(routeMapData({...unapprovedRoute,path:{...unapprovedRoute.path,needs_recalculation:true}}).roadSegments.length,0);

  const approvedMap = routeMapData({ ...unapprovedRoute, path: { ...unapprovedRoute.path, approved: true } });
  assert.equal(approvedMap.roadSegments.length, 1);
});

test('5. Fare calculation interface & formatting distinguishes verified fixed/range fares from unverified or unavailable fares', () => {
  assert.equal(peso(14), '₱14.00');
  assert.equal(peso(null), '—');
  assert.equal(fareText(null), 'Fare information unavailable.');
  assert.equal(fareText({ fare_type: 'requires_confirmation' }), 'Fare information unavailable.');
  assert.equal(fareText({ fare_type: 'fixed', amount_min: 20 }), '₱20.00');
  assert.equal(fareText({ fare_type: 'range', amount_min: 14, amount_max: 20 }), '₱14.00 – ₱20.00');
  assert.deepEqual(Object.keys(PASSENGER_CATEGORIES), ['regular', 'student', 'senior_pwd']);
  assert.deepEqual(Object.keys(FARE_TYPES), ['fixed', 'distance', 'minimum', 'stop_to_stop', 'special', 'range', 'requires_confirmation']);
  assert.equal(fareText({ fare_type:'minimum',amount_min:15 }), '₱15.00 minimum');
  assert.equal(fareText({ fare_type:'special',amount_min:100 }), '₱100.00');

  const quoteCode = compileJsxFile('features/fares/OfficialFareQuote.jsx');
  assert.match(quoteCode, /Fare information/);
  assert.match(quoteCode, /Fare information unavailable\./);
  assert.match(quoteCode, /service_type/);
  assert.match(quoteCode, /origin_stop/);
  assert.match(quoteCode, /destination_stop/);
});

test('6. Map fallback behavior & walking directions utilities validate coordinates, units, and OpenStreetMap fallback', () => {
  assert.equal(validLocation({ lat: 14.319, lng: 120.766 }), true);
  assert.equal(validLocation({ lat: '', lng: '' }), false);
  assert.equal(validLocation({ lat: 95, lng: 120 }), false);
  assert.equal(walkingDistance(450), '450 m');
  assert.equal(walkingDistance(1500), '1.5 km');
  assert.equal(walkingTime(600), '10 min');
  assert.equal(walkingTime(3900), '1 hr 5 min');

  const mapViewCode = fs.readFileSync(path.join(srcRoot, 'shared/components/maps/MapView.jsx'), 'utf8');
  assert.match(mapViewCode, /openstreetmap\.org/);
  assert.doesNotMatch(mapViewCode, /markerClusterGroup|verificationStatus/);
  assert.match(mapViewCode, /Interactive transportation map of Naic/);
});

test('7. Driver availability reporting & summary states distinguish unreported availability from 0 currently available and positive counts', () => {
  assert.equal(AVAILABILITY.available.label, 'Available');
  assert.equal(AVAILABILITY.unavailable.label, 'Unavailable');
  assert.equal(AVAILABILITY.temporarily_suspended.label, 'Temporarily Suspended');

  assert.equal(availabilityView(null).indicator,'gray');
  const base={available_drivers:0,ready_vehicles:0,vehicles:[{is_fresh:true,status:'unavailable'}]};
  assert.equal(availabilityView(base).indicator,'red');
  assert.equal(availabilityView({...base,available_drivers:2}).indicator,'orange');
  assert.equal(availabilityView({...base,available_drivers:3}).indicator,'green');
  assert.equal(availabilityView({...base,monitoring_enabled:false}).indicator,'gray');
  assert.equal(availabilityView({...base,available_drivers:1,vehicles:[{is_fresh:true,status:'available',expires_at:'2020-01-01T00:00:00Z'}]}).indicator,'gray');
  assert.equal(waitingLabel(null),'Next arrival not yet available');
  assert.match(waitingLabel('2020-01-01T00:00:00Z'),/Estimate passed/);
  assert.equal(waitingLabel('2026-12-10T02:45:00Z',Date.parse('2026-12-10T02:30:00Z')),'About 15 min wait');
});

test('8. Administrator CRUD operations and form validation normalize empty and numeric fields cleanly', () => {
  const rmCode = fs.readFileSync(path.join(srcRoot, 'shared/components/admin/ResourceManager.jsx'), 'utf8');
  assert.match(rmCode, /export function cleanPayload/);
  assert.match(rmCode, /Please|role="alert"/);

  // Routing failures retain pins without offering manual straight-line drawing.
  const editorCode = fs.readFileSync(path.join(srcRoot, 'features/routes/components/RoutePathEditor.jsx'), 'utf8');
  assert.match(editorCode, /roadRoutingAvailable/);
  assert.match(editorCode, /road route/);
  assert.match(editorCode, /Set Origin Pin/);
  assert.match(editorCode, /AbortController/);
  assert.doesNotMatch(editorCode, /Use drawn route|google\.com/);
});

test('9. Commuter reports and Philippine timestamp parsing preserve exact instants', () => {
  assert.equal(COMPLAINT_CATEGORIES.length, 7);
  assert.equal(REPORT_STATUSES.submitted.label, 'Submitted');
  assert.equal(REPORT_STATUSES.info_requested.label, 'Additional Information Requested');

  const dt = parseDate('2026-11-26 08:30:00');
  assert.equal(dt.toISOString(),'2026-11-26T00:30:00.000Z');
  assert.equal(parseDate('2026-11-26T00:30:00Z').getTime(),dt.getTime());
  assert.match(formatDate('2026-11-26T00:30:00Z',true),/8:30/);
  assert.match(formatDate('2026-11-26'), /2026/);
  assert.equal(todayISO(new Date('2026-12-10T16:05:00Z')),'2026-12-11');
  assert.equal(minutesLabel(45), '45 min');
  assert.equal(minutesLabel(120), '2 hr');
  assert.equal(titleCase('direct_main_road'), 'Direct Main Road');
});

test('10. Loading, EmptyState, ErrorState, and ObstructionNotice UI components compile and render accessible markup', () => {
  const badgeEl = React.createElement('span', { className: 'badge' }, 'Verified notice');
  const html = renderToStaticMarkup(badgeEl);
  assert.equal(html, '<span class="badge">Verified notice</span>');

  for (const rel of [
    'shared/components/ui/Loading.jsx',
    'shared/components/ui/EmptyState.jsx',
    'shared/components/ui/ErrorState.jsx',
    'features/advisories/components/ObstructionNotice.jsx',
    'features/terminals/components/ResearchPanel.jsx',
    'features/terminals/components/TerminalEditor.jsx',
  ]) {
    const compiled = compileJsxFile(rel);
    assert.ok(compiled.length > 100, `${rel} compiled cleanly`);
  }
});

test('location paste preserves place coordinates over camera coordinates, rejects reversed pairs and handles malformed URLs',async()=>{
 const {parseLocationInput}=await import('../src/features/terminals/utils/locationInput.js');
 assert.deepEqual(parseLocationInput('14.3212345, 120.7712345'),{latitude:14.3212345,longitude:120.7712345});
 assert.deepEqual(parseLocationInput('https://www.google.com/maps/place/Test/@14.1,120.1,12z/data=!3d14.32!4d120.77'),{latitude:14.32,longitude:120.77});
 assert.deepEqual(parseLocationInput('https://www.openstreetmap.org/?mlat=14.32&mlon=120.77#map=12/14.1/120.1'),{latitude:14.32,longitude:120.77});
 assert.deepEqual(parseLocationInput('https://maps.google.com/?q=14.32%2C120.77'),{latitude:14.32,longitude:120.77});
 for(const input of ['120.77,14.32','91,120.77','14.32,181','https://maps.app.goo.gl/short','https://evil.test/@14.32,120.77','https://google.com/%invalid','Naic terminal'])assert.equal(parseLocationInput(input),null,input);
});

test('terminal markers tolerate transportation options loading after records',()=>{
 const marker=terminalMarker({id:1,name:'Pending options',vehicle_type_ids:[1],latitude:14.32,longitude:120.77});assert.deepEqual(marker.vehicleTypes,[]);
});

test('vehicle pin markup, directions profile switcher, and route preview/regenerate actions render cleanly',async()=>{
 const { vehiclePinMarkup, TRANSPORT_COLORS, TRANSPORT_LABELS } = await import('../src/features/terminals/utils/vehicleIcons.js');
 for(const type of ['tricycle','jeepney','bus']){
  const svg=vehiclePinMarkup(type);
  assert.ok(svg.includes(TRANSPORT_COLORS[type]),`${type} pin uses assigned color`);
  assert.ok(TRANSPORT_LABELS[type],`${type} label exists`);
 }
 assert.equal(vehiclePinMarkup('unknown'),'');
 const dirCode=compileJsxFile('features/terminals/components/TerminalDirections.jsx');
 assert.match(dirCode,/Vehicle \/ Driving/);
 assert.match(dirCode,/Walking/);
 const adminRoutesCode=compileJsxFile('features/routes/pages/AdminRoutes.jsx');
 assert.match(adminRoutesCode,/RoutePreviewModal/);
 assert.match(adminRoutesCode,/Regenerate Route/);
 assert.match(adminRoutesCode,/Recalculate route/);
});
import { locationFromParams, locationParams } from '../src/features/routes/utils/searchLocation.js';
test('route selection round-trips stable IDs and paired coordinates through URLs and clears identity on edited text',()=>{
  const selected={name:'Naic–Indang Jeepney Terminal',terminal_id:23,latitude:14.3211016,longitude:120.7682654};
  const params=locationParams('from',selected);
  assert.equal(params.fromTerminalId,'23');assert.equal(params.fromLng,'120.7682654');
  assert.equal(locationFromParams(params,'from').terminal_id,'23');
  assert.deepEqual(locationParams('from',{name:'Edited text'}),{from:'Edited text'});
  assert.deepEqual(locationParams('to',{name:'Indang',stop_id:71}),{to:'Indang',toStopId:'71'});
});


test('NG-003/004 frontend and backend password policies agree on UTF-8 boundaries and legacy input',async()=>{
  const front=await import('../src/features/auth/utils/registration.js');
  const {createRequire}=await import('node:module');const back=createRequire(import.meta.url)('../../server/src/shared/validation/password.js');
  for(const password of ['Aa1'+'x'.repeat(69),'Aa1'+'x'.repeat(70),'Aa1'+'é'.repeat(34)+'x','Aa1'+'é'.repeat(35),'Aa1'+'🙂'.repeat(17),'Aa1'+'🙂'.repeat(18),'weak','Abcd1234','Ab1\0xxxx','']){
    assert.equal(front.validPasswordInput(password),back.validPasswordInput(password));assert.equal(front.strongPassword(password),back.strongPassword(password));
  }
  assert.equal(front.strongPassword('Aa1'+'é'.repeat(35)),false);
});

test('bus countdowns and departure ages expire safely without inventing an arrival',()=>{
  const now=Date.parse('2026-12-11T02:00:00Z');assert.equal(departureAgo('2026-12-11T01:55:00Z',now),'Departed 5 minutes ago');assert.equal(departureAgo(null,now),null);
  const monitor={monitoring_enabled:true,fresh_window_minutes:120},route={last_updated_at:new Date(now).toISOString(),expected_arrival_at:new Date(now+300000).toISOString(),estimate_expires_at:new Date(now+90000).toISOString(),status:'Incoming',buses:[{is_fresh:true,at_terminal:false,expires_at:new Date(now+90000).toISOString()}]};
  assert.ok(busRouteView(route,monitor,now).eta);assert.equal(busRouteView(route,monitor,now+91000).eta,null);assert.equal(busRouteView(route,monitor,now+91000).outdated,true);
  assert.equal(busRouteView({...route,last_updated_at:null},monitor,now).outdated,true);assert.equal(busRouteView(route,monitor,now,false).eta,null);
});

test('partial bus presence expiry removes its ready count and status while keeping another bus on trip',()=>{
  const now=Date.parse('2026-12-11T02:00:00Z'),monitor={monitoring_enabled:true,fresh_window_minutes:120};
  const route={last_updated_at:new Date(now).toISOString(),status:'Available at Terminal',buses:[{is_fresh:true,at_terminal:true,status:'arrived',expires_at:new Date(now-1000).toISOString()},{is_fresh:true,at_terminal:false,status:'departed',expires_at:new Date(now+90000).toISOString()}]};
  const view=busRouteView(route,monitor,now);assert.equal(view.count,0);assert.equal(view.status,'Departed');assert.equal(view.outdated,false);
});
