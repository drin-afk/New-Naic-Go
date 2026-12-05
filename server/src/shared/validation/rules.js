const { body, param, query } = require('express-validator');
const { strongPassword, PASSWORD_MESSAGE } = require('./password');

const COMPLAINT_CATEGORIES = ['scam_fraud', 'overcharging', 'misconduct_harassment', 'unsafe_driving',
  'route_deviation', 'discrimination', 'other'];
const VEHICLE_TYPES = ['tricycle', 'jeepney', 'bus'];

const idParam = (name = 'id') => param(name).isInt({ min: 1 }).withMessage('Invalid identifier.').toInt();
const optInt = (field) => body(field).optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Invalid value.').toInt();
const optText = (field, max) => body(field).optional({ values: 'null' }).isString().trim().isLength({ max })
  .withMessage(`Must be at most ${max} characters.`);
const reqText = (field, label, max, min = 1) => body(field).isString().withMessage(`${label} is required.`).trim()
  .isLength({ min, max }).withMessage(min > 1 ? `${label} must be ${min}–${max} characters.` : `${label} is required (max ${max} characters).`);
const optDate = (field) => body(field).optional({ values: 'falsy' }).isISO8601({ strict: true }).withMessage('Use a valid date (YYYY-MM-DD).');
const optBool = (field) => body(field).optional().isBoolean().withMessage('Must be true or false.').toBoolean();
const optLat = (field) => body(field).optional({ values: 'null' }).isFloat({ min: -90, max: 90 }).withMessage('Latitude must be between -90 and 90.').toFloat();
const optLng = (field) => body(field).optional({ values: 'null' }).isFloat({ min: -180, max: 180 }).withMessage('Longitude must be between -180 and 180.').toFloat();

const passwordConfirm = (pwField, confirmField) => [
  body(pwField).custom(strongPassword).withMessage(PASSWORD_MESSAGE),
  body(confirmField).custom((v, { req }) => v === req.body[pwField]).withMessage('Passwords do not match.'),
];

const baseRegistration = [
  reqText('full_name', 'Full name', 120, 2),
  body('username').isString().trim().isLength({ min: 3, max: 40 }).withMessage('Username must be 3–40 characters.')
    .matches(/^[a-zA-Z0-9._-]+$/).withMessage('Username may contain letters, numbers, dots, dashes and underscores only.'),
  body('email').isString().trim().isEmail().withMessage('Enter a valid email address.').isLength({ max: 190 }).normalizeEmail({ gmail_remove_dots: false }),
  ...passwordConfirm('password', 'confirm_password'),
  body('accept_terms').custom((v) => v === true || v === 'true').withMessage('You must accept the Terms and Privacy Notice.'),
];

const phone = (field) => body(field).optional({ values: 'falsy' }).isString().trim()
  .matches(/^[0-9+()\-\s]{7,20}$/).withMessage('Enter a valid contact number.');

module.exports = { body, query, COMPLAINT_CATEGORIES, VEHICLE_TYPES, idParam, optInt, optText, reqText, optDate, optBool, optLat, optLng, passwordConfirm, baseRegistration, phone };
