const { body, param } = require('express-validator');

module.exports = [
  param('id').isInt({ min: 1 }).toInt(),
  body('latitude').exists({ values: 'null' }).notEmpty().isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').exists({ values: 'null' }).notEmpty().isFloat({ min: -180, max: 180 }).toFloat(),
  body('profile').optional().isIn(['walking', 'driving']).withMessage('Choose walking or driving directions.'),
  body('routing_consent').custom((value) => value === true).withMessage('Confirm sharing the selected starting point with the routing provider.'),
];
