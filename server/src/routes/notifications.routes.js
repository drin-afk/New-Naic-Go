const notification = require('../modules/notifications/notification.controller');
const express = require('express');
const v = require('../shared/validation/index');
const { validate } = require('../shared/middleware/common');
const { authenticate } = require('../shared/middleware/auth');

const router = express.Router();
router.get('/notifications', authenticate, notification.list);
router.patch('/notifications/:id/read', authenticate, v.idParam(), validate, notification.markRead);
router.post('/notifications/read-all', authenticate, notification.markAllRead);

module.exports = router;
