const driverUpdateRequests = require('../modules/update-requests/driver-update-requests.controller');
const driverVehicles = require('../modules/vehicles/driver-vehicles.controller');
const driverAssignments = require('../modules/assignments/driver-assignments.controller');
const driverDashboard = require('../modules/dashboard/driver-dashboard.controller');
const driverProfile = require('../modules/account/driver-profile.controller');
const express = require('express');
const v = require('../shared/validation/index');
const { validate } = require('../shared/middleware/common');
const { authenticate, requireRole, requireApprovedDriver } = require('../shared/middleware/auth');

const router = express.Router();
router.use(authenticate, requireRole('driver'));
router.get('/profile', driverProfile.getProfile);                       // allowed while pending approval
router.patch('/profile', v.profile.driver, validate, driverProfile.updateProfile);
router.use(requireApprovedDriver);                               // everything below requires approval
router.get('/dashboard', driverDashboard.dashboard);
router.get('/assignments', driverAssignments.assignments);
router.get('/vehicles', driverVehicles.vehicles);
router.patch('/vehicles/:id', v.driver.vehicleUpdate, validate, driverVehicles.updateVehicle);
router.post('/availability/heartbeat', driverVehicles.heartbeat);
router.get('/availability', driverVehicles.availabilityHistory);
router.post('/availability', v.driver.availability, validate, driverVehicles.reportAvailability);
router.get('/update-requests', driverUpdateRequests.listUpdateRequests);
router.post('/update-requests', v.driver.updateRequest, validate, driverUpdateRequests.createUpdateRequest);
router.get('/options', driverUpdateRequests.options);

module.exports = router;
