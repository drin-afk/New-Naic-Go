const { body, optText, phone } = require('../../shared/validation/rules');

module.exports = {
    commuter: [optText('full_name', 120).isLength({ min: 2 }), phone('contact_number'),
      body('preferred_contact').optional().isIn(['email', 'phone', 'none']).withMessage('Invalid contact preference.')],
    driver: [optText('full_name', 120).isLength({ min: 2 }), phone('contact_number'), optText('operator_name', 120), optText('association_name', 120)],
  };
