const { body, idParam, optText } = require('../../shared/validation/rules');

module.exports = [idParam(), optText('description', 255), optText('color', 40),
      body('capacity').optional({ values: 'null' }).isInt({ min: 1, max: 120 }).withMessage('Capacity must be 1–120.').toInt()];
