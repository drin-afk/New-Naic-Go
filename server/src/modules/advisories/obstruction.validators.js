const { body, optInt, optText, reqText, optBool, optLat, optLng } = require('../../shared/validation/rules');

module.exports = [
      body('publication_action').optional().isIn(['draft','publish','inactive']),
      body('accuracy_confirmed').optional().isBoolean().toBoolean(),
      optInt('alternative_route_id'),
      reqText('title', 'Title', 150, 3), reqText('location_description', 'Location', 255, 3),
      optLat('latitude'), optLng('longitude'), reqText('description', 'Description', 3000, 5),
      optInt('affected_route_id'),
      body('category').optional({ values: 'falsy' }).isIn(['road_work', 'flooding', 'accident', 'event', 'closure', 'other']).withMessage('Invalid obstruction category.'),
      body('reported_at').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid report time.'),
      body('starts_at').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid start time.'),
      body('expires_at').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid expiration time.'),
      body('verification_status').optional().isIn(['pending', 'verified', 'rejected']),
      body('resolution_status').optional().isIn(['active', 'resolved']),
      optBool('is_published'), optText('admin_notes', 3000),
    ];
