const { body, optText } = require('../../shared/validation/rules');

module.exports = [
      body('identifier').isString().trim().isLength({ min: 2, max: 40 }).withMessage('Vehicle identifier is required.'),
      body('vehicle_type_id').isInt({ min: 1 }).withMessage('Select a vehicle type.').toInt(),
      optText('description', 255), optText('color', 40),
      body('capacity').optional({ values: 'null' }).isInt({ min: 1, max: 120 }).toInt(),
      body('status').optional().isIn(['active', 'inactive', 'suspended', 'archived']),
    ];
