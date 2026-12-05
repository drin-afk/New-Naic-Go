// Compatibility entry point: use the canonical public publication gates.
module.exports = Object.assign({},
  require('../modules/transport/public-transport.controller'),
  require('../modules/terminals/public-terminals.controller'),
  require('../modules/routes/public-routes.controller'),
  require('../modules/fares/public-fares.controller'),
  require('../modules/vehicles/public-availability.controller'),
  require('../modules/advisories/public-advisories.controller'),
  require('../modules/dashboard/public-overview.controller'));
