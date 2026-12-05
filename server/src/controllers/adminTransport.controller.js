// Compatibility entry point: canonical management validation and publication.
module.exports = Object.assign({},
  require('../modules/admin/admin-options.controller'),
  require('../modules/terminals/admin-terminals.controller'),
  require('../modules/routes/admin-routes.controller'),
  require('../modules/fares/admin-fares.controller'),
  require('../modules/vehicles/admin-vehicles.controller'),
  require('../modules/assignments/admin-assignments.controller'));
