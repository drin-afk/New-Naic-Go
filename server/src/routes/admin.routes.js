const audit = require('../modules/audit/audit.controller');
const analytics = require('../modules/analytics/analytics.controller');
const adminAdvisories = require('../modules/advisories/admin-advisories.controller');
const adminComplaints = require('../modules/complaints/admin-complaints.controller');
const adminDashboard = require('../modules/dashboard/admin-dashboard.controller');
const adminUpdateRequests = require('../modules/update-requests/admin-update-requests.controller');
const adminUsers = require('../modules/users/admin-users.controller');
const adminDrivers = require('../modules/drivers/admin-drivers.controller');
const adminAssignments = require('../modules/assignments/admin-assignments.controller');
const adminVehicles = require('../modules/vehicles/admin-vehicles.controller');
const adminFares = require('../modules/fares/admin-fares.controller');
const adminRoutes = require('../modules/routes/admin-routes.controller');
const adminTerminals = require('../modules/terminals/admin-terminals.controller');
const adminOptions = require('../modules/admin/admin-options.controller');
const duplicateValidators = require('../modules/terminals/duplicate.validators');
const research = require('../modules/terminals/research-pipeline.controller');
const completion = require('../modules/transport/completion.controller');
const operators = require('../modules/terminals/operators.controller');
const express = require('express');
const v = require('../shared/validation/index');
const { validate, evidenceUpload } = require('../shared/middleware/common');
const { authenticate, requireRole, requireActive } = require('../shared/middleware/auth');

const router = express.Router();
router.use(authenticate, requireRole('admin'), requireActive);
const operations = require('../modules/vehicles/operations.controller');
const operationsValidators = require('../modules/vehicles/operations.validators');
router.get('/operations',operations.monitor);
router.get('/operations/history',operations.history);
router.put('/operations/personnel',operationsValidators.permission,validate,operations.permission);
router.put('/operations/settings/:id',operationsValidators.settings,validate,operations.settings);
router.get('/dashboard', adminDashboard.dashboard);
router.get('/options', adminOptions.options);
const transportTypes = require('../modules/transport/admin-types.controller');
const geocoding = require('../modules/terminals/geocoding.controller');
router.get('/transportation-types', transportTypes.listTypes);
router.post('/transportation-types', transportTypes.typeValidators, validate, transportTypes.createType);
router.put('/transportation-types/:id', v.idParam(), transportTypes.typeValidators, validate, transportTypes.updateType);
router.get('/locations/search', geocoding.searchAddress);
router.get('/locations/destinations', geocoding.destinations);
router.get('/locations/reverse', geocoding.reverseAddress);
router.get('/research/completeness', research.completeness);
router.get('/research/completion', completion.list);
router.post('/research/completion/run', completion.run);
router.post('/research/completion/review', completion.review);
router.post('/research/run', research.startResearch);
router.get('/research/runs/:id', research.researchRun);
router.get('/research/queue', research.reviewQueue);
router.post('/research/review', research.reviewResearch);
router.get('/research/autofill', research.autofill);
router.get('/research/route-autofill', research.routeAutofill);
router.post('/research/sources', research.registerSource);
router.post('/research/pdf-extract', evidenceUpload.single('pdf'), research.extractPdfSource);
router.post('/research/pdf-draft-rule', research.createDraftRuleFromPdf);
router.put('/research/rules/:id', research.saveRule);
router.post('/research/fare-links', research.linkRule);
router.get('/operators', operators.listOperators);
router.post('/operators', operators.operatorValidators, validate, operators.createOperator);
router.put('/operators/:id', v.idParam(), operators.operatorValidators, validate, operators.updateOperator);

router.get('/terminals', adminTerminals.listTerminals);
router.post('/terminals/import-research', require('../modules/terminals/coordinate-import.controller').importTerminals);
router.get('/terminals/validate-coordinates', require('../modules/terminals/coordinate-import.controller').validateCoordinates);
router.post('/terminals/publish-eligible', require('../modules/terminals/coordinate-import.controller').publish);
router.post('/terminals/synchronize', require('../modules/terminals/coordinate-import.controller').synchronize);
router.get('/terminals/duplicates', duplicateValidators, validate, adminTerminals.checkDuplicates);
router.post('/terminals', v.admin.terminal, validate, adminTerminals.createTerminal);
router.put('/terminals/:id', v.idParam(), v.admin.terminal, validate, adminTerminals.updateTerminal);
router.delete('/terminals/:id', v.idParam(), validate, adminTerminals.deleteTerminal);
router.patch('/terminals/:id/status', v.idParam(), validate, adminTerminals.setTerminalStatus);

router.post('/routes/road-preview', require('../modules/routes/route-path.controller').previewRoad);
router.get('/routes', adminRoutes.listRoutes);
router.get('/routes/:id', v.idParam(), validate, adminRoutes.getRoute);
router.post('/routes', v.admin.route, validate, adminRoutes.createRoute);
router.put('/routes/:id', v.idParam(), v.admin.route, validate, adminRoutes.updateRoute);
router.delete('/routes/:id', v.idParam(), validate, adminRoutes.deleteRoute);
router.patch('/routes/:id/status', v.idParam(), validate, adminRoutes.setRouteStatus);

router.get('/fares', adminFares.listFares);
router.post('/fares/preview', v.admin.fare, validate, adminFares.previewFare);
router.post('/fares', v.admin.fare, validate, adminFares.createFare);
router.put('/fares/:id', v.idParam(), v.admin.fare, validate, adminFares.updateFare);

router.get('/vehicles', adminVehicles.listVehicles);
router.post('/vehicles', v.admin.vehicle, validate, adminVehicles.createVehicle);
router.put('/vehicles/:id', v.idParam(), v.admin.vehicle, validate, adminVehicles.updateVehicle);
router.patch('/vehicles/:id/status', v.idParam(), validate, adminVehicles.setVehicleStatus);
router.get('/vehicles/:id/availability', v.idParam(), validate, adminVehicles.vehicleAvailabilityHistory);

router.get('/assignments', adminAssignments.listAssignments);
router.post('/assignments', v.admin.assignment, validate, adminAssignments.createAssignment);
router.patch('/assignments/:id/end', v.idParam(), validate, adminAssignments.endAssignment);

router.get('/drivers', adminDrivers.listDrivers);
router.post('/drivers', require('../modules/drivers/driver-account.validators').createDriverValidators, validate, adminDrivers.createDriver);
router.put('/drivers/:id', v.idParam(), require('../modules/drivers/driver-account.validators').updateDriverValidators, validate, adminDrivers.updateDriver);
router.post('/drivers/:id/approve', v.admin.decision, validate, adminDrivers.approveDriver);
router.post('/drivers/:id/reject', v.admin.decision, validate, adminDrivers.rejectDriver);
router.get('/users', adminUsers.listUsers);
router.patch('/users/:id/status', v.admin.userStatus, validate, adminUsers.setUserStatus);

router.get('/update-requests', adminUpdateRequests.listUpdateRequests);
router.patch('/update-requests/:id', v.admin.reviewUpdate, validate, adminUpdateRequests.reviewUpdateRequest);

router.get('/reports', adminComplaints.listReports);
router.get('/reports/:id', v.idParam(), validate, adminComplaints.getReport);
router.patch('/reports/:id', v.complaint.adminUpdate, validate, adminComplaints.updateReport);
router.get('/reports/:id/evidence/:fileId', v.idParam(), v.idParam('fileId'), validate, adminComplaints.downloadEvidence);

router.get('/obstructions', adminAdvisories.listObstructions);
router.post('/obstructions', v.admin.obstruction, validate, adminAdvisories.createObstruction);
router.put('/obstructions/:id', v.idParam(), v.admin.obstruction, validate, adminAdvisories.updateObstruction);
router.patch('/obstructions/:id/resolve', v.idParam(), validate, adminAdvisories.resolveObstruction);

router.get('/analytics', analytics.listReportTypes);
router.get('/analytics/:type', analytics.runReport);
router.get('/audit-logs', audit.listAuditLogs);

module.exports = router;
