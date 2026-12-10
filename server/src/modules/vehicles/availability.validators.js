const { body, optInt, optText } = require('../../shared/validation/rules');

module.exports = [
      body('vehicle_id').isInt({ min: 1 }).withMessage('Select a vehicle.').toInt(),
      body('status').isIn(['available', 'unavailable', 'temporarily_suspended']).withMessage('Select a status.'),
      body('operational_action').optional().isIn(['available','unavailable','waiting','on_trip','returning','arrived','end_shift']),
      body('request_id').optional().isUUID(),
      optInt('terminal_id'), optText('note', 255),
    ];
