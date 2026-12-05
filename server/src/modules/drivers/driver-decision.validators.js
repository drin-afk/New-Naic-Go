const { body, idParam } = require('../../shared/validation/rules');

module.exports = [idParam(), body('reason').optional({ values: 'falsy' }).isString().trim().isLength({ max: 255 })];
