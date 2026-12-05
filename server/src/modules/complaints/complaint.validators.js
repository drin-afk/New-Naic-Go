const { body, COMPLAINT_CATEGORIES, VEHICLE_TYPES, idParam, optInt, optText, reqText } = require('../../shared/validation/rules');

module.exports = {
    create: [
      body('vehicle_type').isIn(VEHICLE_TYPES).withMessage('Select the transportation type.'),
      optText('vehicle_identifier', 60),
      optText('driver_identifier', 120),
      optInt('vehicle_id'), optInt('route_id'), optInt('terminal_id'),
      body('incident_date').isISO8601({ strict: true }).withMessage('Enter the incident date.')
        .custom((v) => new Date(v) <= new Date(Date.now() + 24 * 3600 * 1000)).withMessage('Incident date cannot be in the future.')
        .custom((v) => new Date(v) >= new Date(Date.now() - 366 * 24 * 3600 * 1000)).withMessage('Incident must be within the past year.'),
      body('incident_time').optional({ values: 'falsy' }).matches(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/).withMessage('Enter a valid time (HH:MM).'),
      body('category').isIn(COMPLAINT_CATEGORIES).withMessage('Select a complaint category.'),
      reqText('description', 'Description', 3000, 20),
      body('preferred_contact').optional().isIn(['email', 'phone', 'none']).withMessage('Invalid contact preference.'),
      optText('contact_detail', 120),
    ],
    respond: [idParam(), reqText('message', 'Message', 2000, 5)],
    adminUpdate: [
      idParam(),
      body('status').optional().isIn(['submitted', 'under_review', 'info_requested', 'resolved', 'closed', 'rejected']).withMessage('Invalid status.'),
      optText('public_note', 2000), optText('admin_notes', 5000), optText('resolution_summary', 3000),
      optText('rejection_reason', 500), optText('driver_response', 3000),
      body('assigned_admin_id').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
      body('vehicle_id').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
      body('driver_id').optional({ values: 'null' }).isInt({ min: 1 }).toInt(),
    ],
  };
