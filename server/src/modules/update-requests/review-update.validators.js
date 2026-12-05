const { body, idParam, optText } = require('../../shared/validation/rules');

module.exports = [idParam(), body('status').isIn(['approved', 'rejected', 'correction_requested']).withMessage('Invalid decision.'),
      optText('review_notes', 500)];
