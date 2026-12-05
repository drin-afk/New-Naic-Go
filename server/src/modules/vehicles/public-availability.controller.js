const { asyncHandler, ok } = require('../../shared/utils/http');

const availability = require('./availability.service');

const TYPES = ['tricycle', 'jeepney', 'bus'];
const typeParam = (req) => (TYPES.includes(req.query.type) ? req.query.type : undefined);

exports.listAvailability = asyncHandler(async (req, res) => {
  const data = await availability.list({
    routeId: parseInt(req.query.route_id, 10) || undefined,
    terminalId: parseInt(req.query.terminal_id, 10) || undefined,
    type: typeParam(req),
  });
  ok(res, { ...data, disclaimer: 'Driver-reported availability. This is not GPS tracking and does not guarantee a vehicle is physically present.' });
});

/* ---------------------------- Road obstructions -------------------------- */
