const { body, idParam } = require('../../shared/validation/rules');

module.exports = [idParam(), body('status').isIn(['active', 'suspended', 'inactive']).withMessage('Invalid status.'),
      body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 255 })];
