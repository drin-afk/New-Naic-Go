const auth = require('../modules/auth/auth.controller');
const express = require('express');
const v = require('../shared/validation/index');
const { validate, rateLimiters } = require('../shared/middleware/common');
const { authenticate } = require('../shared/middleware/auth');

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
router.post('/register-commuter', rateLimiters.auth, v.auth.registerCommuter, validate, auth.registerCommuter);
router.post('/register-driver', rateLimiters.auth, v.auth.registerDriver, validate, auth.registerDriver);
router.post('/login', rateLimiters.auth, v.auth.login, validate, auth.login);
router.post('/logout', auth.logout);
router.get('/me', authenticate, auth.me);
router.post('/forgot-password', rateLimiters.passwordReset, v.auth.forgot, validate, auth.forgotPassword);
router.post('/reset-password', rateLimiters.passwordReset, v.auth.reset, validate, auth.resetPassword);
router.post('/verify-email', rateLimiters.auth, v.auth.verify, validate, auth.verifyEmail);
router.post('/resend-verification', authenticate, rateLimiters.passwordReset, auth.resendVerification);
router.patch('/password', authenticate, rateLimiters.auth, v.auth.changePassword, validate, auth.changePassword);

module.exports = router;
