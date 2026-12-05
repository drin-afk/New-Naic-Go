const commuterComplaints = require('../modules/complaints/commuter-complaints.controller');
const commuterProfile = require('../modules/account/commuter-profile.controller');
const express = require('express');
const v = require('../shared/validation/index');
const { validate, rateLimiters, evidenceUpload } = require('../shared/middleware/common');
const { authenticate, requireRole, requireActive } = require('../shared/middleware/auth');

const router = express.Router();
router.use(authenticate, requireRole('commuter'), requireActive);
router.get('/profile', commuterProfile.getProfile);
router.patch('/profile', v.profile.commuter, validate, commuterProfile.updateProfile);
router.get('/reports', commuterComplaints.listReports);
router.post('/reports', rateLimiters.complaint, evidenceUpload.array('evidence', 10), v.complaint.create, validate, commuterComplaints.createReport);
router.get('/reports/:id', v.idParam(), validate, commuterComplaints.getReport);
router.post('/reports/:id/responses', evidenceUpload.array('evidence', 10), v.complaint.respond, validate, commuterComplaints.respondToReport);
router.get('/reports/:id/evidence/:fileId', v.idParam(), v.idParam('fileId'), validate, commuterComplaints.downloadOwnEvidence);

module.exports = router;
