const crypto = require('node:crypto');

function canonical(value) {
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === 'object') return Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])]));
  return value;
}
function decimal(value) {
  const text = String(value);
  const match = text.match(/^([+-]?)(\d+)(?:\.(\d*))?$/);
  if (!match) throw new Error('Cannot verify a non-decimal numeric value.');
  const whole = match[2].replace(/^0+(?=\d)/,'');
  const fraction = (match[3] || '').replace(/0+$/,'');
  const sign = match[1]==='-' && (whole!=='0' || fraction) ? '-' : '';
  return sign+whole+(fraction ? '.'+fraction : '');
}
function normalize(value,column) {
  if (value === null || value === undefined) return null;
  if (column.json) return canonical(typeof value==='string' ? JSON.parse(value) : value);
  if (column.numeric) return decimal(value);
  if (column.temporal) return String(value).replace(/(\d{2}:\d{2}:\d{2})\.0+$/,'$1');
  return value;
}
function normalizedRow(row,columns) {
  return Object.fromEntries(columns.map(column=>[column.name,normalize(row[column.name],column)]));
}
const rowText = (row,columns) => JSON.stringify(normalizedRow(row,columns));
function digest(rows,columns) {
  return crypto.createHash('sha256').update(JSON.stringify(rows.map(row=>rowText(row,columns)).sort())).digest('hex');
}
function keyOf(row,snapshot) {
  return JSON.stringify(snapshot.primaryKeys.map(key=>normalize(row[key],snapshot.columns.find(c=>c.name===key))));
}
module.exports = { digest,rowText,keyOf,normalize };
