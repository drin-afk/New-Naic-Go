const { ApiError } = require('./http');
const { tariffDate } = require('../../modules/fares/fare-engine');

const PUBLICATION_FIELDS = ['created_by', 'updated_by', 'published_by', 'published_at'];

// Intent is separate from legacy research verification. Only an authenticated
// administrator can supply the confirmation for a new publication or revision.
function publicationIntent(body, requireConfirmation = true) {
  if (body.publication_action === undefined) return null;
  if (!['draft', 'publish', 'inactive'].includes(body.publication_action)) throw ApiError.badRequest('Choose Save as Draft, Save and Publish, or Inactive.');
  if (requireConfirmation && body.publication_action === 'publish' && body.accuracy_confirmed !== true) throw new ApiError(422, 'Confirm the information before publishing.');
  return body.publication_action;
}

function publicationMetadata(before, userId, published = false) {
  return {
    created_by: before ? before.created_by ?? null : userId,
    updated_by: userId,
    published_by: published ? userId : before?.published_by ?? null,
    published_at: published ? new Date() : before?.published_at ?? null,
  };
}

module.exports = { PUBLICATION_FIELDS, publicationIntent, publicationMetadata, municipalDate: tariffDate };
