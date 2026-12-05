const { body, VEHICLE_TYPES, optText, passwordConfirm, baseRegistration, phone } = require('../../shared/validation/rules');
const { validPasswordInput, PASSWORD_MESSAGE } = require('../../shared/validation/password');

module.exports = {
    registerCommuter: [...baseRegistration, phone('contact_number')],
    registerDriver: [
      ...baseRegistration,
      phone('contact_number'),
      body('vehicle_type').isIn(VEHICLE_TYPES).withMessage('Select a transportation type.'),
      optText('operator_name', 120),
      optText('association_name', 120),
      optText('vehicle_details', 255),
    ],
    login: [
      body('identifier').isString().trim().notEmpty().withMessage('Enter your username or email.').isLength({ max: 190 }),
      body('password').custom(validPasswordInput).withMessage(PASSWORD_MESSAGE + ' If your legacy password is longer, use password recovery.'),
    ],
    forgot: [body('email').isString().trim().isEmail().withMessage('Enter a valid email address.').normalizeEmail({ gmail_remove_dots: false })],
    reset: [body('token').isString().isLength({ min: 64, max: 64 }).withMessage('Invalid or expired reset link.'), ...passwordConfirm('password', 'confirm_password')],
    verify: [body('token').isString().isLength({ min: 64, max: 64 }).withMessage('Invalid or expired verification link.')],
    changePassword: [
      body('current_password').custom(validPasswordInput).withMessage(PASSWORD_MESSAGE),
      ...passwordConfirm('new_password', 'confirm_password'),
    ],
  };
