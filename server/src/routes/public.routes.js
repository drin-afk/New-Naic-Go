const publicAdvisories = require('../modules/advisories/public-advisories.controller');
const publicAvailability = require('../modules/vehicles/public-availability.controller');
const publicFares = require('../modules/fares/public-fares.controller');
const publicTerminals = require('../modules/terminals/public-terminals.controller');
const publicTransport = require('../modules/transport/public-transport.controller');
const publicRoutes = require('../modules/routes/public-routes.controller');
const publicOverview = require('../modules/dashboard/public-overview.controller');
const express = require('express');
const v = require('../shared/validation/index');
const { validate, rateLimiters } = require('../shared/middleware/common');
const directions = require('../modules/terminals/directions.controller');
const directionsValidators = require('../modules/terminals/directions.validators');

const router = express.Router();
router.use(['/terminals','/routes','/availability'],(req,res,next)=>{res.set('Cache-Control','no-store');next();});
router.get('/overview', publicOverview.overview);
router.get('/places', publicRoutes.places);
router.get('/vehicle-types', publicTransport.vehicleTypes);
router.get('/terminals', publicTerminals.listTerminals);
router.get('/terminals/events', publicTerminals.terminalEvents);
router.get('/terminals/:id', v.idParam(), validate, publicTerminals.getTerminal);
router.post('/terminals/:id/directions', rateLimiters.directions, directionsValidators, validate, directions.getWalkingDirections);
router.post('/journeys/directions', rateLimiters.journeyDirections, publicRoutes.journeyDirections);
router.get('/routes', publicRoutes.searchRoutes);
router.get('/routes/:id', v.idParam(), validate, publicRoutes.getRoute);
router.get('/routes/:id/alternatives', v.idParam(), validate, publicRoutes.routeAlternatives);
router.get('/fares', publicFares.listFares);
router.get('/availability', publicAvailability.listAvailability);
router.get('/road-obstructions', publicAdvisories.listObstructions);

router.get('/fare-quote', require('../modules/terminals/research-pipeline.controller').quote);
router.get('/locations/search', require('../modules/terminals/geocoding.controller').searchAddress);

module.exports = router;
