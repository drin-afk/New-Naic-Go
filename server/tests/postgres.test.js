process.env.NODE_ENV = 'test';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { bindQuery } = require('../src/config/postgres');
const { createDatabase } = require('./fixtures/postgres');

test('SQL parameters stay separate from strings, comments, dollar quotes and IN lists', () => {
  const attack = "x'); DROP TABLE users; --";
  const result = bindQuery("SELECT '?', $$?$$, \"?\", ? -- ?\n WHERE id IN (?) /* ? */", [attack,[1,2]]);
  assert.equal(result.text,"SELECT '?', $$?$$, \"?\", $1 -- ?\n WHERE id IN ($2,$3) /* ? */");
  assert.deepEqual(result.values,[attack,1,2]);
  assert.throws(()=>bindQuery('SELECT ?',[]),/Missing SQL parameter/);
  assert.throws(()=>bindQuery('SELECT 1',[1]),/Unexpected SQL parameters/);
  assert.throws(()=>bindQuery('SELECT ?',[[1]]),/Array parameters/);
});

test('PostgreSQL preserves malicious-looking text, Manila timestamps and transaction rollback', async () => {
  const connection = await createDatabase('naicgo_adapter_test_'+crypto.randomBytes(6).toString('hex'));
  const query = async (sql,params=[]) => (await connection.query(sql,params))[0];
  try {
    const label = "Synthetic ' ? ; -- $$ test";
    const result = await query('INSERT INTO terminals (name,address,created_at) VALUES (?,?,?) RETURNING id',[label,'Synthetic',new Date('2026-11-30T17:00:00Z')]);
    assert.ok(result.insertId>0);
    const [row] = await query('SELECT name,created_at FROM terminals WHERE id IN (?)',[[result.insertId]]);
    assert.equal(row.name,label);assert.match(row.created_at,/^2026-12-01 01:00:00/);
    await connection.beginTransaction();
    await query('UPDATE terminals SET name=? WHERE id=?',['Rolled back',result.insertId]);
    await connection.rollback();
    assert.equal((await query('SELECT name FROM terminals'))[0].name,label);
    assert.equal((await query("SELECT current_setting('TimeZone') zone"))[0].zone,'Asia/Manila');
    await assert.rejects(query('UPDATE terminals SET id=-1'),{code:'23514'});
  } finally { await connection.dropTestDatabase(); }
});
