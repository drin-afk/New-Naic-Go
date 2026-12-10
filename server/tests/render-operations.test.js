process.env.NODE_ENV='test';
const crypto=require('node:crypto');
const name='naicgo_api_test_'+crypto.randomBytes(8).toString('hex');process.env.PGDATABASE=name;
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createDatabase}=require('./fixtures/postgres');
const {bootstrap}=require('../src/scripts/renderBootstrap');
test('Render bootstrap upgrades an existing database without changing its users or transport records',async()=>{
  const connection=await createDatabase(name,{referenceData:true});
  const run=async(sql,params)=>(await connection.query(sql,params))[0];
  try{
    await run("INSERT INTO users(id,username,password_hash,full_name,role,status) VALUES (1,'synthetic_existing_admin','unusable','Synthetic existing admin','admin','active')");
    await require('./fixtures/load-transport')(run);
    for(const table of ['bus_operation_events','bus_operations','bus_schedules','terminal_personnel_permissions','terminal_availability_settings'])await run('DROP TABLE '+table);
    await run('ALTER TABLE vehicle_availability_reports DROP COLUMN operational_state,DROP COLUMN last_seen_at,DROP COLUMN request_id,DROP COLUMN assignment_id');
    const tables=['users','terminals','routes','fares','vehicles','vehicle_availability_reports'];
    const snapshot=async()=>Promise.all(tables.map(table=>run('SELECT * FROM '+table+' ORDER BY id')));
    const original=await snapshot();
    for(let i=0;i<2;i++){
      const result=await bootstrap(connection,{password:'',seedFile:null});
      assert.equal(result.schemaInitialized,false);assert.equal(result.transportSeeded,false);assert.equal(result.adminCreated,false);
      assert.deepEqual(await snapshot(),original);
      assert.equal((await run("SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'"))[0].n,43);
    }
    assert.equal((await run("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name='bus_operations' AND column_name='driver_report_id'"))[0].n,1);
  }finally{await connection.dropTestDatabase();await connection.end();}
});
