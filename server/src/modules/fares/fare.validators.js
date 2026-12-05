const { body, optText, optDate, optBool } = require('../../shared/validation/rules');

module.exports = [
      body('publication_action').optional().isIn(['draft','publish','inactive']),
      body('accuracy_confirmed').optional().isBoolean().toBoolean(),
      ...['fare_rule_id','origin_stop_id','destination_stop_id'].map(k => body(k).optional({ values:'null' }).isInt({ min:1 }).toInt()),
      body('route_id').isInt({ min: 1 }).withMessage('Select a route.').toInt(),
      body('passenger_category').optional().isIn(['regular', 'student', 'senior_pwd']),
      body('service_type').optional().isIn(['standard','shared','special']),
      body('fare_type').isIn(['fixed', 'range', 'requires_confirmation', 'distance', 'minimum', 'stop_to_stop', 'special']).withMessage('Select a fare type.'),
      body('amount_min').optional({ values: 'null' }).isFloat({ min: 0, max: 99999 }).isDecimal({ decimal_digits: '0,2' }).toFloat(),
      body('amount_max').optional({ values: 'null' }).isFloat({ min: 0, max: 99999 }).isDecimal({ decimal_digits: '0,2' }).toFloat(),
      body().custom((b) => {
        if (b.fare_type === 'fixed' && (b.amount_min === undefined || b.amount_min === null || b.amount_min === '')) throw new Error('A fixed fare needs an amount.');
        if (b.fare_type === 'range') {
          if (b.amount_min == null || b.amount_max == null || b.amount_min === '' || b.amount_max === '') throw new Error('A fare range needs minimum and maximum amounts.');
          if (Number(b.amount_max) < Number(b.amount_min)) throw new Error('Maximum fare must be greater than or equal to minimum fare.');
        }
        return true;
      }),
      optDate('effective_date').matches(/^\d{4}-\d{2}-\d{2}$/), optText('source', 255),
      body('verification_status').optional().isIn(['verified', 'unverified']),
      optDate('verified_at').matches(/^\d{4}-\d{2}-\d{2}$/), optBool('is_current'), optText('notes', 255),
    ];
