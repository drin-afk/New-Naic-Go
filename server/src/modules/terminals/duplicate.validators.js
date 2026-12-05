const { query } = require('express-validator');

module.exports = [
  query('name').optional().isString().trim().isLength({ max: 150 }),
  query('latitude').optional().isFloat({ min: -90, max: 90 }).toFloat(),
  query('longitude').optional().isFloat({ min: -180, max: 180 }).toFloat(),
  query('exclude_id').optional().isInt({ min: 1 }).toInt(),
];
