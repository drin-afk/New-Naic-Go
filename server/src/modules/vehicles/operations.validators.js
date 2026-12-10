const {body,idParam,optInt,optText} = require('../../shared/validation/rules');
const requiredId = name => body(name).isInt({min:1}).toInt();
const instant = name => body(name).optional({values:'null'}).isString().isISO8601({strict:true})
  .matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/).withMessage('Use a valid date and time with a timezone.');
exports.bus = [requiredId('terminal_id'),requiredId('vehicle_id'),requiredId('route_id'),
  body('status').isIn(['arrived','boarding','ready','departed','incoming','delayed','awaiting_schedule']),
  body('request_id').isUUID(),body('revision').isInt({min:0}).toInt(),
  instant('expected_arrival_at'),optText('estimate_source',500),optText('note',255)];
exports.schedule = [requiredId('terminal_id'),requiredId('route_id'),optInt('vehicle_id'),
  body('scheduled_departure_at').isISO8601({strict:true}).matches(/T.*(?:Z|[+-]\d{2}:\d{2})$/),
  instant('expected_arrival_at'),body('source_reference').isString().trim().isLength({min:1,max:500}),
  body('is_active').optional().isBoolean().toBoolean(),body('id').optional().isInt({min:1}).toInt()];
exports.permission = [requiredId('terminal_id'),requiredId('user_id'),body('can_manage_schedules').isBoolean().toBoolean(),body('enabled').isBoolean().toBoolean()];
exports.settings = [idParam(),body('fresh_minutes').isInt({min:2,max:1440}).toInt(),body('limited_threshold').isInt({min:1,max:100}).toInt(),body('monitoring_enabled').isBoolean().toBoolean()];
