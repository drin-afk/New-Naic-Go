const { query,transaction } = require('../../config/db');
const { asyncHandler,ok,ApiError } = require('../../shared/utils/http');
const { importCoordinates,validateTerminals,publishEligible } = require('./coordinate-import.service');
async function mutate(callback) {
  return transaction(async (conn) => {
    const execute = (sql,params) => query(sql,params,conn);
    await execute("INSERT INTO terminal_import_mutex (id) VALUES (1) ON CONFLICT (id) DO UPDATE SET id=terminal_import_mutex.id");
    return callback(execute);
  });
}
exports.importTerminals = asyncHandler(async (req,res) => ok(res,await mutate((execute) => importCoordinates(execute,req.user.id))));
exports.validateCoordinates = asyncHandler(async (req,res) => ok(res,await validateTerminals(query)));
exports.publish = asyncHandler(async (req,res) => {
  const ids = req.body.ids;
  if (ids !== undefined && (!Array.isArray(ids) || !ids.length || ids.some((id) => !Number.isSafeInteger(id) || id < 1))) throw ApiError.badRequest('Select valid terminal IDs.');
  ok(res,await mutate((execute) => publishEligible(execute,req.user.id,ids)));
});
exports.synchronize = asyncHandler(async (req,res) => ok(res,{ ...(await validateTerminals(query)),synchronized_at:new Date().toISOString() }));
