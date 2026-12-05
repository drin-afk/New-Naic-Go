const { COMPLAINT_CATEGORIES, VEHICLE_TYPES, idParam, query } = require('./rules');

module.exports = {
  COMPLAINT_CATEGORIES, VEHICLE_TYPES, idParam, query,
  auth: require('../../modules/auth/auth.validators'),
  profile: require('../../modules/account/profile.validators'),
  complaint: require('../../modules/complaints/complaint.validators'),
  driver: require('./driver'),
  admin: require('./admin'),
};
