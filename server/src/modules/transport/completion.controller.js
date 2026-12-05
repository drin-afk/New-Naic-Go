const { query } = require('../../config/db');
const { asyncHandler, ok } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { notifyTerminalChange } = require('../terminals/terminal-events');
const { completionQueue, reviewCompletion } = require('./completion-review.service');
const { completeTransportData } = require('./completion-runner.service');
exports.list = asyncHandler(async (req,res) => ok(res, await completionQueue()));
exports.run = asyncHandler(async (req,res) => {
  const run = await query("INSERT INTO research_runs (status,actor_id) VALUES ('running',?) RETURNING id", [req.user.id]);
  await audit(req,'transport_completion.started','research_run',run.insertId,{});
  res.status(202).json({ success:true,data:{ id:run.insertId,status:'running' } });
  completeTransportData({ actorId:req.user.id,runId:run.insertId,apply:true }).catch(error => console.error('Transportation completion:',error.message));
});
exports.review = asyncHandler(async (req,res) => {
  const result = await reviewCompletion(req.body,req.user.id);
  await audit(req,'transport_completion.' + req.body.action,'research_queue',null,{ ids:req.body.ids,...result });
  notifyTerminalChange();ok(res,result);
});
