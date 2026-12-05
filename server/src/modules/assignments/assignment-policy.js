const { municipalDate } = require('../../shared/utils/publication');
// DATE fields use inclusive municipal calendar days, independent of DB/host TZ.
function effectiveAssignmentSql(alias = 'va') {
  if (!/^[a-z_]+$/.test(alias)) throw Error('Invalid SQL alias');
  const today = municipalDate();
  return `${alias}.is_active=1 AND ${alias}.start_date <= '${today}' AND (${alias}.end_date IS NULL OR ${alias}.end_date >= '${today}')`;
}
function eligibleDriverSql(assignment = 'va') {
  if (!/^[a-z_]+$/.test(assignment)) throw Error('Invalid SQL alias');
  return `EXISTS (SELECT 1 FROM users eligible_user JOIN driver_profiles eligible_profile ON eligible_profile.user_id=eligible_user.id
    WHERE eligible_user.id=${assignment}.driver_id AND eligible_user.role='driver' AND eligible_user.status='active'
      AND eligible_profile.approval_status='approved' AND eligible_profile.vehicle_type_id=v.vehicle_type_id)`;
}
function effectiveAssignment(row,today=municipalDate()) {
  return Boolean(row.is_active && row.start_date<=today && (!row.end_date || row.end_date>=today));
}
module.exports = { effectiveAssignmentSql, eligibleDriverSql, effectiveAssignment };
