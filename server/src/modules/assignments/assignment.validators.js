const { body, optInt, optText, optDate } = require('../../shared/validation/rules');

module.exports = [
      body('driver_id').isInt({ min: 1 }).withMessage('Select a driver.').toInt(),
      body('vehicle_id').isInt({ min: 1 }).withMessage('Select a vehicle.').toInt(),
      optInt('route_id'), optInt('terminal_id'),
      body('start_date').isISO8601({ strict: true }).withMessage('Enter a start date.'),
      optDate('end_date'), optText('notes', 255),
    ];
