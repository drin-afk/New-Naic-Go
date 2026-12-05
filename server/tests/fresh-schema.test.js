process.env.NODE_ENV='test';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createDatabase}=require('./fixtures/postgres');
const {tableSql,foreignKeySql,columns}=require('../src/shared/utils/postgres-metadata');
test('fresh PostgreSQL schema creates 38 tables with foreign keys, checks, identity and timestamps',async()=>{
 const canonical=fs.readFileSync(path.resolve(__dirname,'../../database/schema.sql'),'utf8');
 assert.equal(fs.readFileSync(path.resolve(__dirname,'../../database/naicgo_db.sql'),'utf8'),canonical);
 const connection=await createDatabase('naicgo_schema_test_'+crypto.randomBytes(6).toString('hex'),{referenceData:true});
 const query=async(sql,params=[])=>(await connection.query(sql,params))[0];
 try{
  assert.equal((await query(tableSql)).length,38);
  assert.equal((await columns(query,'terminals')).find(c=>c.Field==='publication_state').Null,'YES');
  assert.ok((await query(foreignKeySql)).length>=80);
  assert.equal((await query('SELECT COUNT(*) n FROM vehicle_types'))[0].n,3);
  await assert.rejects(query("INSERT INTO users (username,password_hash,full_name,role) VALUES ('invalid','unused','Invalid','other')"),{code:'23514'});
  await query("INSERT INTO users (username,email,password_hash,full_name,role) VALUES ('CaseTest','Case@Test.Example','unused','Synthetic','admin')");
  await assert.rejects(query("INSERT INTO users (username,email,password_hash,full_name,role) VALUES ('casetest','other@test.example','unused','Synthetic','admin')"),{code:'23505'});
  await query("INSERT INTO terminals (name,address) VALUES ('Synthetic timestamp test','Synthetic')");
  const [before]=await query('SELECT updated_at FROM terminals');await query('SELECT pg_sleep(0.02)');
  await query("UPDATE terminals SET address='Updated'");assert.ok((await query('SELECT updated_at FROM terminals'))[0].updated_at>before.updated_at);
 }finally{await connection.dropTestDatabase();}
});
