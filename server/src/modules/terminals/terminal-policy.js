const { ApiError } = require('../../shared/utils/http');
const { isInNaic, naicBoundarySql } = require('./naic-boundary');
const usableCoordinates = t => t.latitude != null && t.longitude != null && t.latitude !== '' && t.longitude !== ''
  && Number.isFinite(Number(t.latitude)) && Number.isFinite(Number(t.longitude))
  && Math.abs(Number(t.latitude)) <= 90 && Math.abs(Number(t.longitude)) <= 180;
const inNaicArea = t => usableCoordinates(t) && isInNaic(t.latitude, t.longitude);
const publicationStatus = value => ({ review:'draft', approved:'published', withheld:'unpublished' }[value] || value);
function publicationIssues(t, profile) {
  return [(t.is_demo || t.verification_status === 'demo') && 'Demonstration data',
    t.status !== 'active' && 'Terminal is inactive', !inNaicArea(t) && 'Select a location inside Naic',
    (t.publication_state ?? profile?.publication_status) !== 'published' && 'Saved as draft or inactive'].filter(Boolean);
}
function publicTerminalSql(alias = 't') {
  if (!/^[a-z][a-z0-9_]*$/.test(alias)) throw Error('Invalid SQL alias');
  return `${alias}.status = 'active' AND ${alias}.is_demo = 0 AND ${alias}.verification_status <> 'demo'
    AND (${alias}.publication_state = 'published' OR (${alias}.publication_state IS NULL AND EXISTS
      (SELECT 1 FROM terminal_research_profiles pub WHERE pub.terminal_id=${alias}.id AND pub.publication_status='published')))
    AND ${naicBoundarySql(alias)}
    AND EXISTS (SELECT 1 FROM terminal_vehicle_types public_types JOIN vehicle_types public_vt ON public_vt.id=public_types.vehicle_type_id
      WHERE public_types.terminal_id=${alias}.id AND public_vt.is_active=1 AND public_vt.code IN ('tricycle','jeepney','bus'))`;
}
const canPublish = (terminal, profile) => publicationIssues(terminal, profile).filter(issue=>issue!=='Saved as draft or inactive').length === 0;
function assertPublication(terminal, profile) {
  if (publicationStatus(profile.publication_status) === 'published' && !canPublish(terminal, profile))
    throw new ApiError(422, 'An active terminal needs a valid location in Naic.', [{ field:'latitude',message:publicationIssues(terminal,profile).join('; ') }]);
}
module.exports = { publicTerminalSql, usableCoordinates, inNaicArea, publicationStatus, publicationIssues, canPublish, assertPublication };
