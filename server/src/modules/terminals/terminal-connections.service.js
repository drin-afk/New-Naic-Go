const { query } = require('../../config/db');
const { fareLabel, publicRouteSql } = require('../routes/route.service');
const { publicFareSql } = require('../fares/fare-publication');
async function terminalConnections(ids) {
  if (!ids.length) return { routes:[],publishedFares:[] };
  const links = `(SELECT route_id,terminal_id FROM route_terminals UNION SELECT route_id,terminal_id FROM route_stops WHERE terminal_id IS NOT NULL)`;
  const routes = await query(`SELECT DISTINCT link.terminal_id,r.id,r.code,r.name,r.destination,r.verification_status
    FROM ${links} link JOIN routes r ON r.id=link.route_id WHERE link.terminal_id IN (?) AND ${publicRouteSql()}`,[ids]);
  const publishedFares = await query(`SELECT DISTINCT link.terminal_id,f.id,f.route_id,r.code,r.destination,f.fare_type,f.amount_min,f.amount_max,f.source,f.effective_date,f.verification_status
    FROM ${links} link JOIN routes r ON r.id=link.route_id JOIN fares f ON f.route_id=r.id
    WHERE link.terminal_id IN (?) AND ${publicRouteSql()} AND r.is_demo=0 AND ${publicFareSql()}`,[ids]);
  return { routes,publishedFares:publishedFares.map((fare) => ({ ...fare,label:fareLabel(fare) })) };
}
module.exports = { terminalConnections };
