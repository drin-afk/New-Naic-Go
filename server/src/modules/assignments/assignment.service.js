const { query } = require('../../config/db');
const { ApiError } = require('../../shared/utils/http');
const { municipalDate } = require('../../shared/utils/publication');

async function assignDriver(b, administratorId, conn) {
  const { calendarDate } = require('../../shared/validation/dates');
  if ((b.start_date && !calendarDate(b.start_date)) || (b.end_date && !calendarDate(b.end_date))) throw ApiError.badRequest('Use valid assignment calendar dates (YYYY-MM-DD).');
  if (b.end_date && b.end_date < (b.start_date || municipalDate())) throw ApiError.badRequest('The end date must be on or after the start date.');
  const [driver] = await query(`SELECT u.id,dp.vehicle_type_id FROM users u JOIN driver_profiles dp ON dp.user_id=u.id JOIN vehicle_types vt ON vt.id=dp.vehicle_type_id
    WHERE u.id=? AND u.role='driver' AND u.status='active' AND dp.approval_status='approved' AND vt.is_active=1 FOR UPDATE`, [b.driver_id],conn);
  if (!driver) throw ApiError.badRequest('Assignments need an approved, active driver.');
  const [vehicle] = await query('SELECT * FROM vehicles WHERE id=? FOR UPDATE',[b.vehicle_id],conn);
  if (!vehicle || vehicle.status !== 'active') throw ApiError.badRequest('Select an active vehicle.');
  if (vehicle.vehicle_type_id !== driver.vehicle_type_id) throw ApiError.badRequest('The driver and vehicle must have the same transportation type.');
  if (b.route_id) {
    const [route] = await query('SELECT vehicle_type_id FROM routes WHERE id=? AND status <> \'archived\'',[b.route_id],conn);
    if (!route || route.vehicle_type_id !== vehicle.vehicle_type_id) throw ApiError.badRequest('Choose a route matching the vehicle transportation type.');
  }
  if (b.terminal_id) {
    const [terminal] = await query('SELECT terminal_id FROM terminal_vehicle_types tv JOIN terminals t ON t.id=tv.terminal_id WHERE tv.terminal_id=? AND tv.vehicle_type_id=? AND t.status <> \'archived\'',[b.terminal_id,vehicle.vehicle_type_id],conn);
    if (!terminal) throw ApiError.badRequest('Choose a terminal supporting this transportation type.');
  }
  if ((await query(`SELECT id FROM vehicle_assignments WHERE driver_id=? AND vehicle_id=? AND is_active=1
    AND start_date <= COALESCE(CAST(? AS date), DATE '9999-12-31') AND (end_date IS NULL OR end_date >= ?) FOR UPDATE`,[driver.id,vehicle.id,b.end_date || null,b.start_date || municipalDate()],conn)).length) throw ApiError.conflict('This driver already has an overlapping assignment for this vehicle.');
  const result = await query(`INSERT INTO vehicle_assignments (driver_id,vehicle_id,route_id,terminal_id,start_date,end_date,is_active,assigned_by,notes) VALUES (?,?,?,?,?,?,1,?,?) RETURNING id`,
    [driver.id,vehicle.id,b.route_id || null,b.terminal_id || null,b.start_date || municipalDate(),b.end_date || null,administratorId,b.notes || null],conn);
  return result.insertId;
}
module.exports = { assignDriver };
