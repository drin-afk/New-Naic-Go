const router = require('express').Router();

router.use('/auth', require('./auth.routes'));
router.use(require('./public.routes'));
router.use(require('./notifications.routes'));
router.use('/commuter', require('./commuter.routes'));
router.use('/driver', require('./driver.routes'));
router.use('/operations', require('./operations.routes'));
router.use('/admin', require('./admin.routes'));

module.exports = router;
