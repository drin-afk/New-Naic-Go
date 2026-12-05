const { query } = require('../../config/db');
const { asyncHandler, ok, created, ApiError } = require('../../shared/utils/http');
const { audit } = require('../../shared/utils/audit');
const { body, reqText, optText, optBool } = require('../../shared/validation/rules');

exports.typeValidators = [reqText('name','Transportation type',50,2), optText('description',255), optBool('is_active')];
exports.listTypes = asyncHandler(async (req,res) => { const rows=await query('SELECT * FROM vehicle_types ORDER BY id');const term=String(req.query.q || '').trim().toLowerCase();ok(res,term?rows.filter(r=>(r.name+' '+r.code).toLowerCase().includes(term)):rows); });
exports.createType = asyncHandler(async (req,res) => {
  const code = req.body.name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,20);
  if (!code) throw ApiError.badRequest('Enter a transportation type name with letters or numbers.');
  if (!['bus','jeepney','tricycle'].includes(code)) throw ApiError.badRequest('NaicGo supports Bus, Jeepney and Tricycle. Edit or activate the supported categories.');
  const result = await query("INSERT INTO vehicle_types (code,name,description,is_active) VALUES (?,?,?,?) RETURNING id",[code,req.body.name,req.body.description || null,req.body.is_active === false ? 0 : 1]);
  await audit(req,'transport_type.created','vehicle_type',result.insertId,{ code,name:req.body.name });
  created(res,{ id:result.insertId });
});
exports.updateType = asyncHandler(async (req,res) => {
  const [before] = await query('SELECT * FROM vehicle_types WHERE id=?',[req.params.id]);
  if (!before) throw ApiError.notFound('Transportation type not found.');
  await query('UPDATE vehicle_types SET name=?,description=?,is_active=? WHERE id=?',[req.body.name,req.body.description || null,req.body.is_active === false ? 0 : 1,before.id]);
  await audit(req,'transport_type.updated','vehicle_type',before.id,{ before,changes:req.body });
  ok(res,{ id:before.id });
});
