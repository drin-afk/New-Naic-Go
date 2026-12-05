const { body, reqText, optInt, phone } = require('../../shared/validation/rules');
const { strongPassword, PASSWORD_MESSAGE } = require('../../shared/validation/password');
const common = [reqText('full_name','Driver name',120,2),
  body('email').optional({ values:'falsy' }).isEmail().isLength({ max:190 }).normalizeEmail({ gmail_remove_dots:false }),
  body('vehicle_type_id').isInt({ min:1 }).withMessage('Select a transportation type.').toInt(),
  phone('contact_number'), optInt('vehicle_id'),optInt('route_id'),optInt('terminal_id')];
exports.createDriverValidators = [...common,
  body('username').isString().trim().matches(/^[a-zA-Z0-9._-]{3,40}$/).withMessage('Use a username of 3–40 letters, numbers, dots, dashes or underscores.'),
  body('password').custom(strongPassword).withMessage(PASSWORD_MESSAGE)];
exports.updateDriverValidators = common;
