const { body, optInt, optText, reqText } = require('../../shared/validation/rules');

module.exports = [
      body('entity_type').isIn(['route', 'fare', 'terminal', 'vehicle', 'other']).withMessage('Select what the update is about.'),
      optInt('entity_id'),
      reqText('title', 'Title', 150, 5),
      reqText('proposed_changes', 'Proposed changes', 3000, 10),
      optText('reason', 500),
    ];
